package com.billing.invoice;

import com.billing.admin.AdminService;
import com.billing.admin.dto.CompanyDetailsData;
import com.billing.common.JdbcPageHelper;
import com.billing.core.pagination.PageResult;
import com.billing.invoice.dto.InvoiceCustomerData;
import com.billing.invoice.dto.InvoiceCustomerSaveRequest;
import com.billing.invoice.dto.InvoiceListRow;
import com.billing.invoice.dto.InvoicePrintData;
import com.billing.invoice.dto.SaveInvoiceRequest;
import com.billing.invoice.dto.SaveInvoiceResponse;
import com.billing.invoice.dto.VehicleTypeData;
import com.billing.invoice.dto.VehicleTypeSaveRequest;
import com.billing.pos.AmountInWords;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class InvoiceService {

    private final JdbcTemplate jdbcTemplate;
    private final AdminService adminService;

    public List<VehicleTypeData> types() {
        return jdbcTemplate.query(
                "SELECT id, name, charge_unit, charge_rate, is_active FROM em_vehicle_type "
                        + "WHERE is_active = 1 ORDER BY name",
                (rs, i) -> mapType(rs)
        );
    }

    @Transactional
    public void saveType(VehicleTypeSaveRequest request) {
        String name = required(request == null ? null : request.getName(), "Vehicle type name is required");
        String unit = normalizeUnit(request.getChargeUnit());
        double rate = round2(nz(request.getChargeRate()));
        if (rate <= 0) {
            throw new RuntimeException("Enter a charge greater than 0");
        }
        Long id = request.getId();
        if (typeExists(name, id)) {
            throw new RuntimeException("Vehicle type already exists");
        }
        if (id != null && id > 0) {
            int updated = jdbcTemplate.update(
                    "UPDATE em_vehicle_type SET name = ?, charge_unit = ?, charge_rate = ? WHERE id = ? AND is_active = 1",
                    name, unit, rate, id
            );
            if (updated == 0) {
                throw new RuntimeException("Vehicle type not found");
            }
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO em_vehicle_type (name, charge_unit, charge_rate, is_active) VALUES (?, ?, ?, 1)",
                name, unit, rate
        );
    }

    @Transactional
    public void blockType(Long id) {
        if (id == null || id <= 0) {
            throw new RuntimeException("Vehicle type not found");
        }
        int updated = jdbcTemplate.update("UPDATE em_vehicle_type SET is_active = 0 WHERE id = ?", id);
        if (updated == 0) {
            throw new RuntimeException("Vehicle type not found");
        }
    }

    public PageResult<InvoiceCustomerData> customers(String query, int page, int size) {
        StringBuilder sql = new StringBuilder(
                "SELECT c.id, c.name, "
                        + "CASE WHEN c.phone_number = '' OR c.phone_number IS NULL THEN '-' ELSE c.phone_number END AS phone_number, "
                        + "CASE WHEN c.address = '' OR c.address IS NULL THEN '-' ELSE c.address END AS address, "
                        + "COALESCE(ca.balance, 0) AS due_balance "
                        + "FROM customers c LEFT JOIN customer_account ca ON ca.customer_id = c.id "
                        + "WHERE c.is_active = 1 AND IFNULL(c.name,'') <> '-' "
        );
        List<Object> args = new ArrayList<>();
        if (query != null && !query.isBlank()) {
            sql.append("AND (c.name LIKE ? OR c.phone_number LIKE ? OR c.address LIKE ?) ");
            String like = "%" + query.trim() + "%";
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append("ORDER BY c.name");
        return JdbcPageHelper.query(jdbcTemplate, sql.toString(), (rs, i) -> {
            InvoiceCustomerData row = new InvoiceCustomerData();
            row.setId(rs.getLong("id"));
            row.setName(rs.getString("name"));
            row.setPhone(rs.getString("phone_number"));
            row.setAddress(rs.getString("address"));
            row.setDueBalance(rs.getDouble("due_balance"));
            return row;
        }, page, size, args.toArray());
    }

    @Transactional
    public InvoiceCustomerData saveCustomer(InvoiceCustomerSaveRequest request) {
        String name = required(request == null ? null : request.getName(), "Customer name is required");
        String phone = normalizePhone(request.getPhone());
        String address = trimAddress(request.getAddress());
        Long id = request.getId();
        if (id != null && id > 0) {
            int updated = jdbcTemplate.update(
                    "UPDATE customers SET name = ?, phone_number = ?, address = ? WHERE id = ? AND is_active = 1",
                    name, phone, address, id
            );
            if (updated == 0) {
                throw new RuntimeException("Customer not found");
            }
            return loadCustomer(id);
        }
        Long existing = findCustomerId(name, phone);
        if (existing != null) {
            jdbcTemplate.update(
                    "UPDATE customers SET address = ? WHERE id = ?",
                    address, existing
            );
            return loadCustomer(existing);
        }
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO customers(name, date, time, address, phone_number, gstin, is_gst, is_eligible_for_commission) "
                            + "VALUES (?, NOW(), NOW(), ?, ?, '', 0, 0)",
                    Statement.RETURN_GENERATED_KEYS
            );
            ps.setString(1, name);
            ps.setString(2, address);
            ps.setString(3, phone);
            return ps;
        }, keyHolder);
        long newId = requireGeneratedId(keyHolder);
        jdbcTemplate.update("INSERT INTO customer_account(customer_id, advance, balance) VALUES (?, 0.00, 0.00)", newId);
        return loadCustomer(newId);
    }

    private InvoiceCustomerData loadCustomer(long id) {
        List<InvoiceCustomerData> rows = jdbcTemplate.query(
                "SELECT c.id, c.name, "
                        + "CASE WHEN c.phone_number = '' OR c.phone_number IS NULL THEN '-' ELSE c.phone_number END AS phone_number, "
                        + "CASE WHEN c.address = '' OR c.address IS NULL THEN '-' ELSE c.address END AS address, "
                        + "COALESCE(ca.balance, 0) AS due_balance "
                        + "FROM customers c LEFT JOIN customer_account ca ON ca.customer_id = c.id "
                        + "WHERE c.id = ?",
                (rs, i) -> {
                    InvoiceCustomerData row = new InvoiceCustomerData();
                    row.setId(rs.getLong("id"));
                    row.setName(rs.getString("name"));
                    row.setPhone(rs.getString("phone_number"));
                    row.setAddress(rs.getString("address"));
                    row.setDueBalance(rs.getDouble("due_balance"));
                    return row;
                },
                id
        );
        if (rows.isEmpty()) {
            throw new RuntimeException("Customer not found");
        }
        return rows.get(0);
    }

    @Transactional
    public SaveInvoiceResponse save(SaveInvoiceRequest request, Long uid) {
        if (request == null) {
            throw new RuntimeException("Invoice details are required");
        }
        Long typeId = request.getVehicleTypeId();
        if (typeId == null || typeId <= 0) {
            throw new RuntimeException("Please select a vehicle type");
        }
        VehicleTypeData type = loadType(typeId, true);
        String date = required(request.getInvoiceDate(), "Please select a date");
        LocalTime start;
        LocalTime end;
        int minutes;
        if (usesMeterReading(type.getChargeUnit())) {
            start = LocalTime.MIDNIGHT;
            end = LocalTime.MIDNIGHT;
            minutes = 0;
        } else {
            start = parseTime(request.getStartTime(), "Starting time is required");
            end = parseTime(request.getEndTime(), "End time is required");
            minutes = durationMinutes(start, end);
        }
        JobCharge job = jobCharge(type, request, minutes);
        persistTypeRate(type.getId(), job.rate());
        double operator = round2(Math.max(0, nz(request.getOperatorCharge())));
        double vehicleCharge = job.vehicleCharge();
        double total = round2(vehicleCharge + operator);

        Long customerId = resolveCustomer(request);
        int mode = request.getPayMode() == null ? 1 : request.getPayMode();
        if (mode < 1 || mode > 3) {
            throw new RuntimeException("Invalid payment mode");
        }
        int requestedPayType = request.getPayType() == null ? 0 : request.getPayType();
        if (mode != 1 && requestedPayType < 1) {
            throw new RuntimeException("Please select a bank type");
        }
        final int payType = mode == 1 ? 0 : requestedPayType;
        final double cashPaid = mode == 2 ? 0 : round2(nz(request.getCashPaid()));
        final double bankPaid = mode == 1 ? 0 : round2(nz(request.getBankPaid()));
        double paid = round2(cashPaid + bankPaid);
        if (paid < -0.001) {
            throw new RuntimeException("Paid amount cannot be negative.");
        }
        if (paid > total + 0.001) {
            throw new RuntimeException("Paid amount cannot be more than total charge.");
        }
        double balance = round2(Math.max(0, total - paid));
        String customerName = blankToDash(request.getCustomerName());
        String customerPhone = blankToDash(request.getCustomerPhone());
        String customerAddress = addressOrCustomer(trimAddress(request.getCustomerAddress()), customerId);
        if (balance > 0.001 && (customerId == null || customerId <= 0)) {
            throw new RuntimeException("Enter customer name for due / balance payment.");
        }

        String invoiceNo = nextInvoiceNumber();
        KeyHolder keys = new GeneratedKeyHolder();
        jdbcTemplate.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO em_invoice (invoice_no, invoice_date, customer_id, cus_name, cus_phone, cus_address, "
                            + "vehicle_type_id, vehicle_type_name, charge_unit, charge_rate, start_time, end_time, "
                            + "start_meter, end_meter, total_minutes, vehicle_charge, operator_charge, total_charge, cash_paid, bank_paid, "
                            + "paid, balance, bill_balance, current_balance, is_balance, payment_mode, payment_type, uid, entry_date, entry_time, is_cancelled) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), CURTIME(), 0)",
                    Statement.RETURN_GENERATED_KEYS
            );
            ps.setString(1, invoiceNo);
            ps.setString(2, date);
            if (customerId != null && customerId > 0) {
                ps.setLong(3, customerId);
            } else {
                ps.setNull(3, java.sql.Types.INTEGER);
            }
            ps.setString(4, customerName);
            ps.setString(5, customerPhone);
            ps.setString(6, customerAddress);
            ps.setLong(7, type.getId());
            ps.setString(8, type.getName());
            ps.setString(9, type.getChargeUnit());
            ps.setDouble(10, job.rate());
            ps.setString(11, start.toString());
            ps.setString(12, end.toString());
            ps.setDouble(13, job.startMeter());
            ps.setDouble(14, job.endMeter());
            ps.setInt(15, minutes);
            ps.setDouble(16, vehicleCharge);
            ps.setDouble(17, operator);
            ps.setDouble(18, total);
            ps.setDouble(19, cashPaid);
            ps.setDouble(20, bankPaid);
            ps.setDouble(21, paid);
            ps.setDouble(22, balance);
            ps.setDouble(23, balance);
            ps.setDouble(24, balance);
            ps.setInt(25, balance > 0.001 ? 1 : 0);
            ps.setInt(26, mode);
            ps.setInt(27, payType);
            ps.setLong(28, uid);
            return ps;
        }, keys);
        long invoiceId = requireGeneratedId(keys);

        jdbcTemplate.update(
                "INSERT INTO prod_ledger (bill_type, bill_id, customer_id, supplier_id, payment_mode, bill_amount, "
                        + "cash_paid, bank_paid, payment_type, uid, date_time) "
                        + "VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NOW())",
                InvoiceSchemaService.BILL_TYPE_INVOICE,
                invoiceId,
                customerId != null && customerId > 0 ? customerId : null,
                mode, total, cashPaid, bankPaid, payType, uid
        );

        if (balance > 0.001 && customerId != null && customerId > 0) {
            addDueToCustomerAccount(customerId, balance);
        }

        return new SaveInvoiceResponse(invoiceNo, invoiceId, vehicleCharge, operator, total, paid, balance);
    }

    public PageResult<InvoiceListRow> list(String query, String from, String to, int page, int size) {
        StringBuilder sql = new StringBuilder(
                "SELECT id, invoice_no, invoice_date, customer_id, cus_name, cus_phone, cus_address, vehicle_type_id, "
                        + "vehicle_type_name, charge_unit, charge_rate, start_time, end_time, start_meter, end_meter, total_minutes, "
                        + "vehicle_charge, operator_charge, total_charge, cash_paid, bank_paid, paid, balance, "
                        + "payment_mode, payment_type "
                        + "FROM em_invoice WHERE is_cancelled = 0 "
        );
        List<Object> args = new ArrayList<>();
        if (from != null && !from.isBlank()) {
            sql.append("AND invoice_date >= ? ");
            args.add(from.trim());
        }
        if (to != null && !to.isBlank()) {
            sql.append("AND invoice_date <= ? ");
            args.add(to.trim());
        }
        if (query != null && !query.isBlank()) {
            sql.append("AND (invoice_no LIKE ? OR cus_name LIKE ? OR cus_phone LIKE ? OR vehicle_type_name LIKE ?) ");
            String like = "%" + query.trim() + "%";
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append("ORDER BY id DESC");
        return JdbcPageHelper.query(jdbcTemplate, sql.toString(), (rs, i) -> mapListRow(rs), page, size, args.toArray());
    }

    public InvoiceListRow get(Long id) {
        List<InvoiceListRow> rows = jdbcTemplate.query(
                "SELECT id, invoice_no, invoice_date, customer_id, cus_name, cus_phone, cus_address, vehicle_type_id, "
                        + "vehicle_type_name, charge_unit, charge_rate, start_time, end_time, start_meter, end_meter, total_minutes, "
                        + "vehicle_charge, operator_charge, total_charge, cash_paid, bank_paid, paid, balance, "
                        + "payment_mode, payment_type "
                        + "FROM em_invoice WHERE id = ? AND is_cancelled = 0",
                (rs, i) -> mapListRow(rs),
                id
        );
        if (rows.isEmpty()) {
            throw new RuntimeException("Invoice not found");
        }
        return rows.get(0);
    }

    public InvoicePrintData print(Long id) {
        InvoiceListRow row = get(id);
        InvoicePrintData data = new InvoicePrintData();
        BeanUtils.copyProperties(row, data);
        data.setCustomerAddress(addressOrCustomer(trimAddress(row.getCustomerAddress()), row.getCustomerId()));
        CompanyDetailsData company = adminService.company();
        if (company != null) {
            data.setCompanyName(blank(company.getShopName()));
            data.setCompanyAddress(blank(company.getAddress()));
            data.setCompanyGstin(blank(company.getGstin()));
            data.setCompanyBankDetails(blank(company.getBankDetails()));
        }
        data.setAmountInWords(AmountInWords.from(nz(row.getTotalCharge())));
        double billBalance = nz(row.getBalance());
        double accountBalance = customerAccountBalance(row.getCustomerId());
        data.setOldBalance(round2(Math.max(0, accountBalance - billBalance)));
        return data;
    }

    private double customerAccountBalance(Long customerId) {
        if (customerId == null || customerId <= 0) {
            return 0;
        }
        List<Double> rows = jdbcTemplate.query(
                "SELECT COALESCE(balance, 0) FROM customer_account WHERE customer_id = ?",
                (rs, i) -> rs.getDouble(1),
                customerId
        );
        return rows.isEmpty() ? 0 : rows.get(0);
    }

    private static String blank(String value) {
        return value == null ? "" : value.trim();
    }

    @Transactional
    public SaveInvoiceResponse update(Long invoiceId, SaveInvoiceRequest request, Long uid) {
        if (invoiceId == null || invoiceId <= 0) {
            throw new RuntimeException("Invoice id is required");
        }
        InvoiceListRow existing = get(invoiceId);
        if (request == null) {
            throw new RuntimeException("Invoice details are required");
        }
        Long typeId = request.getVehicleTypeId();
        if (typeId == null || typeId <= 0) {
            throw new RuntimeException("Please select a vehicle type");
        }
        VehicleTypeData type = loadType(typeId, false);
        String date = required(request.getInvoiceDate(), "Please select a date");
        LocalTime start;
        LocalTime end;
        int minutes;
        if (usesMeterReading(type.getChargeUnit())) {
            start = LocalTime.MIDNIGHT;
            end = LocalTime.MIDNIGHT;
            minutes = 0;
        } else {
            start = parseTime(request.getStartTime(), "Starting time is required");
            end = parseTime(request.getEndTime(), "End time is required");
            minutes = durationMinutes(start, end);
        }
        JobCharge job = jobCharge(type, request, minutes);
        persistTypeRate(type.getId(), job.rate());
        double operator = round2(Math.max(0, nz(request.getOperatorCharge())));
        double vehicleCharge = job.vehicleCharge();
        double total = round2(vehicleCharge + operator);

        Long customerId = resolveCustomer(request);
        int mode = request.getPayMode() == null ? 1 : request.getPayMode();
        if (mode < 1 || mode > 3) {
            throw new RuntimeException("Invalid payment mode");
        }
        int requestedPayType = request.getPayType() == null ? 0 : request.getPayType();
        if (mode != 1 && requestedPayType < 1) {
            throw new RuntimeException("Please select a bank type");
        }
        final int payType = mode == 1 ? 0 : requestedPayType;
        final double cashPaid = mode == 2 ? 0 : round2(nz(request.getCashPaid()));
        final double bankPaid = mode == 1 ? 0 : round2(nz(request.getBankPaid()));
        double paid = round2(cashPaid + bankPaid);
        if (paid < -0.001) {
            throw new RuntimeException("Paid amount cannot be negative.");
        }
        if (paid > total + 0.001) {
            throw new RuntimeException("Paid amount cannot be more than total charge.");
        }
        double balance = round2(Math.max(0, total - paid));
        String customerName = blankToDash(request.getCustomerName());
        String customerPhone = blankToDash(request.getCustomerPhone());
        String customerAddress = addressOrCustomer(trimAddress(request.getCustomerAddress()), customerId);
        if (balance > 0.001 && (customerId == null || customerId <= 0)) {
            throw new RuntimeException("Enter customer name for due / balance payment.");
        }

        jdbcTemplate.update(
                "UPDATE em_invoice SET invoice_date=?, customer_id=?, cus_name=?, cus_phone=?, cus_address=?, vehicle_type_id=?, "
                        + "vehicle_type_name=?, charge_unit=?, charge_rate=?, start_time=?, end_time=?, start_meter=?, end_meter=?, total_minutes=?, "
                        + "vehicle_charge=?, operator_charge=?, total_charge=?, cash_paid=?, bank_paid=?, paid=?, "
                        + "balance=?, bill_balance=?, current_balance=?, is_balance=?, payment_mode=?, payment_type=?, uid=? WHERE id=? AND is_cancelled=0",
                date,
                customerId != null && customerId > 0 ? customerId : null,
                customerName,
                customerPhone,
                customerAddress,
                type.getId(),
                type.getName(),
                type.getChargeUnit(),
                job.rate(),
                start.toString(),
                end.toString(),
                job.startMeter(),
                job.endMeter(),
                minutes,
                vehicleCharge,
                operator,
                total,
                cashPaid,
                bankPaid,
                paid,
                balance,
                balance,
                balance,
                balance > 0.001 ? 1 : 0,
                mode,
                payType,
                uid,
                invoiceId
        );

        int ledger = jdbcTemplate.update(
                "UPDATE prod_ledger SET customer_id=?, payment_mode=?, bill_amount=?, cash_paid=?, bank_paid=?, "
                        + "payment_type=?, uid=?, date_time=NOW() WHERE bill_type=? AND bill_id=?",
                customerId != null && customerId > 0 ? customerId : null,
                mode, total, cashPaid, bankPaid, payType, uid,
                InvoiceSchemaService.BILL_TYPE_INVOICE, invoiceId
        );
        if (ledger == 0) {
            jdbcTemplate.update(
                    "INSERT INTO prod_ledger (bill_type, bill_id, customer_id, supplier_id, payment_mode, bill_amount, "
                            + "cash_paid, bank_paid, payment_type, uid, date_time) "
                            + "VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NOW())",
                    InvoiceSchemaService.BILL_TYPE_INVOICE, invoiceId,
                    customerId != null && customerId > 0 ? customerId : null,
                    mode, total, cashPaid, bankPaid, payType, uid
            );
        }

        Long oldCustomerId = existing.getCustomerId();
        double oldDue = nz(existing.getBalance());
        syncCustomerDue(oldCustomerId, oldDue, customerId, balance);

        return new SaveInvoiceResponse(existing.getInvoiceNo(), invoiceId, vehicleCharge, operator, total, paid, balance);
    }

    @Transactional
    public void delete(Long invoiceId) {
        InvoiceListRow existing = get(invoiceId);
        int updated = jdbcTemplate.update("UPDATE em_invoice SET is_cancelled = 1 WHERE id = ? AND is_cancelled = 0", invoiceId);
        if (updated == 0) {
            throw new RuntimeException("Invoice not found");
        }
        jdbcTemplate.update(
                "DELETE FROM prod_ledger WHERE bill_type = ? AND bill_id = ?",
                InvoiceSchemaService.BILL_TYPE_INVOICE, invoiceId
        );
        Long customerId = existing.getCustomerId();
        double due = nz(existing.getBalance());
        if (customerId != null && customerId > 0 && due > 0.001) {
            subtractDueFromCustomerAccount(customerId, due);
        }
    }

    private InvoiceListRow mapListRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        InvoiceListRow row = new InvoiceListRow();
        row.setId(rs.getLong("id"));
        row.setInvoiceNo(rs.getString("invoice_no"));
        row.setInvoiceDate(asStr(rs.getObject("invoice_date")));
        long customerId = rs.getLong("customer_id");
        row.setCustomerId(rs.wasNull() ? null : customerId);
        row.setCustomerName(rs.getString("cus_name"));
        row.setCustomerPhone(rs.getString("cus_phone"));
        row.setCustomerAddress(rs.getString("cus_address"));
        long typeId = rs.getLong("vehicle_type_id");
        row.setVehicleTypeId(rs.wasNull() ? null : typeId);
        row.setVehicleTypeName(rs.getString("vehicle_type_name"));
        row.setChargeUnit(rs.getString("charge_unit"));
        row.setChargeRate(rs.getDouble("charge_rate"));
        row.setStartTime(asStr(rs.getObject("start_time")));
        row.setEndTime(asStr(rs.getObject("end_time")));
        row.setStartMeter(rs.getDouble("start_meter"));
        row.setEndMeter(rs.getDouble("end_meter"));
        row.setTotalMinutes(rs.getInt("total_minutes"));
        row.setVehicleCharge(rs.getDouble("vehicle_charge"));
        row.setOperatorCharge(rs.getDouble("operator_charge"));
        row.setTotalCharge(rs.getDouble("total_charge"));
        row.setCashPaid(rs.getDouble("cash_paid"));
        row.setBankPaid(rs.getDouble("bank_paid"));
        row.setPaid(rs.getDouble("paid"));
        row.setBalance(rs.getDouble("balance"));
        int mode = rs.getInt("payment_mode");
        row.setPaymentModeId(mode);
        row.setPaymentMode(mode == 2 ? "Bank" : mode == 3 ? "Mixed" : "Cash");
        row.setPaymentType(rs.getInt("payment_type"));
        return row;
    }

    private VehicleTypeData loadType(Long id, boolean mustActive) {
        String sql = mustActive
                ? "SELECT id, name, charge_unit, charge_rate, is_active FROM em_vehicle_type WHERE id = ? AND is_active = 1"
                : "SELECT id, name, charge_unit, charge_rate, is_active FROM em_vehicle_type WHERE id = ?";
        List<VehicleTypeData> rows = jdbcTemplate.query(sql, (rs, i) -> mapType(rs), id);
        if (rows.isEmpty()) {
            throw new RuntimeException("Please select a vehicle type");
        }
        return rows.get(0);
    }

    private VehicleTypeData mapType(java.sql.ResultSet rs) throws java.sql.SQLException {
        VehicleTypeData row = new VehicleTypeData();
        row.setId(rs.getLong("id"));
        row.setName(rs.getString("name"));
        row.setChargeUnit(normalizeUnit(rs.getString("charge_unit")));
        row.setChargeRate(rs.getDouble("charge_rate"));
        row.setIsActive(rs.getInt("is_active"));
        return row;
    }

    private boolean typeExists(String name, Long excludeId) {
        List<Long> ids = excludeId != null && excludeId > 0
                ? jdbcTemplate.query(
                "SELECT id FROM em_vehicle_type WHERE is_active = 1 AND name = ? AND id != ?",
                (rs, i) -> rs.getLong(1), name, excludeId)
                : jdbcTemplate.query(
                "SELECT id FROM em_vehicle_type WHERE is_active = 1 AND name = ?",
                (rs, i) -> rs.getLong(1), name);
        return !ids.isEmpty();
    }

    static int durationMinutes(LocalTime start, LocalTime end) {
        int minutes = (int) java.time.Duration.between(start, end).toMinutes();
        if (minutes < 0) {
            minutes += 24 * 60;
        }
        return minutes;
    }

    static double vehicleCharge(String unit, Double rate, int minutes) {
        return vehicleCharge(unit, rate, minutes, 0);
    }

    static boolean usesMeterReading(String unit) {
        return !"MIN".equals(unit);
    }

    static double vehicleCharge(String unit, Double rate, int minutes, double meterUnits) {
        double r = nz(rate);
        if (usesMeterReading(unit)) {
            return round2(Math.max(0, meterUnits) * r);
        }
        if ("MIN".equals(unit)) {
            return round2(minutes * r);
        }
        return round2((minutes / 60.0) * r);
    }

    private record JobCharge(double rate, double startMeter, double endMeter, double vehicleCharge) {}

    private JobCharge jobCharge(VehicleTypeData type, SaveInvoiceRequest request, int minutes) {
        String unit = type.getChargeUnit();
        double rate = round2(nz(request.getChargeRate()) > 0 ? request.getChargeRate() : type.getChargeRate());
        if (rate <= 0) {
            throw new RuntimeException("Enter a charge greater than 0");
        }
        double startMeter = round2(Math.max(0, nz(request.getStartMeter())));
        double endMeter = round2(Math.max(0, nz(request.getEndMeter())));
        if (usesMeterReading(unit)) {
            if (endMeter <= startMeter) {
                throw new RuntimeException("End meter must be greater than starting meter");
            }
        } else if (minutes <= 0) {
            throw new RuntimeException("End time must be after start time");
        }
        double meterUnits = usesMeterReading(unit) ? round2(endMeter - startMeter) : 0;
        return new JobCharge(rate, startMeter, endMeter, vehicleCharge(unit, rate, minutes, meterUnits));
    }

    private void persistTypeRate(Long typeId, double rate) {
        if (typeId == null || typeId <= 0 || rate <= 0) {
            return;
        }
        jdbcTemplate.update(
                "UPDATE em_vehicle_type SET charge_rate = ? WHERE id = ? AND is_active = 1",
                rate, typeId
        );
    }

    private Long resolveCustomer(SaveInvoiceRequest request) {
        Long customerId = request.getCustomerId() == null ? 0L : request.getCustomerId();
        String name = request.getCustomerName();
        if (name == null || name.isBlank() || "-".equals(name.trim())) {
            return customerId > 0 ? customerId : 0L;
        }
        name = name.trim();
        String phone = normalizePhone(request.getCustomerPhone());
        String address = trimAddress(request.getCustomerAddress());
        if (customerId > 0 && customerMatches(customerId, name, phone)) {
            updateCustomerAddress(customerId, address);
            return customerId;
        }
        Long existingId = findCustomerId(name, phone);
        if (existingId != null) {
            updateCustomerAddress(existingId, address);
            return existingId;
        }
        KeyHolder keyHolder = new GeneratedKeyHolder();
        String customerName = name;
        jdbcTemplate.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO customers(name, date, time, address, phone_number, gstin, is_gst, is_eligible_for_commission) "
                            + "VALUES (?, NOW(), NOW(), ?, ?, '', 0, 0)",
                    Statement.RETURN_GENERATED_KEYS
            );
            ps.setString(1, customerName);
            ps.setString(2, address);
            ps.setString(3, phone);
            return ps;
        }, keyHolder);
        long newId = requireGeneratedId(keyHolder);
        jdbcTemplate.update("INSERT INTO customer_account(customer_id, advance, balance) VALUES (?, 0.00, 0.00)", newId);
        return newId;
    }

    private void updateCustomerAddress(long customerId, String address) {
        if (address == null || address.isBlank()) {
            return;
        }
        jdbcTemplate.update("UPDATE customers SET address = ? WHERE id = ?", address, customerId);
    }

    private static String trimAddress(String value) {
        if (value == null) {
            return "";
        }
        return value.trim();
    }

    private String addressOrCustomer(String address, Long customerId) {
        if (address != null && !address.isBlank() && !"-".equals(address)) {
            return address;
        }
        if (customerId == null || customerId <= 0) {
            return address == null ? "" : address;
        }
        try {
            String fromCustomer = jdbcTemplate.query(
                    "SELECT address FROM customers WHERE id = ?",
                    rs -> rs.next() ? trimAddress(rs.getString("address")) : "",
                    customerId
            );
            if (fromCustomer != null && !fromCustomer.isBlank() && !"-".equals(fromCustomer)) {
                return fromCustomer;
            }
        } catch (Exception ignored) {
            // keep invoice address
        }
        return address == null ? "" : address;
    }

    private boolean customerMatches(long customerId, String name, String phone) {
        List<Integer> hit = jdbcTemplate.query(
                "SELECT 1 FROM customers WHERE id = ? AND name = ? AND IFNULL(NULLIF(TRIM(phone_number), '-'), '') = ?",
                (rs, i) -> 1,
                customerId, name, phone
        );
        return !hit.isEmpty();
    }

    private Long findCustomerId(String name, String phone) {
        List<Long> existing = jdbcTemplate.query(
                "SELECT id FROM customers WHERE is_active = 1 AND name = ? AND IFNULL(NULLIF(TRIM(phone_number), '-'), '') = ? "
                        + "ORDER BY id DESC LIMIT 1",
                (rs, i) -> rs.getLong(1),
                name, phone
        );
        return existing.isEmpty() ? null : existing.get(0);
    }

    private void addDueToCustomerAccount(Long customerId, double dueAmount) {
        int rows = jdbcTemplate.update(
                "UPDATE customer_account SET balance = balance + ? WHERE customer_id = ?",
                dueAmount, customerId
        );
        if (rows == 0) {
            jdbcTemplate.update(
                    "INSERT INTO customer_account (customer_id, advance, balance) VALUES (?, 0.00, ?)",
                    customerId, dueAmount
            );
        }
    }

    private void subtractDueFromCustomerAccount(Long customerId, double dueAmount) {
        int rows = jdbcTemplate.update(
                "UPDATE customer_account SET balance = GREATEST(0, balance - ?) WHERE customer_id = ?",
                dueAmount, customerId
        );
        if (rows == 0) {
            jdbcTemplate.update(
                    "INSERT INTO customer_account (customer_id, advance, balance) VALUES (?, 0.00, 0.00)",
                    customerId
            );
        }
    }

    private void syncCustomerDue(Long oldCustomerId, double oldDue, Long newCustomerId, double newDue) {
        long oldId = oldCustomerId == null ? 0L : oldCustomerId;
        long newId = newCustomerId == null ? 0L : newCustomerId;
        if (oldId > 0 && newId > 0 && oldId == newId) {
            double delta = round2(newDue - oldDue);
            if (delta > 0.001) {
                addDueToCustomerAccount(newId, delta);
            } else if (delta < -0.001) {
                subtractDueFromCustomerAccount(newId, -delta);
            }
            return;
        }
        if (oldId > 0 && oldDue > 0.001) {
            subtractDueFromCustomerAccount(oldId, oldDue);
        }
        if (newId > 0 && newDue > 0.001) {
            addDueToCustomerAccount(newId, newDue);
        }
    }

    private String nextInvoiceNumber() {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(id) FROM em_invoice WHERE YEAR(invoice_date) = YEAR(CURDATE())",
                Integer.class
        );
        int nextId = (count == null ? 0 : count) + 1;
        int year = Calendar.getInstance().get(Calendar.YEAR) % 100;
        return year + "-" + nextId;
    }

    private LocalTime parseTime(String value, String message) {
        String raw = required(value, message);
        try {
            if (raw.length() >= 8) {
                return LocalTime.parse(raw.substring(0, 8), DateTimeFormatter.ofPattern("HH:mm:ss"));
            }
            return LocalTime.parse(raw.substring(0, Math.min(5, raw.length())), DateTimeFormatter.ofPattern("HH:mm"));
        } catch (DateTimeParseException ex) {
            throw new RuntimeException(message);
        }
    }

    private String normalizeUnit(String unit) {
        if (unit != null && "MIN".equalsIgnoreCase(unit.trim())) {
            return "MIN";
        }
        if (unit != null && "METER".equalsIgnoreCase(unit.trim())) {
            return "METER";
        }
        if (unit != null && ("HOUR".equalsIgnoreCase(unit.trim()) || "HR".equalsIgnoreCase(unit.trim()))) {
            return "HOUR";
        }
        if (unit == null || unit.isBlank()) {
            return "HOUR";
        }
        throw new RuntimeException("Charge must be per hour, per minute, or per meter");
    }

    private static String normalizePhone(String phone) {
        if (phone == null) {
            return "";
        }
        String value = phone.trim();
        if (value.isEmpty() || "-".equals(value)) {
            return "";
        }
        return value;
    }

    private static String blankToDash(String value) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.trim();
    }

    private String required(String value, String message) {
        if (value == null || value.trim().isEmpty()) {
            throw new RuntimeException(message);
        }
        return value.trim();
    }

    private long requireGeneratedId(KeyHolder keys) {
        Map<String, Object> keysMap = keys.getKeys();
        if (keysMap != null) {
            Object id = keysMap.get("GENERATED_KEY");
            if (id instanceof Number n) {
                return n.longValue();
            }
        }
        Number key = keys.getKey();
        if (key == null) {
            throw new RuntimeException("Could not save invoice");
        }
        return key.longValue();
    }

    private static double nz(Double value) {
        return value == null ? 0 : value;
    }

    private static double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private String asStr(Object value) {
        return value == null ? "" : value.toString();
    }
}
