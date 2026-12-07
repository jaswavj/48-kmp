package com.billing.invoice.dto;

import lombok.Data;

@Data
public class InvoiceCustomerSaveRequest {
    private Long id;
    private String name;
    private String phone;
    private String address;
}
