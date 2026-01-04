package com.nexus.erpbackend.presentation.readside.aggregate;

import com.nexus.erpbackend.application.readside.ReadSideAggregateService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/read/cards")
public class ReadSideAggregateController {
    private final ReadSideAggregateService service;

    public ReadSideAggregateController(ReadSideAggregateService service) {
        this.service = service;
    }

    @GetMapping("/aggregate")
    public ReadSideAggregateResponse aggregate(
            @RequestParam(name = "poId", required = false) String poId,
            @RequestParam(name = "orderId", required = false) String orderId,
            @RequestParam(name = "traceToken", required = false) String traceToken,
            @RequestParam(name = "ledgerLimit", required = false) Integer ledgerLimit
    ) {
        int safeLimit = ledgerLimit == null ? 200 : Math.max(1, Math.min(500, ledgerLimit));
        return service.aggregate(poId, orderId, traceToken, safeLimit);
    }
}
