package com.billing.invoice;

import com.billing.core.response.ResponseDO;
import com.billing.invoice.dto.InvoiceCustomerSaveRequest;
import com.billing.invoice.dto.SaveInvoiceRequest;
import com.billing.invoice.dto.VehicleTypeSaveRequest;
import com.billing.security.PlatformSecurityContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/invoice")
public class InvoiceController {

    private final InvoiceService invoiceService;
    private final PlatformSecurityContext securityContext;

    @GetMapping("/types")
    public ResponseDO types() {
        return ok(invoiceService.types());
    }

    @PostMapping("/types")
    public ResponseDO saveType(@RequestBody VehicleTypeSaveRequest request) {
        invoiceService.saveType(request);
        return ok(true);
    }

    @PostMapping("/types/{id}/block")
    public ResponseDO blockType(@PathVariable Long id) {
        invoiceService.blockType(id);
        return ok(true);
    }

    @GetMapping("/customers")
    public ResponseDO customers(@RequestParam(required = false) String query,
                                @RequestParam(defaultValue = "0") int page,
                                @RequestParam(defaultValue = "25") int size) {
        return ok(invoiceService.customers(query, page, size));
    }

    @PostMapping("/customers")
    public ResponseDO saveCustomer(@RequestBody InvoiceCustomerSaveRequest request) {
        return ok(invoiceService.saveCustomer(request));
    }

    @PostMapping("/save")
    public ResponseDO save(@RequestBody SaveInvoiceRequest request) {
        return ok(invoiceService.save(request, currentUserId()));
    }

    @GetMapping("/list")
    public ResponseDO list(@RequestParam(required = false) String query,
                           @RequestParam(required = false) String from,
                           @RequestParam(required = false) String to,
                           @RequestParam(defaultValue = "0") int page,
                           @RequestParam(defaultValue = "25") int size) {
        return ok(invoiceService.list(query, from, to, page, size));
    }

    @GetMapping("/edit/{id}")
    public ResponseDO edit(@PathVariable Long id) {
        return ok(invoiceService.get(id));
    }

    @GetMapping("/print/{id}")
    public ResponseDO print(@PathVariable Long id) {
        return ok(invoiceService.print(id));
    }

    @PostMapping("/update/{id}")
    public ResponseDO update(@PathVariable Long id, @RequestBody SaveInvoiceRequest request) {
        return ok(invoiceService.update(id, request, currentUserId()));
    }

    @PostMapping("/{id}/delete")
    public ResponseDO delete(@PathVariable Long id) {
        invoiceService.delete(id);
        return ok(true);
    }

    private Long currentUserId() {
        return securityContext.authenticateUser().getId();
    }

    private ResponseDO ok(Object data) {
        ResponseDO response = new ResponseDO();
        response.setSuccess(true);
        response.setData(data);
        return response;
    }
}
