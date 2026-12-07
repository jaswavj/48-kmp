package com.billing.users;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Seeds user_modules / user_permission to match the current KMP menu.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
@RequiredArgsConstructor
public class UserModuleCatalog {

    private final JdbcTemplate jdbcTemplate;

    /** id, name, is_group, group_id */
    private static final Object[][] MODULES = {
            {15, "Dashboard", 1, 0},
            {13, "Create Invoice", 1, 0},
            {14, "Invoice List", 1, 0},
            {140, "Customer Balance", 1, 0},
            {7, "Admin", 1, 0},
            {142, "Create User", 0, 7},
            {143, "Module Permission", 0, 7},
            {147, "Company Details", 0, 7},
            {12, "Expense", 1, 0},
            {152, "Expense Type", 0, 12},
            {153, "Expense Entry", 0, 12},
            {154, "Expense Report", 0, 12},
    };

    private static final int[] CURRENT_IDS = {
            7, 12, 13, 14, 15, 140, 142, 143, 147, 152, 153, 154
    };

    private static final int[] STAFF_IDS = {
            12, 13, 14, 15, 140, 152, 153, 154
    };

    private static final int[] ADMIN_IDS = {
            7, 142, 143, 147
    };

    @PostConstruct
    public void ensureCatalog() {
        ensureColumn("is_group", "int NOT NULL DEFAULT 1");
        ensureColumn("group_id", "int NOT NULL DEFAULT 0");
        ensureColumn("is_active", "int NOT NULL DEFAULT 1");
        for (Object[] row : MODULES) {
            upsert((int) row[0], (String) row[1], (int) row[2], (int) row[3]);
        }
        removeObsolete();
        syncPermissions();
        try {
            jdbcTemplate.execute("ALTER TABLE user_modules AUTO_INCREMENT = 200");
        } catch (Exception ignored) {
            // shop DBs without ALTER privilege still have the seeded rows
        }
    }

    private void removeObsolete() {
        String keep = Arrays.stream(CURRENT_IDS).mapToObj(String::valueOf).collect(Collectors.joining(","));
        try {
            jdbcTemplate.update("DELETE FROM user_permission WHERE module_id NOT IN (" + keep + ")");
            jdbcTemplate.update("DELETE FROM user_permission WHERE uid NOT IN (SELECT id FROM users)");
        } catch (Exception ignored) {
            // permission table may be locked on some shops
        }
        try {
            jdbcTemplate.update("DELETE FROM user_modules WHERE id NOT IN (" + keep + ")");
        } catch (Exception ignored) {
            deactivateHidden();
        }
    }

    private void deactivateHidden() {
        if (!hasColumn("is_active")) {
            return;
        }
        String keep = Arrays.stream(CURRENT_IDS).mapToObj(String::valueOf).collect(Collectors.joining(","));
        try {
            jdbcTemplate.update("UPDATE user_modules SET is_active = 0 WHERE id NOT IN (" + keep + ")");
        } catch (Exception ignored) {
            // older shops still hide unused menus from the client config
        }
    }

    private void syncPermissions() {
        Set<Long> adminUsers = new HashSet<>(queryLongs(
                "SELECT id FROM users WHERE is_active = 1 AND IFNULL(is_admin, 0) = 1"
        ));
        adminUsers.addAll(queryLongs(
                "SELECT DISTINCT uid FROM user_permission WHERE module_id = 7"
        ));
        List<Long> allUsers = queryLongs(
                "SELECT DISTINCT uid FROM user_permission UNION SELECT id FROM users WHERE is_active = 1 AND IFNULL(is_admin, 0) = 1"
        );
        if (allUsers.isEmpty()) {
            allUsers = queryLongs("SELECT id FROM users WHERE is_active = 1");
        }
        for (Long uid : allUsers) {
            if (uid == null) {
                continue;
            }
            grant(uid, STAFF_IDS);
            if (adminUsers.contains(uid)) {
                grant(uid, ADMIN_IDS);
            }
        }
    }

    private void grant(long uid, int[] moduleIds) {
        for (int moduleId : moduleIds) {
            try {
                jdbcTemplate.update(
                        "INSERT INTO user_permission (module_id, uid, date, time) "
                                + "SELECT ?, ?, CURDATE(), CURTIME() FROM DUAL "
                                + "WHERE NOT EXISTS ("
                                + "  SELECT 1 FROM user_permission x WHERE x.uid = ? AND x.module_id = ?"
                                + ")",
                        moduleId, uid, uid, moduleId
                );
            } catch (Exception ignored) {
                // permission table may be locked on some shops
            }
        }
    }

    private List<Long> queryLongs(String sql) {
        try {
            return jdbcTemplate.query(sql, (rs, i) -> rs.getLong(1));
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private void upsert(int id, String name, int isGroup, int groupId) {
        Integer exists = jdbcTemplate.query(
                "SELECT id FROM user_modules WHERE id = ?",
                rs -> rs.next() ? rs.getInt(1) : 0,
                id
        );
        if (exists != null && exists > 0) {
            if (hasColumn("is_active")) {
                jdbcTemplate.update(
                        "UPDATE user_modules SET module_name = ?, is_group = ?, group_id = ?, is_active = 1 WHERE id = ?",
                        name, isGroup, groupId, id
                );
                return;
            }
            jdbcTemplate.update(
                    "UPDATE user_modules SET module_name = ?, is_group = ?, group_id = ? WHERE id = ?",
                    name, isGroup, groupId, id
            );
            return;
        }
        if (hasColumn("is_active")) {
            jdbcTemplate.update(
                    "INSERT INTO user_modules (id, module_name, is_group, group_id, is_active) VALUES (?, ?, ?, ?, 1)",
                    id, name, isGroup, groupId
            );
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO user_modules (id, module_name, is_group, group_id) VALUES (?, ?, ?, ?)",
                id, name, isGroup, groupId
        );
    }

    private void ensureColumn(String name, String definition) {
        if (hasColumn(name)) {
            return;
        }
        try {
            jdbcTemplate.execute("ALTER TABLE user_modules ADD COLUMN " + name + " " + definition);
        } catch (Exception ignored) {
            // older shop DBs keep working until the column is added
        }
    }

    private boolean hasColumn(String name) {
        try {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.COLUMNS "
                            + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_modules' AND COLUMN_NAME = ?",
                    Integer.class,
                    name
            );
            return count != null && count > 0;
        } catch (Exception ignored) {
            return false;
        }
    }
}
