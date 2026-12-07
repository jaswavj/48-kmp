package com.billing.invoice.dto;

import lombok.Data;

@Data
public class VehicleTypeData {
    private Long id;
    private String name;
    private String chargeUnit;
    private Double chargeRate;
    private Integer isActive;
}
