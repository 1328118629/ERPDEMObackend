package com.nexus.erpbackend.presentation.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/planning")
public class PlanningController {
    private final JdbcTemplate jdbc;

    public PlanningController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/active")
    public Map<String, Object> getActivePlan() {
        List<Map<String, Object>> rows = jdbc.query(
                """
                select plan_id, code, version, total_budget, status, created_at, updated_at
                  from planning_plans
                 where status <> 'CLOSED'
                 order by updated_at desc
                 limit 1
                """,
                (rs, rowNum) -> Map.of(
                        "planId", rs.getString("plan_id"),
                        "code", rs.getString("code"),
                        "version", rs.getInt("version"),
                        "totalBudget", rs.getDouble("total_budget"),
                        "status", rs.getString("status"),
                        "createdAt", rs.getTimestamp("created_at").toInstant().toString(),
                        "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "planning not found");
        return rows.get(0);
    }

    @GetMapping("/{planId}")
    public Map<String, Object> getPlan(@PathVariable("planId") String planId) {
        List<Map<String, Object>> rows = jdbc.query(
                """
                select plan_id, code, version, total_budget, status, created_at, updated_at
                  from planning_plans
                 where plan_id = ?
                """,
                new Object[]{planId.trim()},
                (rs, rowNum) -> Map.of(
                        "planId", rs.getString("plan_id"),
                        "code", rs.getString("code"),
                        "version", rs.getInt("version"),
                        "totalBudget", rs.getDouble("total_budget"),
                        "status", rs.getString("status"),
                        "createdAt", rs.getTimestamp("created_at").toInstant().toString(),
                        "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "planning not found");
        return rows.get(0);
    }

    @PostMapping
    public Map<String, Object> upsertPlan(@Valid @RequestBody PlanningUpsertRequest req) {
        String planId = req.planId.trim();
        String code = req.code.trim();
        int version = Math.max(0, req.version);
        double totalBudget = Math.max(0.0, req.totalBudget);
        String status = req.status.trim();

        int updated = jdbc.update(
                """
                update planning_plans
                   set code=?,
                       version=?,
                       total_budget=?,
                       status=?,
                       updated_at=now()
                 where plan_id=?
                """,
                code,
                version,
                totalBudget,
                status,
                planId
        );
        if (updated == 0) {
            Timestamp createdAt = req.createdAtIso == null ? Timestamp.from(Instant.now()) : parseTimestamp(req.createdAtIso);
            jdbc.update(
                    """
                    insert into planning_plans(
                        plan_id, code, version, total_budget, status, created_at, updated_at
                    ) values(?,?,?,?,?,?,now())
                    """,
                    planId,
                    code,
                    version,
                    totalBudget,
                    status,
                    createdAt
            );
        }
        return Map.of("ok", true, "planId", planId);
    }

    private Timestamp parseTimestamp(String iso) {
        String raw = iso == null ? "" : iso.trim();
        if (raw.isEmpty()) return Timestamp.from(Instant.now());
        try {
            return Timestamp.from(Instant.parse(raw));
        } catch (Exception ignored) {
            return Timestamp.from(Instant.now());
        }
    }

    public static class PlanningUpsertRequest {
        @NotBlank public String planId;
        @NotBlank public String code;
        public int version;
        @PositiveOrZero public double totalBudget;
        @NotBlank public String status;
        public String createdAtIso;
    }
}
