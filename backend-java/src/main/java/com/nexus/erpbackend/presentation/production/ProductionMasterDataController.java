package com.nexus.erpbackend.presentation.production;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/production")
public class ProductionMasterDataController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public ProductionMasterDataController(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/lines")
    public List<Map<String, Object>> listLines() {
        ensureDefaultLines();
        return jdbc.query(
            "select line_id, name, type, updated_at from production_lines order by line_id",
            (ResultSet rs, int rowNum) -> Map.of(
                "id", rs.getString("line_id"),
                "name", rs.getString("name"),
                "type", rs.getString("type"),
                "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
            )
        );
    }

    @GetMapping("/machines")
    public List<Map<String, Object>> listMachines() {
        ensureDefaultMachines();
        return jdbc.query(
            "select machine_id, name, line_id, state, daily_capacity, updated_at from production_machines order by machine_id",
            (ResultSet rs, int rowNum) -> Map.of(
                "id", rs.getString("machine_id"),
                "name", rs.getString("name"),
                "lineId", rs.getString("line_id"),
                "state", rs.getString("state"),
                "dailyCapacity", rs.getDouble("daily_capacity"),
                "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
            )
        );
    }

    @GetMapping("/work-centers")
    public List<Map<String, Object>> listWorkCenters() {
        return jdbc.query(
            "select work_center_id, name, type, line_id, machine_ids::text as machine_ids_text, status, scada_tag, daily_capacity, updated_at from production_work_centers order by work_center_id",
            (ResultSet rs, int rowNum) -> Map.of(
                "id", rs.getString("work_center_id"),
                "name", rs.getString("name"),
                "type", rs.getString("type"),
                "lineId", rs.getString("line_id"),
                "machineIds", parseMachineIds(rs.getString("machine_ids_text")),
                "status", rs.getString("status"),
                "scadaTag", rs.getString("scada_tag"),
                "dailyCapacity", rs.getDouble("daily_capacity"),
                "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
            )
        );
    }

    @PostMapping("/work-centers")
    public Map<String, Object> upsertWorkCenter(@RequestBody Map<String, Object> payload) {
        String id = normalize(stringVal(payload.get("id")));
        String name = normalize(stringVal(payload.get("name")));
        String type = normalize(stringVal(payload.get("type")), "OTHER");
        if (id == null || name == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id and name are required");
        }
        String lineId = normalize(stringVal(payload.get("lineId")));
        String status = normalize(stringVal(payload.get("status")), "ACTIVE");
        String scadaTag = normalize(stringVal(payload.get("scadaTag")));
        Double dailyCapacity = numberVal(payload.get("dailyCapacity"));
        List<String> machineIds = listVal(payload.get("machineIds"));
        String machineJson = serializeJson(machineIds);

        jdbc.update("""
            insert into production_work_centers(
                work_center_id, name, type, line_id, machine_ids, status, scada_tag, daily_capacity, updated_at
            )
            values (?, ?, ?, ?, ?::jsonb, ?, ?, ?, now())
            on conflict (work_center_id) do update set
                name = excluded.name,
                type = excluded.type,
                line_id = excluded.line_id,
                machine_ids = excluded.machine_ids,
                status = excluded.status,
                scada_tag = excluded.scada_tag,
                daily_capacity = excluded.daily_capacity,
                updated_at = now()
            """,
            id,
            name,
            type,
            lineId,
            machineJson,
            status,
            scadaTag,
            dailyCapacity == null ? 0.0 : dailyCapacity
        );
        return Map.of("ok", true, "id", id);
    }

    @DeleteMapping("/work-centers/{id}")
    public Map<String, Object> deleteWorkCenter(@PathVariable("id") String id) {
        String wid = normalize(id);
        if (wid == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id is required");
        jdbc.update("delete from production_work_centers where work_center_id = ?", wid);
        return Map.of("ok", true, "id", wid);
    }

    private void ensureDefaultLines() {
        Integer count = jdbc.queryForObject("select count(1) from production_lines", Integer.class);
        if (count != null && count > 0) return;
        jdbc.update("insert into production_lines(line_id, name, type, updated_at) values(?,?,?,now())", "LINE-01", "Mass Line A", "MASS_PRODUCTION");
        jdbc.update("insert into production_lines(line_id, name, type, updated_at) values(?,?,?,now())", "LINE-02", "Sample Studio", "SAMPLE_STUDIO");
    }

    private void ensureDefaultMachines() {
        Integer count = jdbc.queryForObject("select count(1) from production_machines", Integer.class);
        if (count != null && count > 0) return;
        jdbc.update("insert into production_machines(machine_id, name, line_id, state, daily_capacity, updated_at) values(?,?,?,?,?,now())",
            "M1-SEW-01", "JUKI SEW 01", "LINE-01", "RUNNING", 50);
        jdbc.update("insert into production_machines(machine_id, name, line_id, state, daily_capacity, updated_at) values(?,?,?,?,?,now())",
            "M1-SEW-02", "JUKI SEW 02", "LINE-01", "IDLE", 50);
        jdbc.update("insert into production_machines(machine_id, name, line_id, state, daily_capacity, updated_at) values(?,?,?,?,?,now())",
            "M1-CUT-01", "AUTO CUTTER X", "LINE-01", "RUNNING", 200);
    }

    private List<String> parseMachineIds(String jsonText) {
        if (jsonText == null || jsonText.trim().isEmpty()) return List.of();
        try {
            return objectMapper.readValue(jsonText, new TypeReference<List<String>>() {});
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private String serializeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    private String stringVal(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private Double numberVal(Object value) {
        if (value == null) return null;
        try {
            return Double.parseDouble(String.valueOf(value));
        } catch (Exception ignored) {
            return null;
        }
    }

    private List<String> listVal(Object value) {
        if (value == null) return List.of();
        if (value instanceof List<?> list) {
            List<String> out = new ArrayList<>();
            for (Object v : list) {
                String s = stringVal(v);
                if (s != null && !s.trim().isEmpty()) out.add(s.trim());
            }
            return out;
        }
        return List.of();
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

