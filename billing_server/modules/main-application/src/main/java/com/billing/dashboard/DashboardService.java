package com.billing.dashboard;

import com.billing.dashboard.dto.DashboardData;
import com.billing.dashboard.dto.DashboardData.DayPoint;
import com.billing.dashboard.dto.DashboardData.DueRow;
import com.billing.dashboard.dto.DashboardData.ExpenseKpi;
import com.billing.dashboard.dto.DashboardData.InvoiceKpi;
import com.billing.dashboard.dto.DashboardData.NamedTotal;
import com.billing.dashboard.dto.DashboardData.RecentExpense;
import com.billing.dashboard.dto.DashboardData.RecentInvoice;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private static final DateTimeFormatter ISO = DateTimeFormatter.ISO_LOCAL_DATE;
    private static final DateTimeFormatter DAY_LBL = DateTimeFormatter.ofPattern("dd MMM");
    private static final DateTimeFormatter MONTH_LBL = DateTimeFormatter.ofPattern("MMM yyyy");

    private final JdbcTemplate jdbcTemplate;

    public DashboardData summary(String fromRaw, String toRaw) {
        LocalDate to = parseDate(toRaw, LocalDate.now());
        LocalDate from = parseDate(fromRaw, to.withDayOfMonth(1));
        if (from.isAfter(to)) {
            LocalDate swap = from;
            from = to;
            to = swap;
        }
        long span = ChronoUnit.DAYS.between(from, to) + 1;
        boolean monthly = span > 45;
        long prevSpan = span;
        LocalDate prevTo = from.minusDays(1);
        LocalDate prevFrom = prevTo.minusDays(prevSpan - 1);

        DashboardData data = new DashboardData();
        data.setFrom(from.toString());
        data.setTo(to.toString());
        data.setGrain(monthly ? "month" : "day");

        InvoiceKpi invoice = invoiceKpi(from, to);
        InvoiceKpi prevInvoice = invoiceKpi(prevFrom, prevTo);
        invoice.setDelta(pct(invoice.getTotal(), prevInvoice.getTotal()));
        data.setInvoice(invoice);

        ExpenseKpi expense = expenseKpi(from, to);
        ExpenseKpi prevExpense = expenseKpi(prevFrom, prevTo);
        expense.setDelta(pct(expense.getTotal(), prevExpense.getTotal()));
        data.setExpense(expense);

        double profit = round(invoice.getTotal() - expense.getTotal());
        double prevProfit = prevInvoice.getTotal() - prevExpense.getTotal();
        data.setProfit(profit);
        data.setProfitDelta(pct(profit, prevProfit));
        data.setTrend(trend(from, to, monthly));
        data.setVehicles(namedTotals(
                "SELECT COALESCE(NULLIF(vehicle_type_name,''), 'Other') AS name, COUNT(*) AS cnt, COALESCE(SUM(total_charge),0) AS amt "
                        + "FROM em_invoice WHERE is_cancelled = 0 AND invoice_date BETWEEN ? AND ? "
                        + "GROUP BY COALESCE(NULLIF(vehicle_type_name,''), 'Other') ORDER BY amt DESC LIMIT 8",
                from, to
        ));
        data.setExpenseTypes(namedTotals(
                "SELECT COALESCE(et.type, 'Other') AS name, COUNT(*) AS cnt, COALESCE(SUM(ee.amount),0) AS amt "
                        + "FROM expense_entry ee LEFT JOIN expense_type et ON et.id = ee.exp_type "
                        + "WHERE ee.is_active = 1 AND DATE(ee.exc_date_time) BETWEEN ? AND ? "
                        + "GROUP BY COALESCE(et.type, 'Other') ORDER BY amt DESC LIMIT 8",
                from, to
        ));
        data.setDues(dues());
        data.setRecentInvoices(recentInvoices(from, to));
        data.setRecentExpenses(recentExpenses(from, to));
        return data;
    }

    private InvoiceKpi invoiceKpi(LocalDate from, LocalDate to) {
        InvoiceKpi kpi = new InvoiceKpi();
        try {
            jdbcTemplate.query(
                    "SELECT COUNT(*) AS cnt, COALESCE(SUM(total_minutes),0) AS mins, "
                            + "COALESCE(SUM(vehicle_charge),0) AS hire, COALESCE(SUM(operator_charge),0) AS operator, "
                            + "COALESCE(SUM(total_charge),0) AS total, COALESCE(SUM(paid),0) AS paid, "
                            + "COALESCE(SUM(balance),0) AS due, COALESCE(SUM(cash_paid),0) AS cash, "
                            + "COALESCE(SUM(bank_paid),0) AS bank "
                            + "FROM em_invoice WHERE is_cancelled = 0 AND invoice_date BETWEEN ? AND ?",
                    (rs, i) -> {
                        kpi.setCount(rs.getLong("cnt"));
                        kpi.setHours(round(rs.getDouble("mins") / 60.0));
                        kpi.setHire(rs.getDouble("hire"));
                        kpi.setOperator(rs.getDouble("operator"));
                        kpi.setTotal(rs.getDouble("total"));
                        kpi.setPaid(rs.getDouble("paid"));
                        kpi.setDue(rs.getDouble("due"));
                        kpi.setCash(rs.getDouble("cash"));
                        kpi.setBank(rs.getDouble("bank"));
                        return kpi;
                    },
                    from.toString(), to.toString()
            );
        } catch (Exception ignored) {
            // empty shop DBs still render the dashboard
        }
        return kpi;
    }

    private ExpenseKpi expenseKpi(LocalDate from, LocalDate to) {
        ExpenseKpi kpi = new ExpenseKpi();
        try {
            jdbcTemplate.query(
                    "SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS total "
                            + "FROM expense_entry WHERE is_active = 1 AND DATE(exc_date_time) BETWEEN ? AND ?",
                    (rs, i) -> {
                        kpi.setCount(rs.getLong("cnt"));
                        kpi.setTotal(rs.getDouble("total"));
                        return kpi;
                    },
                    from.toString(), to.toString()
            );
        } catch (Exception ignored) {
            // empty shop DBs still render the dashboard
        }
        return kpi;
    }

    private List<DayPoint> trend(LocalDate from, LocalDate to, boolean monthly) {
        Map<String, DayPoint> map = new LinkedHashMap<>();
        if (monthly) {
            LocalDate cursor = from.withDayOfMonth(1);
            LocalDate end = to.withDayOfMonth(1);
            while (!cursor.isAfter(end)) {
                String key = cursor.format(DateTimeFormatter.ofPattern("yyyy-MM"));
                DayPoint p = new DayPoint();
                p.setKey(key);
                p.setLabel(cursor.format(MONTH_LBL));
                map.put(key, p);
                cursor = cursor.plusMonths(1);
            }
        } else {
            LocalDate cursor = from;
            while (!cursor.isAfter(to)) {
                String key = cursor.toString();
                DayPoint p = new DayPoint();
                p.setKey(key);
                p.setLabel(cursor.format(DAY_LBL));
                map.put(key, p);
                cursor = cursor.plusDays(1);
            }
        }
        String invSql = monthly
                ? "SELECT DATE_FORMAT(invoice_date,'%Y-%m') AS k, COALESCE(SUM(total_charge),0) AS amt, COALESCE(SUM(paid),0) AS paid "
                + "FROM em_invoice WHERE is_cancelled = 0 AND invoice_date BETWEEN ? AND ? GROUP BY DATE_FORMAT(invoice_date,'%Y-%m')"
                : "SELECT invoice_date AS k, COALESCE(SUM(total_charge),0) AS amt, COALESCE(SUM(paid),0) AS paid "
                + "FROM em_invoice WHERE is_cancelled = 0 AND invoice_date BETWEEN ? AND ? GROUP BY invoice_date";
        String expSql = monthly
                ? "SELECT DATE_FORMAT(exc_date_time,'%Y-%m') AS k, COALESCE(SUM(amount),0) AS amt "
                + "FROM expense_entry WHERE is_active = 1 AND DATE(exc_date_time) BETWEEN ? AND ? GROUP BY DATE_FORMAT(exc_date_time,'%Y-%m')"
                : "SELECT DATE(exc_date_time) AS k, COALESCE(SUM(amount),0) AS amt "
                + "FROM expense_entry WHERE is_active = 1 AND DATE(exc_date_time) BETWEEN ? AND ? GROUP BY DATE(exc_date_time)";
        try {
            jdbcTemplate.query(invSql, (rs, i) -> {
                DayPoint p = map.get(keyOf(rs.getObject("k")));
                if (p != null) {
                    p.setInvoice(rs.getDouble("amt"));
                    p.setPaid(rs.getDouble("paid"));
                }
                return p;
            }, from.toString(), to.toString());
        } catch (Exception ignored) {
            // trend stays at zero
        }
        try {
            jdbcTemplate.query(expSql, (rs, i) -> {
                DayPoint p = map.get(keyOf(rs.getObject("k")));
                if (p != null) {
                    p.setExpense(rs.getDouble("amt"));
                }
                return p;
            }, from.toString(), to.toString());
        } catch (Exception ignored) {
            // trend stays at zero
        }
        return new ArrayList<>(map.values());
    }

    private List<NamedTotal> namedTotals(String sql, LocalDate from, LocalDate to) {
        try {
            return jdbcTemplate.query(sql, (rs, i) -> {
                NamedTotal row = new NamedTotal();
                row.setName(rs.getString("name"));
                row.setCount(rs.getLong("cnt"));
                row.setAmount(rs.getDouble("amt"));
                return row;
            }, from.toString(), to.toString());
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private List<DueRow> dues() {
        try {
            return jdbcTemplate.query(
                    "SELECT c.id, c.name, "
                            + "CASE WHEN c.phone_number = '' OR c.phone_number IS NULL THEN '-' ELSE c.phone_number END AS phone, "
                            + "ca.balance AS due "
                            + "FROM customer_account ca JOIN customers c ON c.id = ca.customer_id "
                            + "WHERE IFNULL(c.is_active,1) = 1 AND IFNULL(c.name,'') <> '-' AND ca.balance > 0.001 "
                            + "ORDER BY ca.balance DESC LIMIT 8",
                    (rs, i) -> {
                        DueRow row = new DueRow();
                        row.setId(rs.getLong("id"));
                        row.setName(rs.getString("name"));
                        row.setPhone(rs.getString("phone"));
                        row.setDue(rs.getDouble("due"));
                        return row;
                    }
            );
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private List<RecentInvoice> recentInvoices(LocalDate from, LocalDate to) {
        try {
            return jdbcTemplate.query(
                    "SELECT id, invoice_no, invoice_date, cus_name, vehicle_type_name, total_charge, balance "
                            + "FROM em_invoice WHERE is_cancelled = 0 AND invoice_date BETWEEN ? AND ? "
                            + "ORDER BY id DESC LIMIT 8",
                    (rs, i) -> {
                        RecentInvoice row = new RecentInvoice();
                        row.setId(rs.getLong("id"));
                        row.setInvoiceNo(rs.getString("invoice_no"));
                        Object d = rs.getObject("invoice_date");
                        row.setInvoiceDate(d == null ? "" : d.toString());
                        row.setCustomerName(rs.getString("cus_name"));
                        row.setVehicleTypeName(rs.getString("vehicle_type_name"));
                        row.setTotalCharge(rs.getDouble("total_charge"));
                        row.setBalance(rs.getDouble("balance"));
                        return row;
                    },
                    from.toString(), to.toString()
            );
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private List<RecentExpense> recentExpenses(LocalDate from, LocalDate to) {
        try {
            return jdbcTemplate.query(
                    "SELECT ee.id, ee.exc_date_time, COALESCE(et.type,'Other') AS type_name, ee.content, ee.amount "
                            + "FROM expense_entry ee LEFT JOIN expense_type et ON et.id = ee.exp_type "
                            + "WHERE ee.is_active = 1 AND DATE(ee.exc_date_time) BETWEEN ? AND ? "
                            + "ORDER BY ee.exc_date_time DESC, ee.id DESC LIMIT 8",
                    (rs, i) -> {
                        RecentExpense row = new RecentExpense();
                        row.setId(rs.getLong("id"));
                        Object d = rs.getObject("exc_date_time");
                        row.setDateTime(d == null ? "" : d.toString());
                        row.setTypeName(rs.getString("type_name"));
                        row.setContent(rs.getString("content"));
                        row.setAmount(rs.getDouble("amount"));
                        return row;
                    },
                    from.toString(), to.toString()
            );
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private LocalDate parseDate(String raw, LocalDate fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            String v = raw.trim();
            return LocalDate.parse(v.length() >= 10 ? v.substring(0, 10) : v, ISO);
        } catch (Exception ignored) {
            return fallback;
        }
    }

    private String keyOf(Object value) {
        if (value == null) {
            return "";
        }
        String s = value.toString();
        return s.length() >= 10 && s.charAt(4) == '-' ? s.substring(0, 10) : s;
    }

    private double pct(double current, double previous) {
        if (Math.abs(previous) < 0.001) {
            return Math.abs(current) < 0.001 ? 0 : 100;
        }
        return round(((current - previous) / Math.abs(previous)) * 100.0);
    }

    private double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
