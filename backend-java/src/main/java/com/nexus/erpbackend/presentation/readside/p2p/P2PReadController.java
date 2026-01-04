package com.nexus.erpbackend.presentation.readside.p2p;

import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.nexus.erpbackend.application.readside.P2PReadSideService;
import com.nexus.erpbackend.application.readside.P2PReadSideSearchService;

import java.util.List;

@RestController
@RequestMapping("/api/read/p2p")
public class P2PReadController {

    private final P2PReadSideService service;
    private final P2PReadSideSearchService searchService;

    public P2PReadController(P2PReadSideService service, P2PReadSideSearchService searchService) {
        this.service = service;
        this.searchService = searchService;
    }

    @GetMapping("/summary")
    public P2PSummaryResponse summary(@RequestParam(name = "poId") @NotBlank String poId) {
        return service.buildSummary(poId);
    }

    @GetMapping("/detail")
    public P2PDetailResponse detail(@RequestParam(name = "poId") @NotBlank String poId) {
        return service.buildDetail(poId);
    }

    @GetMapping("/gate")
    public P2PGateResponse gate(@RequestParam(name = "poId") @NotBlank String poId) {
        return service.buildGate(poId);
    }

    @GetMapping("/search")
    public List<P2PSearchItem> search(
            @RequestParam(name = "query") @NotBlank String query,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        int safeLimit = limit == null ? 12 : Math.max(1, Math.min(30, limit));
        return searchService.search(query, safeLimit);
    }

    @GetMapping("/recent")
    public List<P2PSummaryResponse> recent(@RequestParam(name = "limit", required = false) Integer limit) {
        int safeLimit = limit == null ? 12 : Math.max(1, Math.min(30, limit));
        return service.listRecent(safeLimit);
    }
}
