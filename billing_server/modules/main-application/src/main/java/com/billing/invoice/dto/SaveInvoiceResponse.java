package com.billing.invoice.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class SaveInvoiceResponse {
    private String invoiceNo;
    private Long invoiceId;
    private Double vehicleCharge;
    private Double operatorCharge;
    private Double totalCharge;
    private Double paid;
    private Double balance;
}
