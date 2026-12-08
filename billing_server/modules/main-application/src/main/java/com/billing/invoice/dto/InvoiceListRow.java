package com.billing.invoice.dto;

import lombok.Data;

@Data
public class InvoiceListRow {
    private Long id;
    private String invoiceNo;
    private String invoiceDate;
    private Long customerId;
    private String customerName;
    private String customerPhone;
    private String customerAddress;
    private Long vehicleTypeId;
    private String vehicleTypeName;
    private String chargeUnit;
    private Double chargeRate;
    private String startTime;
    private String endTime;
    private Double startMeter;
    private Double endMeter;
    private Integer totalMinutes;
    private Double vehicleCharge;
    private Double operatorCharge;
    private Double totalCharge;
    private Double cashPaid;
    private Double bankPaid;
    private Double paid;
    private Double balance;
    private Integer paymentModeId;
    private String paymentMode;
    private Integer paymentType;
}
