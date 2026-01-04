package com.nexus.erpbackend.presentation.governance;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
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
@RequestMapping("/api/governance/tickets")
public class GovernanceTicketController {
    private final JdbcTemplate jdbc;

    public GovernanceTicketController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/{ticketId}")
    public Map<String, Object> getTicket(@PathVariable("ticketId") String ticketId) {
        List<Map<String, Object>> rows = jdbc.query(
                """
                select ticket_id, source_trace_token, trigger_log_id, domain_id, category, description,
                       status, severity, created_at, resolved_at, resolution_action, responsible_actor, updated_at
                  from governance_tickets
                 where ticket_id = ?
                """,
                new Object[]{ticketId.trim()},
                (rs, rowNum) -> {
                    Map<String, Object> row = new java.util.HashMap<>();
                    row.put("id", rs.getString("ticket_id"));
                    row.put("sourceTraceToken", rs.getString("source_trace_token"));
                    row.put("triggerLogId", rs.getString("trigger_log_id"));
                    row.put("domainId", rs.getString("domain_id"));
                    row.put("category", rs.getString("category"));
                    row.put("description", rs.getString("description"));
                    row.put("status", rs.getString("status"));
                    row.put("severity", rs.getString("severity"));
                    row.put("createdAt", rs.getTimestamp("created_at").toInstant().toString());
                    row.put("resolvedAt", rs.getTimestamp("resolved_at") == null ? null : rs.getTimestamp("resolved_at").toInstant().toString());
                    row.put("resolutionAction", rs.getString("resolution_action"));
                    row.put("responsibleActor", rs.getString("responsible_actor"));
                    return row;
                }
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "ticket not found");
        return rows.get(0);
    }

    @PostMapping
    public Map<String, Object> upsertTicket(@Valid @RequestBody GovernanceTicketUpsertRequest req) {
        String id = req.id.trim();
        String sourceTraceToken = req.sourceTraceToken.trim();
        String triggerLogId = req.triggerLogId.trim();
        String domainId = req.domainId.trim();
        String category = req.category.trim();
        String description = req.description.trim();
        String status = req.status.trim();
        String severity = req.severity.trim();
        Timestamp createdAt = parseTimestamp(req.createdAtIso, Instant.now());
        Timestamp resolvedAt = req.resolvedAtIso == null ? null : parseTimestamp(req.resolvedAtIso, Instant.now());
        String resolutionAction = req.resolutionAction == null ? null : req.resolutionAction.trim();
        String responsibleActor = req.responsibleActor == null ? null : req.responsibleActor.trim();

        int updated = jdbc.update(
                """
                update governance_tickets
                   set source_trace_token=?,
                       trigger_log_id=?,
                       domain_id=?,
                       category=?,
                       description=?,
                       status=?,
                       severity=?,
                       resolved_at=?,
                       resolution_action=?,
                       responsible_actor=?,
                       updated_at=now()
                 where ticket_id=?
                """,
                sourceTraceToken,
                triggerLogId,
                domainId,
                category,
                description,
                status,
                severity,
                resolvedAt,
                resolutionAction,
                responsibleActor,
                id
        );
        if (updated == 0) {
            jdbc.update(
                    """
                    insert into governance_tickets(
                        ticket_id, source_trace_token, trigger_log_id, domain_id, category, description,
                        status, severity, created_at, resolved_at, resolution_action, responsible_actor, updated_at
                    ) values(?,?,?,?,?,?,?,?,?,?,?,?,now())
                    """,
                    id,
                    sourceTraceToken,
                    triggerLogId,
                    domainId,
                    category,
                    description,
                    status,
                    severity,
                    createdAt,
                    resolvedAt,
                    resolutionAction,
                    responsibleActor
            );
        }
        return Map.of("ok", true, "id", id);
    }

    private Timestamp parseTimestamp(String iso, Instant fallback) {
        String raw = iso == null ? "" : iso.trim();
        if (raw.isEmpty()) return Timestamp.from(fallback);
        try {
            return Timestamp.from(Instant.parse(raw));
        } catch (Exception ignored) {
            return Timestamp.from(fallback);
        }
    }

    public static class GovernanceTicketUpsertRequest {
        @NotBlank public String id;
        @NotBlank public String sourceTraceToken;
        @NotBlank public String triggerLogId;
        @NotBlank public String domainId;
        @NotBlank public String category;
        @NotBlank public String description;
        @NotBlank public String status;
        @NotBlank public String severity;
        public String createdAtIso;
        public String resolvedAtIso;
        public String resolutionAction;
        public String responsibleActor;
    }
}
