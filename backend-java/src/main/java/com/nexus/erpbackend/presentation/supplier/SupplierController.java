package com.nexus.erpbackend.presentation.supplier;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/suppliers")
public class SupplierController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    private static final TypeReference<List<Map<String, Object>>> LIST_OF_MAP = new TypeReference<>() {};

    public SupplierController(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    public List<Map<String, Object>> listSuppliers(@RequestParam(name = "type", required = false) String type) {
        String sql = "select * from suppliers";
        List<Object> args = new ArrayList<>();
        if (type != null && !type.trim().isEmpty() && !"ALL".equalsIgnoreCase(type.trim())) {
            sql += " where type = ?";
            args.add(type.trim());
        }
        sql += " order by updated_at desc";
        return jdbc.query(sql, args.toArray(), (rs, rowNum) -> toSupplierResponse(
                rs.getString("supplier_id"),
                rs.getString("name"),
                rs.getString("type"),
                rs.getString("category"),
                rs.getString("contact_person"),
                rs.getString("phone"),
                rs.getString("payment_term"),
                rs.getString("logo_initials"),
                rs.getString("settlement_term_code"),
                rs.getInt("reconciliation_cycle_days"),
                rs.getString("tax_id"),
                rs.getString("invoice_type"),
                rs.getString("tier"),
                rs.getBoolean("is_strategic"),
                rs.getBoolean("is_risk_warning"),
                rs.getString("risk_type"),
                rs.getString("risk_reason"),
                rs.getString("risk_solution"),
                rs.getString("qualification_status"),
                rs.getBoolean("is_qualified"),
                rs.getString("qualification_expires_at"),
                rs.getString("qualification_note"),
                rs.getDouble("total_score"),
                rs.getDouble("quality_rate"),
                rs.getDouble("on_time_rate"),
                rs.getDouble("cost_exposure"),
                rs.getString("on_time_breakdown_json"),
                rs.getString("defect_breakdown_json"),
                rs.getTimestamp("created_at").toInstant().toString(),
                rs.getTimestamp("updated_at").toInstant().toString()
        ));
    }

    @GetMapping("/{supplierId}")
    public Map<String, Object> getSupplier(@PathVariable("supplierId") String supplierId) {
        List<Map<String, Object>> rows = jdbc.query(
                "select * from suppliers where supplier_id=?",
                new Object[]{supplierId.trim()},
                (rs, rowNum) -> toSupplierResponse(
                        rs.getString("supplier_id"),
                        rs.getString("name"),
                        rs.getString("type"),
                        rs.getString("category"),
                        rs.getString("contact_person"),
                        rs.getString("phone"),
                        rs.getString("payment_term"),
                        rs.getString("logo_initials"),
                        rs.getString("settlement_term_code"),
                        rs.getInt("reconciliation_cycle_days"),
                        rs.getString("tax_id"),
                        rs.getString("invoice_type"),
                        rs.getString("tier"),
                        rs.getBoolean("is_strategic"),
                        rs.getBoolean("is_risk_warning"),
                        rs.getString("risk_type"),
                        rs.getString("risk_reason"),
                        rs.getString("risk_solution"),
                        rs.getString("qualification_status"),
                        rs.getBoolean("is_qualified"),
                        rs.getString("qualification_expires_at"),
                        rs.getString("qualification_note"),
                        rs.getDouble("total_score"),
                        rs.getDouble("quality_rate"),
                        rs.getDouble("on_time_rate"),
                        rs.getDouble("cost_exposure"),
                        rs.getString("on_time_breakdown_json"),
                        rs.getString("defect_breakdown_json"),
                        rs.getTimestamp("created_at").toInstant().toString(),
                        rs.getTimestamp("updated_at").toInstant().toString()
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "supplier not found");
        return rows.get(0);
    }

    @PostMapping
    public Map<String, Object> upsertSupplier(@Valid @RequestBody SupplierUpsertRequest req) throws Exception {
        String id = normalize(req.id);
        String name = normalize(req.name);
        if (id.isEmpty() || name.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id and name are required");

        String onTimeJson = objectMapper.writeValueAsString(req.onTimeBreakdown == null ? List.of() : req.onTimeBreakdown);
        String defectJson = objectMapper.writeValueAsString(req.defectBreakdown == null ? List.of() : req.defectBreakdown);

        int updated = jdbc.update("""
                update suppliers
                   set name=?,
                       type=?,
                       category=?,
                       contact_person=?,
                       phone=?,
                       payment_term=?,
                       logo_initials=?,
                       settlement_term_code=?,
                       reconciliation_cycle_days=?,
                       tax_id=?,
                       invoice_type=?,
                       tier=?,
                       is_strategic=?,
                       is_risk_warning=?,
                       risk_type=?,
                       risk_reason=?,
                       risk_solution=?,
                       qualification_status=?,
                       is_qualified=?,
                       qualification_expires_at=?,
                       qualification_note=?,
                       total_score=?,
                       quality_rate=?,
                       on_time_rate=?,
                       cost_exposure=?,
                       on_time_breakdown_json=(?::jsonb),
                       defect_breakdown_json=(?::jsonb),
                       updated_at=now()
                 where supplier_id=?
                """,
                name,
                normalize(req.type, "SRM"),
                normalize(req.category, "TBD"),
                normalize(req.contactPerson),
                normalize(req.phone),
                normalize(req.paymentTerm),
                normalize(req.logoInitials),
                normalize(req.settlementTermCode, ""),
                req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                normalize(req.taxId),
                normalize(req.invoiceType, "VAT_NORMAL"),
                normalize(req.tier, "Tier B"),
                req.isStrategic != null && req.isStrategic,
                req.isRiskWarning != null && req.isRiskWarning,
                normalize(req.riskType, "NONE"),
                normalize(req.riskReason),
                normalize(req.riskSolution),
                normalize(req.qualificationStatus, "APPROVED"),
                req.isQualified == null || req.isQualified,
                normalize(req.qualificationExpiresAt),
                normalize(req.qualificationNote),
                req.totalScore == null ? 0 : req.totalScore,
                req.qualityRate == null ? 0 : req.qualityRate,
                req.onTimeRate == null ? 0 : req.onTimeRate,
                req.costExposure == null ? 0 : req.costExposure,
                onTimeJson,
                defectJson,
                id
        );
        if (updated == 0) {
            jdbc.update("""
                    insert into suppliers(
                        supplier_id, name, type, category, contact_person, phone, payment_term, logo_initials,
                        settlement_term_code, reconciliation_cycle_days, tax_id, invoice_type, tier, is_strategic,
                        is_risk_warning, risk_type, risk_reason, risk_solution, qualification_status, is_qualified,
                        qualification_expires_at, qualification_note, total_score, quality_rate, on_time_rate, cost_exposure,
                        on_time_breakdown_json, defect_breakdown_json, created_at, updated_at
                    ) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,(?::jsonb),(?::jsonb),now(),now())
                    """,
                    id,
                    name,
                    normalize(req.type, "SRM"),
                    normalize(req.category, "TBD"),
                    normalize(req.contactPerson),
                    normalize(req.phone),
                    normalize(req.paymentTerm),
                    normalize(req.logoInitials),
                    normalize(req.settlementTermCode, ""),
                    req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                    normalize(req.taxId),
                    normalize(req.invoiceType, "VAT_NORMAL"),
                    normalize(req.tier, "Tier B"),
                    req.isStrategic != null && req.isStrategic,
                    req.isRiskWarning != null && req.isRiskWarning,
                    normalize(req.riskType, "NONE"),
                    normalize(req.riskReason),
                    normalize(req.riskSolution),
                    normalize(req.qualificationStatus, "APPROVED"),
                    req.isQualified == null || req.isQualified,
                    normalize(req.qualificationExpiresAt),
                    normalize(req.qualificationNote),
                    req.totalScore == null ? 0 : req.totalScore,
                    req.qualityRate == null ? 0 : req.qualityRate,
                    req.onTimeRate == null ? 0 : req.onTimeRate,
                    req.costExposure == null ? 0 : req.costExposure,
                    onTimeJson,
                    defectJson
            );
        }
        return Map.of("ok", true, "supplierId", id);
    }

    @PostMapping("/{supplierId}/qualification")
    public Map<String, Object> updateQualification(@PathVariable("supplierId") String supplierId, @Valid @RequestBody SupplierQualificationRequest req) {
        String id = normalize(supplierId);
        int updated = jdbc.update("""
                update suppliers
                   set qualification_status=?,
                       is_qualified=?,
                       qualification_expires_at=?,
                       qualification_note=?,
                       updated_at=now()
                 where supplier_id=?
                """,
                normalize(req.qualificationStatus, "APPROVED"),
                req.isQualified,
                normalize(req.qualificationExpiresAt),
                normalize(req.qualificationNote),
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "supplier not found");
        return Map.of("ok", true, "supplierId", id);
    }

    @PostMapping("/{supplierId}/terms")
    public Map<String, Object> updateCommercialTerms(@PathVariable("supplierId") String supplierId, @Valid @RequestBody SupplierTermsRequest req) {
        String id = normalize(supplierId);
        int updated = jdbc.update("""
                update suppliers
                   set payment_term=?,
                       settlement_term_code=?,
                       reconciliation_cycle_days=?,
                       tax_id=?,
                       invoice_type=?,
                       updated_at=now()
                 where supplier_id=?
                """,
                normalize(req.paymentTerm),
                normalize(req.settlementTermCode, ""),
                req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                normalize(req.taxId),
                normalize(req.invoiceType, "VAT_NORMAL"),
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "supplier not found");
        return Map.of("ok", true, "supplierId", id);
    }

    private Map<String, Object> toSupplierResponse(
            String id,
            String name,
            String type,
            String category,
            String contactPerson,
            String phone,
            String paymentTerm,
            String logoInitials,
            String settlementTermCode,
            int reconciliationCycleDays,
            String taxId,
            String invoiceType,
            String tier,
            boolean isStrategic,
            boolean isRiskWarning,
            String riskType,
            String riskReason,
            String riskSolution,
            String qualificationStatus,
            boolean isQualified,
            String qualificationExpiresAt,
            String qualificationNote,
            double totalScore,
            double qualityRate,
            double onTimeRate,
            double costExposure,
            String onTimeJson,
            String defectJson,
            String createdAt,
            String updatedAt
    ) {
        Map<String, Object> profile = new HashMap<>();
        profile.put("id", id);
        profile.put("name", name);
        profile.put("type", type);
        profile.put("category", category);
        profile.put("contactPerson", contactPerson == null ? "" : contactPerson);
        profile.put("phone", phone == null ? "" : phone);
        profile.put("paymentTerm", paymentTerm == null ? "" : paymentTerm);
        profile.put("logoInitials", logoInitials == null ? "" : logoInitials);
        profile.put("settlementTermCode", settlementTermCode == null ? "" : settlementTermCode);
        profile.put("reconciliationCycleDays", reconciliationCycleDays);
        profile.put("taxId", taxId == null ? "" : taxId);
        profile.put("invoiceType", invoiceType == null ? "VAT_NORMAL" : invoiceType);

        Map<String, Object> status = new HashMap<>();
        status.put("id", id);
        status.put("tier", tier);
        status.put("isStrategic", isStrategic);
        status.put("isRiskWarning", isRiskWarning);
        status.put("riskType", riskType == null ? "NONE" : riskType);
        status.put("riskReason", riskReason == null ? "" : riskReason);
        status.put("riskSolution", riskSolution == null ? "" : riskSolution);
        status.put("qualificationStatus", qualificationStatus == null ? "APPROVED" : qualificationStatus);
        status.put("isQualified", isQualified);
        status.put("qualificationExpiresAt", qualificationExpiresAt == null ? "" : qualificationExpiresAt);
        status.put("qualificationNote", qualificationNote == null ? "" : qualificationNote);

        Map<String, Object> metrics = new HashMap<>();
        metrics.put("id", id);
        metrics.put("totalScore", totalScore);
        metrics.put("qualityRate", qualityRate);
        metrics.put("onTimeRate", onTimeRate);
        metrics.put("costExposure", costExposure);
        metrics.put("onTimeBreakdown", readJsonList(onTimeJson));
        metrics.put("defectBreakdown", readJsonList(defectJson));

        Map<String, Object> response = new HashMap<>();
        response.put("id", id);
        response.put("profile", profile);
        response.put("status", status);
        response.put("metrics", metrics);
        response.put("createdAt", createdAt);
        response.put("updatedAt", updatedAt);
        return response;
    }

    private List<Map<String, Object>> readJsonList(String json) {
        if (json == null || json.trim().isEmpty()) return new ArrayList<>();
        try {
            return objectMapper.readValue(json, LIST_OF_MAP);
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private static String normalize(String value) {
        return normalize(value, "");
    }

    private static String normalize(String value, String fallback) {
        if (value == null) return fallback;
        String out = value.trim();
        return out.isEmpty() ? fallback : out;
    }

    public static class SupplierUpsertRequest {
        @NotBlank public String id;
        @NotBlank public String name;
        public String type;
        public String category;
        public String contactPerson;
        public String phone;
        public String paymentTerm;
        public String logoInitials;
        public String settlementTermCode;
        public Integer reconciliationCycleDays;
        public String taxId;
        public String invoiceType;
        public String tier;
        public Boolean isStrategic;
        public Boolean isRiskWarning;
        public String riskType;
        public String riskReason;
        public String riskSolution;
        public String qualificationStatus;
        public Boolean isQualified;
        public String qualificationExpiresAt;
        public String qualificationNote;
        @PositiveOrZero public Double totalScore;
        @PositiveOrZero public Double qualityRate;
        @PositiveOrZero public Double onTimeRate;
        @PositiveOrZero public Double costExposure;
        public List<Map<String, Object>> onTimeBreakdown;
        public List<Map<String, Object>> defectBreakdown;
    }

    public static class SupplierQualificationRequest {
        public String qualificationStatus;
        public boolean isQualified;
        public String qualificationExpiresAt;
        public String qualificationNote;
    }

    public static class SupplierTermsRequest {
        public String paymentTerm;
        public String settlementTermCode;
        public Integer reconciliationCycleDays;
        public String taxId;
        public String invoiceType;
    }
}
