package com.nexus.erpbackend.presentation.readside.ledger;

import com.nexus.erpbackend.application.readside.LedgerReadSideService;
import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.util.List;

@RestController
@RequestMapping("/api/read/ledger")
public class LedgerReadController {
    private final LedgerReadSideService service;

    public LedgerReadController(LedgerReadSideService service) {
        this.service = service;
    }

    @GetMapping("/entries")
    public List<LedgerEntryResponse> listByTrace(
            @RequestParam(name = "traceToken") @NotBlank String traceToken,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        int safeLimit = limit == null ? 200 : Math.max(1, Math.min(500, limit));
        return service.listByTraceToken(traceToken, safeLimit);
    }

    @GetMapping("/entry")
    public LedgerEntryResponse getEntryById(
            @RequestParam(name = "id") @NotBlank String id
    ) {
        LedgerEntryResponse entry = service.getEntryById(id);
        if (entry == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "entry not found");
        return entry;
    }
}
