package com.billing.invoice.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@EqualsAndHashCode(callSuper = true)
public class InvoicePrintData extends InvoiceListRow {
    private String companyName;
    private String companyAddress;
    private String companyGstin;
    private String companyBankDetails;
    private String amountInWords;
    /** Customer account balance before this bill. */
    private Double oldBalance;
}
