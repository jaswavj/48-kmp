package com.billing.invoice.dto;

import lombok.Data;

@Data
public class VehicleTypeSaveRequest {
    private Long id;
    private String name;
    private String chargeUnit;
    private Double chargeRate;
}
