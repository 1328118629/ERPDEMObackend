package com.nexus.erpbackend.presentation.readside.inventory;

import com.nexus.erpbackend.application.readside.InventoryReadSideService;
import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/read/inventory")
public class InventoryReadController {
    private final InventoryReadSideService readSideService;

    public InventoryReadController(InventoryReadSideService readSideService) {
        this.readSideService = readSideService;
    }

    @GetMapping("/cogs")
    public InventoryCogsResponse cogs(@RequestParam(name = "orderId") @NotBlank String orderId) {
        return readSideService.getCogsByOrder(orderId);
    }
}
