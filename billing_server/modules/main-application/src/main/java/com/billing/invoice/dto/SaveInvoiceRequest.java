package com.billing.invoice.dto;

import lombok.Data;

@Data
public class SaveInvoiceRequest {
    private Long customerId;
    private String customerName;
    private String customerPhone;
    private String customerAddress;
    private String invoiceDate;
    private Long vehicleTypeId;
    private String startTime;
    private String endTime;
    private Double operatorCharge;
    private Integer payMode;
    private Integer payType;
    private Double cashPaid;
    private Double bankPaid;
}
