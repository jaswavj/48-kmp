package com.billing.invoice.dto;

import lombok.Data;

@Data
public class InvoiceCustomerData {
    private Long id;
    private String name;
    private String phone;
    private String address;
    private Double dueBalance;
}
