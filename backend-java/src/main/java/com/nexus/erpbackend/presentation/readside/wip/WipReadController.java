package com.nexus.erpbackend.presentation.readside.wip;

import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.nexus.erpbackend.application.readside.WipReadSideService;
import com.nexus.erpbackend.application.readside.WipReadSideSearchService;

import java.util.List;

@RestController
@RequestMapping("/api/read/wip")
public class WipReadController {

    private final WipReadSideService service;
    private final WipReadSideSearchService searchService;

    public WipReadController(WipReadSideService service, WipReadSideSearchService searchService) {
        this.service = service;
        this.searchService = searchService;
    }

    @GetMapping("/summary")
    public WipSummaryResponse summary(@RequestParam(name = "moId") @NotBlank String moId) {
        return service.buildSummary(moId);
    }

    @GetMapping("/search")
    public List<WipSearchItem> search(
            @RequestParam(name = "query") @NotBlank String query,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        int safeLimit = limit == null ? 12 : Math.max(1, Math.min(30, limit));
        return searchService.search(query, safeLimit);
    }
}



