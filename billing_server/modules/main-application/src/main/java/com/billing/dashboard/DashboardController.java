package com.billing.dashboard;

import com.billing.core.response.ResponseDO;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/dashboard")
public class DashboardController {

    private final DashboardService dashboardService;

    @GetMapping
    public ResponseDO summary(@RequestParam(required = false) String from,
                              @RequestParam(required = false) String to) {
        ResponseDO response = new ResponseDO();
        response.setSuccess(true);
        response.setData(dashboardService.summary(from, to));
        return response;
    }
}
