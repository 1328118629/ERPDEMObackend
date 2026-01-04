package com.nexus.erpbackend.presentation.production;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/production")
public class ProductionReadController {
    private final JdbcTemplate jdbc;

    public ProductionReadController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/mos")
    public List<ProductionMoResponse> listMos(
            @RequestParam(name = "traceToken", required = false) String traceToken,
            @RequestParam(name = "orderId", required = false) String orderId,
            @RequestParam(name = "limit", required = false) Integer limit
    ) {
        String token = normalize(traceToken);
        String order = normalize(orderId);

        int safeLimit = limit == null ? 50 : Math.max(1, Math.min(200, limit));
        StringBuilder sql = new StringBuilder("""
            select mo_id, order_id, sku_id, status, planned_qty, due_date, trace_token, created_at
            from production_mos
            """);
        List<Object> args = new ArrayList<>();
        if (order != null && token != null) {
            sql.append(" where order_id = ? or trace_token = ? ");
            args.add(order);
            args.add(token);
        } else if (order != null) {
            sql.append(" where order_id = ? ");
            args.add(order);
        } else if (token != null) {
            sql.append(" where trace_token = ? ");
            args.add(token);
        }
        sql.append(" order by created_at desc limit ? ");
        args.add(safeLimit);

        return jdbc.query(sql.toString(), args.toArray(), (ResultSet rs, int rowNum) -> mapMo(rs));
    }

    @GetMapping("/mos/{id}")
    public ProductionMoResponse getMo(@PathVariable("id") String id) {
        String moId = normalize(id);
        if (moId == null) return null;
        List<ProductionMoResponse> rows = jdbc.query("""
            select mo_id, order_id, sku_id, status, planned_qty, due_date, trace_token, created_at
            from production_mos
            where mo_id = ?
            """, (ResultSet rs, int rowNum) -> mapMo(rs), moId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private ProductionMoResponse mapMo(ResultSet rs) throws java.sql.SQLException {
        ProductionMoResponse row = new ProductionMoResponse();
        row.setMoId(getString(rs, "mo_id"));
        row.setOrderId(getString(rs, "order_id"));
        row.setSkuId(getString(rs, "sku_id"));
        row.setStatus(normalize(getString(rs, "status"), "CREATED"));
        row.setPlannedQty(rs.getDouble("planned_qty"));
        row.setTraceToken(getString(rs, "trace_token"));
        Timestamp createdAt = rs.getTimestamp("created_at");
        row.setCreatedAt(createdAt == null ? null : createdAt.toInstant().toString());
        Date dueDate = null;
        try {
            dueDate = rs.getDate("due_date");
        } catch (Exception ignored) {
            dueDate = null;
        }
        row.setDueDateIso(dueDate == null ? null : dueDate.toLocalDate().toString());
        row.setCompletedQty(0.0);
        return row;
    }

    private String getString(ResultSet rs, String column) {
        try {
            return rs.getString(column);
        } catch (Exception ignored) {
            return null;
        }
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
}
