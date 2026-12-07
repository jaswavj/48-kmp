package com.billing.dashboard.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class DashboardData {
    private String from;
    private String to;
    private String grain;
    private InvoiceKpi invoice = new InvoiceKpi();
    private ExpenseKpi expense = new ExpenseKpi();
    private double profit;
    private double profitDelta;
    private List<DayPoint> trend = new ArrayList<>();
    private List<NamedTotal> vehicles = new ArrayList<>();
    private List<NamedTotal> expenseTypes = new ArrayList<>();
    private List<DueRow> dues = new ArrayList<>();
    private List<RecentInvoice> recentInvoices = new ArrayList<>();
    private List<RecentExpense> recentExpenses = new ArrayList<>();

    @Data
    public static class InvoiceKpi {
        private long count;
        private double hours;
        private double hire;
        private double operator;
        private double total;
        private double paid;
        private double due;
        private double cash;
        private double bank;
        private double delta;
    }

    @Data
    public static class ExpenseKpi {
        private long count;
        private double total;
        private double delta;
    }

    @Data
    public static class DayPoint {
        private String key;
        private String label;
        private double invoice;
        private double expense;
        private double paid;
    }

    @Data
    public static class NamedTotal {
        private String name;
        private long count;
        private double amount;
    }

    @Data
    public static class DueRow {
        private Long id;
        private String name;
        private String phone;
        private double due;
    }

    @Data
    public static class RecentInvoice {
        private Long id;
        private String invoiceNo;
        private String invoiceDate;
        private String customerName;
        private String vehicleTypeName;
        private double totalCharge;
        private double balance;
    }

    @Data
    public static class RecentExpense {
        private Long id;
        private String dateTime;
        private String typeName;
        private String content;
        private double amount;
    }
}
