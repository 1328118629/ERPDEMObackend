package com.nexus.erpbackend.presentation.statelog;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.nexus.erpbackend.application.statelog.StateLogService;

@RestController
@RequestMapping("/api/state-logs")
public class StateLogController {

    private final StateLogService service;

    public StateLogController(StateLogService service) {
        this.service = service;
    }

    @GetMapping
    public List<StateLogResponse> list(
            @RequestParam(name = "traceToken", required = false) String traceToken,
            @RequestParam(name = "subjectId", required = false) String subjectId,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        return service.list(traceToken, subjectId, limit);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> append(@Valid @RequestBody StateLogRequest request) {
        boolean created = service.append(request);
        return ResponseEntity.status(created ? HttpStatus.CREATED : HttpStatus.OK).body(Map.of(
                "ok", true,
                "created", created,
                "timestamp", Instant.now().toString()
        ));
    }

    @PostMapping("/backfill-ledger")
    public ResponseEntity<Map<String, Object>> backfillLedger(
            @RequestParam(name = "traceToken", required = false) String traceToken,
            @RequestParam(name = "subjectId", required = false) String subjectId,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        int posted = service.backfillLedger(traceToken, subjectId, limit);
        return ResponseEntity.ok(Map.of(
                "ok", true,
                "posted", posted,
                "timestamp", Instant.now().toString()
        ));
    }
}
























