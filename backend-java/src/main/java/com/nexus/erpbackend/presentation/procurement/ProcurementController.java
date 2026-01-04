package com.nexus.erpbackend.presentation.procurement;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/procurement")
public class ProcurementController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public ProcurementController(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/orders")
    public List<OrderResponse> listOrders() {
        List<OrderRow> rows = jdbc.query("""
            select
              po_id, supplier_id, supplier_name, currency, total_amount,
              status, payment_status, order_date, expected_delivery_date,
              master_snapshot::text as master_snapshot_text
            from procurement_orders
            order by order_date desc
            """, (ResultSet rs, int rowNum) -> mapOrderRow(rs));

        if (rows.isEmpty()) return List.of();
        Map<String, List<LineResponse>> linesByOrder = fetchLines(rows);
        Map<String, List<RequirementResponse>> reqsByOrder = fetchRequirements(rows);

        return rows.stream()
                .map(row -> new OrderResponse(
                        row.poId,
                        buildMasterResponse(row),
                        linesByOrder.getOrDefault(row.poId, List.of()),
                        reqsByOrder.getOrDefault(row.poId, List.of())
                ))
                .toList();
    }

    @GetMapping("/orders/{id}")
    public OrderResponse getOrder(@PathVariable("id") String id) {
        String poId = normalize(id);
        if (poId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "order id is required");

        List<OrderRow> rows = jdbc.query("""
            select
              po_id, supplier_id, supplier_name, currency, total_amount,
              status, payment_status, order_date, expected_delivery_date,
              master_snapshot::text as master_snapshot_text
            from procurement_orders
            where po_id = ?
            """, (ResultSet rs, int rowNum) -> mapOrderRow(rs), poId);

        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "order not found");
        OrderRow row = rows.get(0);
        List<LineResponse> lines = fetchLines(List.of(row)).getOrDefault(poId, List.of());
        List<RequirementResponse> reqs = fetchRequirements(List.of(row)).getOrDefault(poId, List.of());
        return new OrderResponse(poId, buildMasterResponse(row), lines, reqs);
    }

    @PostMapping("/orders")
    public Map<String, Object> upsertOrder(@Valid @RequestBody UpsertOrderRequest req) {
        if (req.master == null || normalize(req.master.id) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "master.id is required");
        }

        String poId = normalize(req.master.id);
        List<LinePayload> lines = req.lines == null ? List.of() : req.lines;
        double totalAmount = req.master.totalAmount == null ? 0.0 : req.master.totalAmount;
        if (totalAmount <= 0 && !lines.isEmpty()) {
            totalAmount = lines.stream()
                    .mapToDouble(l -> safeNum(l.orderedQty) * safeNum(l.unitPrice))
                    .sum();
        }

        String insertSql = """
            insert into procurement_orders(
              po_id, supplier_id, supplier_name, currency, total_amount,
              status, payment_status, order_date, expected_delivery_date,
              master_snapshot
            )
            values (?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    (?::jsonb))
            on conflict (po_id) do update set
              supplier_id = excluded.supplier_id,
              supplier_name = excluded.supplier_name,
              currency = excluded.currency,
              total_amount = excluded.total_amount,
              status = excluded.status,
              payment_status = excluded.payment_status,
              order_date = excluded.order_date,
              expected_delivery_date = excluded.expected_delivery_date,
              master_snapshot = excluded.master_snapshot,
              updated_at = now()
            """;

        String masterJson = safeJson(req.master, totalAmount);
        jdbc.update(
                insertSql,
                poId,
                normalize(req.master.supplierId),
                normalize(req.master.supplierName),
                normalize(req.master.currency, "CNY"),
                totalAmount,
                normalize(req.master.status, "DRAFT"),
                normalize(req.master.paymentStatus, "UNPAID"),
                Timestamp.from(parseInstant(req.master.orderDateIso)),
                Timestamp.from(parseInstant(req.master.expectedDeliveryDateIso)),
                masterJson
        );

        jdbc.update("delete from procurement_order_lines where po_id = ?", poId);
        String lineSql = """
            insert into procurement_order_lines(
              line_id, po_id, sku_id, product_name, ordered_qty, received_qty, unit_price
            )
            values (?, ?, ?, ?, ?, ?, ?)
            """;
        for (LinePayload line : lines) {
            String lineId = normalize(line.id);
            if (lineId == null) continue;
            jdbc.update(
                    lineSql,
                    lineId,
                    poId,
                    normalize(line.skuId),
                    normalize(line.productName),
                    safeNum(line.orderedQty),
                    safeNum(line.receivedQty),
                    safeNum(line.unitPrice)
            );
        }

        return Map.of("ok", true, "poId", poId);
    }

    @PostMapping("/orders/{id}/status")
    public Map<String, Object> updateStatus(@PathVariable("id") String id, @RequestBody UpdateStatusRequest req) {
        String poId = normalize(id);
        if (poId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "order id is required");

        jdbc.update("""
            update procurement_orders
            set status = ?,
                payment_status = ?,
                updated_at = now()
            where po_id = ?
            """,
                normalize(req.status, "DRAFT"),
                normalize(req.paymentStatus, "UNPAID"),
                poId
        );
        updateMasterSnapshot(poId, Map.of(
                "status", normalize(req.status, "DRAFT"),
                "paymentStatus", normalize(req.paymentStatus, "UNPAID")
        ));
        return Map.of("ok", true, "poId", poId);
    }

    @PostMapping("/orders/{id}/commitment")
    public Map<String, Object> updateCommitment(@PathVariable("id") String id, @RequestBody UpdateCommitmentRequest req) {
        String poId = normalize(id);
        if (poId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "order id is required");
        Instant eta = parseInstant(req.expectedDeliveryDateIso);

        jdbc.update("""
            update procurement_orders
            set expected_delivery_date = ?,
                updated_at = now()
            where po_id = ?
            """, Timestamp.from(eta), poId);
        updateMasterSnapshot(poId, Map.of("expectedDeliveryDate", eta.toString()));
        return Map.of("ok", true, "poId", poId);
    }

    @PostMapping("/orders/{id}/receive")
    public Map<String, Object> receiveGoods(@PathVariable("id") String id, @Valid @RequestBody ReceiveGoodsRequest req) {
        String poId = normalize(id);
        if (poId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "order id is required");
        String lineId = normalize(req.lineId);
        if (lineId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lineId is required");

        jdbc.update("""
            update procurement_order_lines
            set received_qty = received_qty + ?
            where line_id = ? and po_id = ?
            """, req.qty, lineId, poId);

        List<LineSnapshot> lines = jdbc.query("""
            select ordered_qty, received_qty
            from procurement_order_lines
            where po_id = ?
            """, (rs, rowNum) -> new LineSnapshot(rs.getDouble("ordered_qty"), rs.getDouble("received_qty")), poId);

        boolean allClosed = !lines.isEmpty() && lines.stream().allMatch(l -> l.receivedQty >= l.orderedQty);
        String nextStatus = allClosed ? "COMPLETED" : "PARTIAL_RECEIPT";
        jdbc.update("""
            update procurement_orders
            set status = ?,
                updated_at = now()
            where po_id = ?
            """, nextStatus, poId);
        updateMasterSnapshot(poId, Map.of("status", nextStatus));
        return Map.of("ok", true, "poId", poId, "status", nextStatus);
    }

    @GetMapping("/requirements")
    public List<RequirementResponse> listRequirements() {
        return jdbc.query("""
            select requirement_id, source_order_id, trace_token, sku_id, sku_name,
                   required_qty, required_date, source, linked_po_id, urgency,
                   suggested_supplier_id, suggested_supplier_name, note
            from procurement_requirements
            order by created_at desc
            """, (ResultSet rs, int rowNum) -> mapRequirement(rs));
    }

    @PostMapping("/requirements")
    public Map<String, Object> createRequirement(@Valid @RequestBody RequirementRequest req) {
        String reqId = normalize(req.id);
        if (reqId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id is required");

        String sql = """
            insert into procurement_requirements(
              requirement_id, source_order_id, trace_token, sku_id, sku_name,
              required_qty, required_date, source, linked_po_id, urgency,
              suggested_supplier_id, suggested_supplier_name, note
            )
            values (?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?)
            on conflict (requirement_id) do update set
              source_order_id = excluded.source_order_id,
              trace_token = excluded.trace_token,
              sku_id = excluded.sku_id,
              sku_name = excluded.sku_name,
              required_qty = excluded.required_qty,
              required_date = excluded.required_date,
              source = excluded.source,
              linked_po_id = excluded.linked_po_id,
              urgency = excluded.urgency,
              suggested_supplier_id = excluded.suggested_supplier_id,
              suggested_supplier_name = excluded.suggested_supplier_name,
              note = excluded.note,
              updated_at = now()
            """;

        jdbc.update(
                sql,
                reqId,
                normalize(req.sourceOrderId),
                normalize(req.traceToken),
                normalize(req.skuId),
                normalize(req.skuName),
                safeNum(req.requiredQty),
                toSqlDate(req.requiredDateIso),
                normalize(req.source),
                normalize(req.linkedPoId),
                normalize(req.urgency, "NORMAL"),
                normalize(req.suggestedSupplierId),
                normalize(req.suggestedSupplierName),
                normalize(req.note)
        );
        return Map.of("ok", true, "requirementId", reqId);
    }

    @PutMapping("/requirements/{id}")
    public Map<String, Object> updateRequirement(@PathVariable("id") String id, @Valid @RequestBody RequirementRequest req) {
        String reqId = normalize(id);
        if (reqId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id is required");

        jdbc.update("""
            update procurement_requirements
            set source_order_id = ?,
                trace_token = ?,
                sku_id = ?,
                sku_name = ?,
                required_qty = ?,
                required_date = ?,
                source = ?,
                linked_po_id = ?,
                urgency = ?,
                suggested_supplier_id = ?,
                suggested_supplier_name = ?,
                note = ?,
                updated_at = now()
            where requirement_id = ?
            """,
                normalize(req.sourceOrderId),
                normalize(req.traceToken),
                normalize(req.skuId),
                normalize(req.skuName),
                safeNum(req.requiredQty),
                toSqlDate(req.requiredDateIso),
                normalize(req.source),
                normalize(req.linkedPoId),
                normalize(req.urgency, "NORMAL"),
                normalize(req.suggestedSupplierId),
                normalize(req.suggestedSupplierName),
                normalize(req.note),
                reqId
        );
        return Map.of("ok", true, "requirementId", reqId);
    }

    @PostMapping("/requirements/{id}/link")
    public Map<String, Object> linkRequirement(@PathVariable("id") String id, @RequestBody LinkRequest req) {
        String reqId = normalize(id);
        if (reqId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id is required");
        String poId = normalize(req.poId);
        if (poId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "poId is required");

        jdbc.update("""
            update procurement_requirements
            set linked_po_id = ?,
                updated_at = now()
            where requirement_id = ?
            """, poId, reqId);
        return Map.of("ok", true, "requirementId", reqId, "poId", poId);
    }

    @PostMapping("/requirements/{id}/clear-link")
    public Map<String, Object> clearRequirementLink(@PathVariable("id") String id) {
        String reqId = normalize(id);
        if (reqId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id is required");
        jdbc.update("""
            update procurement_requirements
            set linked_po_id = null,
                updated_at = now()
            where requirement_id = ?
            """, reqId);
        return Map.of("ok", true, "requirementId", reqId);
    }

    private OrderRow mapOrderRow(ResultSet rs) throws java.sql.SQLException {
        OrderRow row = new OrderRow();
        row.poId = rs.getString("po_id");
        row.supplierId = rs.getString("supplier_id");
        row.supplierName = rs.getString("supplier_name");
        row.currency = rs.getString("currency");
        row.totalAmount = rs.getDouble("total_amount");
        row.status = rs.getString("status");
        row.paymentStatus = rs.getString("payment_status");
        row.orderDate = toInstant(rs.getTimestamp("order_date"));
        row.expectedDeliveryDate = toInstant(rs.getTimestamp("expected_delivery_date"));
        row.masterSnapshot = parseJsonMap(rs.getString("master_snapshot_text"));
        return row;
    }

    private Map<String, List<LineResponse>> fetchLines(List<OrderRow> rows) {
        List<String> ids = rows.stream()
                .map(r -> r.poId)
                .filter(Objects::nonNull)
                .toList();
        if (ids.isEmpty()) return Collections.emptyMap();

        String placeholders = ids.stream().map(x -> "?").collect(Collectors.joining(","));
        String sql = """
            select line_id, po_id, sku_id, product_name, ordered_qty, received_qty, unit_price
            from procurement_order_lines
            where po_id in (%s)
            """.formatted(placeholders);

        Map<String, List<LineResponse>> grouped = new HashMap<>();
        jdbc.query(sql, ids.toArray(), (ResultSet rs) -> {
            LineResponse line = new LineResponse();
            line.id = rs.getString("line_id");
            line.poId = rs.getString("po_id");
            line.skuId = rs.getString("sku_id");
            line.productName = rs.getString("product_name");
            line.orderedQty = rs.getDouble("ordered_qty");
            line.receivedQty = rs.getDouble("received_qty");
            line.unitPrice = rs.getDouble("unit_price");
            grouped.computeIfAbsent(line.poId, k -> new ArrayList<>()).add(line);
        });
        return grouped;
    }

    private Map<String, List<RequirementResponse>> fetchRequirements(List<OrderRow> rows) {
        List<String> ids = rows.stream()
                .map(r -> r.poId)
                .filter(Objects::nonNull)
                .toList();
        if (ids.isEmpty()) return Collections.emptyMap();

        String placeholders = ids.stream().map(x -> "?").collect(Collectors.joining(","));
        String sql = """
            select requirement_id, source_order_id, trace_token, sku_id, sku_name,
                   required_qty, required_date, source, linked_po_id, urgency,
                   suggested_supplier_id, suggested_supplier_name, note
            from procurement_requirements
            where linked_po_id in (%s)
            """.formatted(placeholders);

        Map<String, List<RequirementResponse>> grouped = new HashMap<>();
        jdbc.query(sql, ids.toArray(), (ResultSet rs) -> {
            RequirementResponse req = mapRequirement(rs);
            grouped.computeIfAbsent(req.linkedPoId, k -> new ArrayList<>()).add(req);
        });
        return grouped;
    }

    private RequirementResponse mapRequirement(ResultSet rs) throws java.sql.SQLException {
        RequirementResponse req = new RequirementResponse();
        req.id = rs.getString("requirement_id");
        req.sourceOrderId = rs.getString("source_order_id");
        req.traceToken = rs.getString("trace_token");
        req.skuId = rs.getString("sku_id");
        req.skuName = rs.getString("sku_name");
        req.requiredQty = rs.getDouble("required_qty");
        req.requiredDateIso = toIsoDate(rs.getDate("required_date"));
        req.source = rs.getString("source");
        req.linkedPoId = rs.getString("linked_po_id");
        req.urgency = rs.getString("urgency");
        req.suggestedSupplierId = rs.getString("suggested_supplier_id");
        req.suggestedSupplierName = rs.getString("suggested_supplier_name");
        req.note = rs.getString("note");
        return req;
    }

    private MasterPayload buildMasterResponse(OrderRow row) {
        MasterPayload master = new MasterPayload();
        master.id = row.poId;
        master.supplierId = row.supplierId;
        master.supplierName = row.supplierName;
        master.currency = row.currency;
        master.totalAmount = row.totalAmount;
        master.status = row.status;
        master.paymentStatus = row.paymentStatus;
        master.orderDateIso = row.orderDate == null ? null : row.orderDate.toString();
        master.expectedDeliveryDateIso = row.expectedDeliveryDate == null ? null : row.expectedDeliveryDate.toString();

        Map<String, Object> snap = row.masterSnapshot == null ? new HashMap<>() : row.masterSnapshot;
        fillFromSnapshot(master, snap);
        return master;
    }

    private void fillFromSnapshot(MasterPayload master, Map<String, Object> snap) {
        if (snap == null) return;
        if (master.taxRate == null) master.taxRate = asDouble(snap.get("taxRate"));
        if (master.invoiceType == null) master.invoiceType = asString(snap.get("invoiceType"));
        if (master.incoterms == null) master.incoterms = asString(snap.get("incoterms"));
        if (master.paymentTermCode == null) master.paymentTermCode = asString(snap.get("paymentTermCode"));
        if (master.priceBasis == null) master.priceBasis = asString(snap.get("priceBasis"));
        if (master.receivingAddress == null) master.receivingAddress = asString(snap.get("receivingAddress"));
        if (master.receivingContactName == null) master.receivingContactName = asString(snap.get("receivingContactName"));
        if (master.receivingContactPhone == null) master.receivingContactPhone = asString(snap.get("receivingContactPhone"));
        if (master.buyerId == null) master.buyerId = asString(snap.get("buyerId"));
        if (master.buyerName == null) master.buyerName = asString(snap.get("buyerName"));
        if (master.remarks == null) master.remarks = asString(snap.get("remarks"));
    }

    private String safeJson(MasterPayload master, double totalAmount) {
        try {
            MasterPayload snapshot = new MasterPayload();
            snapshot.id = master.id;
            snapshot.supplierId = master.supplierId;
            snapshot.supplierName = master.supplierName;
            snapshot.currency = master.currency;
            snapshot.totalAmount = totalAmount;
            snapshot.status = master.status;
            snapshot.paymentStatus = master.paymentStatus;
            snapshot.orderDateIso = master.orderDateIso;
            snapshot.expectedDeliveryDateIso = master.expectedDeliveryDateIso;
            snapshot.taxRate = master.taxRate;
            snapshot.invoiceType = master.invoiceType;
            snapshot.incoterms = master.incoterms;
            snapshot.paymentTermCode = master.paymentTermCode;
            snapshot.priceBasis = master.priceBasis;
            snapshot.receivingAddress = master.receivingAddress;
            snapshot.receivingContactName = master.receivingContactName;
            snapshot.receivingContactPhone = master.receivingContactPhone;
            snapshot.buyerId = master.buyerId;
            snapshot.buyerName = master.buyerName;
            snapshot.remarks = master.remarks;
            return objectMapper.writeValueAsString(snapshot);
        } catch (Exception e) {
            return "{}";
        }
    }

    private void updateMasterSnapshot(String poId, Map<String, Object> updates) {
        String raw = jdbc.queryForObject("""
            select master_snapshot::text as master_snapshot_text
            from procurement_orders
            where po_id = ?
            """, String.class, poId);
        Map<String, Object> snap = parseJsonMap(raw);
        snap.putAll(updates);
        try {
            String json = objectMapper.writeValueAsString(snap);
            jdbc.update("""
                update procurement_orders
                set master_snapshot = (?::jsonb),
                    updated_at = now()
                where po_id = ?
                """, json, poId);
        } catch (Exception e) {
            // Ignore snapshot update failures.
        }
    }

    private Map<String, Object> parseJsonMap(String text) {
        try {
            if (text == null || text.trim().isEmpty()) return new HashMap<>();
            return objectMapper.readValue(text, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            return new HashMap<>();
        }
    }

    private Instant parseInstant(String iso) {
        try {
            if (iso == null || iso.trim().isEmpty()) return Instant.now();
            return Instant.parse(iso.trim());
        } catch (Exception e) {
            return Instant.now();
        }
    }

    private Instant toInstant(Timestamp ts) {
        return ts == null ? Instant.now() : ts.toInstant();
    }

    private Date toSqlDate(String iso) {
        LocalDate date = parseLocalDate(iso);
        return date == null ? null : Date.valueOf(date);
    }

    private LocalDate parseLocalDate(String iso) {
        try {
            if (iso == null || iso.trim().isEmpty()) return null;
            return LocalDate.parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private String toIsoDate(Date date) {
        return date == null ? null : date.toLocalDate().toString();
    }

    private String normalize(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String normalize(String value, String fallback) {
        String v = normalize(value);
        return v == null ? fallback : v;
    }

    private double safeNum(Number value) {
        if (value == null) return 0.0;
        return Double.isFinite(value.doubleValue()) ? value.doubleValue() : 0.0;
    }

    private Double asDouble(Object value) {
        if (value == null) return null;
        if (value instanceof Number number) return number.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(value));
        } catch (Exception e) {
            return null;
        }
    }

    private String asString(Object value) {
        if (value == null) return null;
        String out = String.valueOf(value).trim();
        return out.isEmpty() ? null : out;
    }

    private static class OrderRow {
        String poId;
        String supplierId;
        String supplierName;
        String currency;
        double totalAmount;
        String status;
        String paymentStatus;
        Instant orderDate;
        Instant expectedDeliveryDate;
        Map<String, Object> masterSnapshot;
    }

    private record LineSnapshot(double orderedQty, double receivedQty) {}

    public static class UpsertOrderRequest {
        public MasterPayload master;
        public List<LinePayload> lines;
    }

    public static class MasterPayload {
        public String id;
        public String supplierId;
        public String supplierName;
        public Double totalAmount;
        public String currency;
        public String status;
        public String paymentStatus;
        public String orderDateIso;
        public String expectedDeliveryDateIso;
        public Double taxRate;
        public String invoiceType;
        public String incoterms;
        public String paymentTermCode;
        public String priceBasis;
        public String receivingAddress;
        public String receivingContactName;
        public String receivingContactPhone;
        public String buyerId;
        public String buyerName;
        public String remarks;
    }

    public static class LinePayload {
        public String id;
        public String skuId;
        public String productName;
        public Double orderedQty;
        public Double receivedQty;
        public Double unitPrice;
    }

    public static class OrderResponse {
        public String id;
        public MasterPayload master;
        public List<LineResponse> lines;
        public List<RequirementResponse> requirements;

        public OrderResponse(String id, MasterPayload master, List<LineResponse> lines, List<RequirementResponse> requirements) {
            this.id = id;
            this.master = master;
            this.lines = lines;
            this.requirements = requirements;
        }
    }

    public static class LineResponse {
        public String id;
        public String poId;
        public String skuId;
        public String productName;
        public double orderedQty;
        public double receivedQty;
        public double unitPrice;
    }

    public static class UpdateStatusRequest {
        public String status;
        public String paymentStatus;
    }

    public static class UpdateCommitmentRequest {
        public String expectedDeliveryDateIso;
    }

    public static class ReceiveGoodsRequest {
        @NotBlank
        public String lineId;
        @Positive
        public double qty;
    }

    public static class RequirementRequest {
        @NotBlank
        public String id;
        public String sourceOrderId;
        public String traceToken;
        @NotBlank
        public String skuId;
        public String skuName;
        @Positive
        public double requiredQty;
        public String requiredDateIso;
        public String source;
        public String linkedPoId;
        public String urgency;
        public String suggestedSupplierId;
        public String suggestedSupplierName;
        public String note;
    }

    public static class RequirementResponse {
        public String id;
        public String sourceOrderId;
        public String traceToken;
        public String skuId;
        public String skuName;
        public double requiredQty;
        public String requiredDateIso;
        public String source;
        public String linkedPoId;
        public String urgency;
        public String suggestedSupplierId;
        public String suggestedSupplierName;
        public String note;
    }

    public static class LinkRequest {
        @NotBlank
        public String poId;
    }
}
