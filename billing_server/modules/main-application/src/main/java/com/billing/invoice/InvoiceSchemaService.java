package com.billing.invoice;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class InvoiceSchemaService {

    public static final int BILL_TYPE_INVOICE = 13;

    private final JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void init() {
        try {
            jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS em_vehicle_type ("
                            + "id INT UNSIGNED NOT NULL AUTO_INCREMENT, "
                            + "name VARCHAR(255) NOT NULL, "
                            + "charge_unit VARCHAR(8) NOT NULL DEFAULT 'HOUR', "
                            + "charge_rate DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "is_active INT NOT NULL DEFAULT 1, "
                            + "branch_id INT DEFAULT NULL, "
                            + "PRIMARY KEY (id)"
                            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
            );
            jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS em_invoice ("
                            + "id INT UNSIGNED NOT NULL AUTO_INCREMENT, "
                            + "invoice_no VARCHAR(64) NOT NULL, "
                            + "invoice_date DATE NOT NULL, "
                            + "customer_id INT DEFAULT NULL, "
                            + "cus_name VARCHAR(255) DEFAULT NULL, "
                            + "cus_phone VARCHAR(64) DEFAULT NULL, "
                            + "cus_address TEXT DEFAULT NULL, "
                            + "vehicle_type_id INT DEFAULT NULL, "
                            + "vehicle_type_name VARCHAR(255) DEFAULT NULL, "
                            + "charge_unit VARCHAR(8) DEFAULT NULL, "
                            + "charge_rate DECIMAL(12,2) DEFAULT 0.00, "
                            + "start_time TIME NOT NULL, "
                            + "end_time TIME NOT NULL, "
                            + "total_minutes INT NOT NULL DEFAULT 0, "
                            + "vehicle_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "operator_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "total_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "cash_paid DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "bank_paid DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "paid DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "balance DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "bill_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "current_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00, "
                            + "is_balance INT NOT NULL DEFAULT 0, "
                            + "payment_mode INT NOT NULL DEFAULT 1, "
                            + "payment_type INT NOT NULL DEFAULT 0, "
                            + "uid INT NOT NULL, "
                            + "entry_date DATE NOT NULL, "
                            + "entry_time TIME NOT NULL, "
                            + "is_cancelled INT NOT NULL DEFAULT 0, "
                            + "branch_id INT DEFAULT NULL, "
                            + "PRIMARY KEY (id), "
                            + "KEY idx_em_invoice_date (invoice_date), "
                            + "KEY idx_em_invoice_customer (customer_id)"
                            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
            );
            ensureColumn("em_invoice", "cus_address", "TEXT NULL");
            ensureColumn("em_invoice", "start_meter", "DECIMAL(12,2) NOT NULL DEFAULT 0.00");
            ensureColumn("em_invoice", "end_meter", "DECIMAL(12,2) NOT NULL DEFAULT 0.00");
            ensureColumn("em_invoice", "bill_balance", "DECIMAL(12,2) NOT NULL DEFAULT 0.00");
            ensureColumn("em_invoice", "current_balance", "DECIMAL(12,2) NOT NULL DEFAULT 0.00");
            try {
                jdbcTemplate.update(
                        "UPDATE em_invoice SET "
                                + "bill_balance = GREATEST(IFNULL(balance, 0), ROUND(IFNULL(total_charge, 0) - IFNULL(cash_paid, 0) - IFNULL(bank_paid, 0), 2)), "
                                + "current_balance = IFNULL(balance, 0) "
                                + "WHERE IFNULL(bill_balance, 0) = 0 AND IFNULL(current_balance, 0) = 0"
                );
            } catch (Exception ignored) {
                // existing shops keep working until the columns are added
            }
            Integer type = jdbcTemplate.query(
                    "SELECT id FROM bill_type WHERE id = ?",
                    rs -> rs.next() ? rs.getInt(1) : 0,
                    BILL_TYPE_INVOICE
            );
            if (type == null || type == 0) {
                jdbcTemplate.update(
                        "INSERT INTO bill_type (id, type, `table`) VALUES (?, ?, ?)",
                        BILL_TYPE_INVOICE, "earth mover invoice", "em_invoice"
                );
            }
        } catch (Exception ex) {
            log.warn("Could not apply invoice schema: {}", ex.getMessage());
        }
    }

    private void ensureColumn(String table, String name, String definition) {
        try {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.COLUMNS "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
                    Integer.class,
                    table, name
            );
            if (count != null && count > 0) {
                return;
            }
            jdbcTemplate.execute("ALTER TABLE `" + table + "` ADD COLUMN `" + name + "` " + definition);
        } catch (Exception ignored) {
            // live shops keep working until the column is added
        }
    }
}
