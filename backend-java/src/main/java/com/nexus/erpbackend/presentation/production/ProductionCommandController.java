package com.nexus.erpbackend.presentation.production;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Date;
import java.time.LocalDate;
import java.util.Map;

@RestController
@RequestMapping("/api/production")
public class ProductionCommandController {
    private final JdbcTemplate jdbc;

    public ProductionCommandController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/mos")
    public Map<String, Object> upsertMo(@RequestBody ProductionMoUpsertRequest req) {
        String moId = normalize(req.getMoId());
        String skuId = normalize(req.getSkuId());
        if (moId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "moId is required");
        if (skuId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "skuId is required");

        String orderId = normalize(req.getOrderId());
        String status = normalize(req.getStatus(), "CREATED");
        double plannedQty = req.getPlannedQty() == null ? 0.0 : Math.max(0.0, req.getPlannedQty());
        String traceToken = normalize(req.getTraceToken());
        Date dueDate = parseDate(req.getDueDateIso());

        jdbc.update("""
            insert into production_mos(
                mo_id, order_id, sku_id, status, planned_qty, due_date, trace_token
            )
            values (?, ?, ?, ?, ?, ?, ?)
            on conflict (mo_id) do update set
                order_id = excluded.order_id,
                sku_id = excluded.sku_id,
                status = excluded.status,
                planned_qty = excluded.planned_qty,
                due_date = excluded.due_date,
                trace_token = excluded.trace_token
            """,
            moId,
            orderId,
            skuId,
            status,
            plannedQty,
            dueDate,
            traceToken
        );

        return Map.of("ok", true, "moId", moId);
    }

    private String normalize(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String normalize(String value, String fallback) {
        String trimmed = normalize(value);
        return trimmed == null ? fallback : trimmed;
    }

    private Date parseDate(String value) {
        String trimmed = normalize(value);
        if (trimmed == null) return null;
        try {
            return Date.valueOf(LocalDate.parse(trimmed));
        } catch (Exception ignored) {
            return null;
        }
    }
}

