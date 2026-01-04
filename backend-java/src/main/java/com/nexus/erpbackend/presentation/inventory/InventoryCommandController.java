package com.nexus.erpbackend.presentation.inventory;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.domain.common.DomainEvent;
import com.nexus.erpbackend.domain.inventory.InventoryStateEvent;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/inventory")
public class InventoryCommandController {
    private final JdbcTemplate jdbc;
    private final DomainEventPublisher publisher;

    public InventoryCommandController(JdbcTemplate jdbc, DomainEventPublisher publisher) {
        this.jdbc = jdbc;
        this.publisher = publisher;
    }

    @GetMapping("/locations")
    public List<Map<String, Object>> listLocations() {
        return jdbc.query(
                "select location_id, name, zone, is_frozen, updated_at from warehouse_locations order by updated_at desc",
                (rs, rowNum) -> Map.of(
                        "id", rs.getString("location_id"),
                        "name", rs.getString("name"),
                        "zone", rs.getString("zone"),
                        "isFrozen", rs.getBoolean("is_frozen"),
                        "updatedAt", rs.getTimestamp("updated_at").toInstant().toString()
                )
        );
    }

    @PostMapping("/locations")
    public Map<String, Object> upsertLocation(@Valid @RequestBody LocationRequest req) {
        String id = req.id.trim();
        String name = req.name.trim();
        String zone = req.zone.trim().toUpperCase();
        boolean frozen = req.isFrozen;
        if (name.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "name is required");
        int updated = jdbc.update(
                "update warehouse_locations set name=?, zone=?, is_frozen=?, updated_at=now() where location_id=?",
                name, zone, frozen, id
        );
        if (updated == 0) {
            jdbc.update(
                    "insert into warehouse_locations(location_id, name, zone, is_frozen, updated_at) values(?,?,?,?,now())",
                    id, name, zone, frozen
            );
        }
        return Map.of("ok", true, "id", id);
    }

    @PostMapping("/locations/freeze")
    public Map<String, Object> freezeLocation(@Valid @RequestBody FreezeLocationRequest req) {
        int updated = jdbc.update(
                "update warehouse_locations set is_frozen=?, updated_at=now() where location_id=?",
                req.isFrozen, req.locationId.trim()
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "location not found");
        return Map.of("ok", true, "id", req.locationId.trim());
    }

    @GetMapping("/lots")
    public List<Map<String, Object>> listLots(
            @RequestParam(name = "skuId", required = false) String skuId,
            @RequestParam(name = "locationId", required = false) String locationId,
            @RequestParam(name = "limit", required = false, defaultValue = "200") int limit
    ) {
        StringBuilder sql = new StringBuilder("select lot_id, sku_id, location_id, qty_on_hand, unit_cost_snapshot, received_at, reference_id, expiry_iso, status from inventory_lots");
        List<Object> args = new java.util.ArrayList<>();
        if (skuId != null && !skuId.trim().isEmpty()) {
            sql.append(" where sku_id = ?");
            args.add(skuId.trim());
        }
        if (locationId != null && !locationId.trim().isEmpty()) {
            sql.append(args.isEmpty() ? " where " : " and ").append("location_id = ?");
            args.add(locationId.trim());
        }
        sql.append(" order by received_at desc limit ").append(Math.max(1, limit));
        return jdbc.query(sql.toString(), args.toArray(), (rs, rowNum) -> Map.of(
                "id", rs.getString("lot_id"),
                "skuId", rs.getString("sku_id"),
                "locationId", rs.getString("location_id"),
                "qtyOnHand", rs.getDouble("qty_on_hand"),
                "unitCostSnapshot", rs.getDouble("unit_cost_snapshot"),
                "receivedAt", rs.getTimestamp("received_at").toInstant().toString(),
                "referenceId", rs.getString("reference_id"),
                "expiryIso", rs.getString("expiry_iso"),
                "status", rs.getString("status")
        ));
    }

    @GetMapping("/summary")
    public List<Map<String, Object>> listSummary() {
        return jdbc.query(
                "select sku_id, name, category, sub_category, uom, min_stock_level, total_on_hand, total_value, moving_average_cost, standard_cost, updated_at from inventory_skus order by sku_id",
                (rs, rowNum) -> {
                    Map<String, Object> row = new HashMap<>();
                    row.put("skuId", rs.getString("sku_id"));
                    row.put("name", rs.getString("name"));
                    row.put("category", rs.getString("category"));
                    row.put("subCategory", rs.getString("sub_category"));
                    row.put("uom", rs.getString("uom"));
                    row.put("minStockLevel", rs.getDouble("min_stock_level"));
                    row.put("totalOnHand", rs.getDouble("total_on_hand"));
                    row.put("totalValue", rs.getDouble("total_value"));
                    row.put("movingAverageCost", rs.getDouble("moving_average_cost"));
                    row.put("standardCost", rs.getDouble("standard_cost"));
                    row.put("updatedAt", rs.getTimestamp("updated_at").toInstant().toString());
                    return row;
                }
        );
    }

    @GetMapping("/sku")
    public Map<String, Object> getSku(@RequestParam(name = "skuId") @NotBlank String skuId) {
        List<Map<String, Object>> rows = jdbc.query(
                "select sku_id, name, category, sub_category, uom, min_stock_level, total_on_hand, total_value, moving_average_cost, standard_cost, updated_at from inventory_skus where sku_id=?",
                new Object[]{skuId.trim()},
                (rs, rowNum) -> {
                    Map<String, Object> row = new HashMap<>();
                    row.put("skuId", rs.getString("sku_id"));
                    row.put("name", rs.getString("name"));
                    row.put("category", rs.getString("category"));
                    row.put("subCategory", rs.getString("sub_category"));
                    row.put("uom", rs.getString("uom"));
                    row.put("minStockLevel", rs.getDouble("min_stock_level"));
                    row.put("totalOnHand", rs.getDouble("total_on_hand"));
                    row.put("totalValue", rs.getDouble("total_value"));
                    row.put("movingAverageCost", rs.getDouble("moving_average_cost"));
                    row.put("standardCost", rs.getDouble("standard_cost"));
                    row.put("updatedAt", rs.getTimestamp("updated_at").toInstant().toString());
                    return row;
                }
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "sku not found");
        return rows.get(0);
    }

    @GetMapping("/movements")
    public List<Map<String, Object>> listMovements(
            @RequestParam(name = "skuId", required = false) String skuId,
            @RequestParam(name = "referenceId", required = false) String referenceId,
            @RequestParam(name = "traceToken", required = false) String traceToken,
            @RequestParam(name = "eventType", required = false) String eventType,
            @RequestParam(name = "limit", required = false, defaultValue = "200") int limit
    ) {
        StringBuilder sql = new StringBuilder("""
            select movement_id, sku_id, lot_id, location_id, qty_change, unit_cost, reference_id, reason, trace_token, event_type, occurred_on
            from inventory_movements
            """);
        List<Object> args = new java.util.ArrayList<>();
        boolean hasWhere = false;
        if (skuId != null && !skuId.trim().isEmpty()) {
            sql.append(" where sku_id = ?");
            args.add(skuId.trim());
            hasWhere = true;
        }
        if (referenceId != null && !referenceId.trim().isEmpty()) {
            sql.append(hasWhere ? " and " : " where ").append("reference_id = ?");
            args.add(referenceId.trim());
            hasWhere = true;
        }
        if (traceToken != null && !traceToken.trim().isEmpty()) {
            sql.append(hasWhere ? " and " : " where ").append("trace_token = ?");
            args.add(traceToken.trim());
            hasWhere = true;
        }
        if (eventType != null && !eventType.trim().isEmpty()) {
            sql.append(hasWhere ? " and " : " where ").append("event_type = ?");
            args.add(eventType.trim());
        }
        sql.append(" order by occurred_on desc limit ").append(Math.max(1, limit));
        return jdbc.query(sql.toString(), args.toArray(), (rs, rowNum) -> {
            Map<String, Object> row = new HashMap<>();
            row.put("id", rs.getString("movement_id"));
            row.put("skuId", rs.getString("sku_id"));
            row.put("lotId", rs.getString("lot_id"));
            row.put("locationId", rs.getString("location_id"));
            row.put("qtyChange", rs.getDouble("qty_change"));
            row.put("unitCost", rs.getDouble("unit_cost"));
            row.put("referenceId", rs.getString("reference_id"));
            row.put("reason", rs.getString("reason"));
            row.put("traceToken", rs.getString("trace_token"));
            row.put("eventType", rs.getString("event_type"));
            row.put("occurredOn", rs.getTimestamp("occurred_on").toInstant().toString());
            return row;
        });
    }

    @PostMapping("/sku")
    public Map<String, Object> upsertSku(@Valid @RequestBody InventorySkuUpsertRequest req) {
        String skuId = normalize(req.getSkuId());
        if (skuId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "skuId is required");

        String name = normalize(req.getName(), skuId);
        String category = normalize(req.getCategory(), "MATERIAL");
        String subCategory = normalize(req.getSubCategory());
        String uom = normalize(req.getUom(), "PCS");
        double minStockLevel = req.getMinStockLevel() == null ? 0.0 : Math.max(0.0, req.getMinStockLevel());
        double standardCost = req.getStandardCost() == null ? 0.0 : Math.max(0.0, req.getStandardCost());
        Double movingAverageCost = req.getMovingAverageCost();

        Integer count = jdbc.queryForObject("select count(1) from inventory_skus where sku_id=?", Integer.class, skuId);
        if (count != null && count > 0) {
            String sql = "update inventory_skus set name=?, category=?, sub_category=?, uom=?, min_stock_level=?, standard_cost=?, moving_average_cost=coalesce(?, moving_average_cost), updated_at=now() where sku_id=?";
            jdbc.update(sql, name, category, subCategory, uom, minStockLevel, standardCost, movingAverageCost, skuId);
        } else {
            String sql = "insert into inventory_skus(sku_id, name, category, sub_category, uom, min_stock_level, standard_cost, moving_average_cost, total_on_hand, total_value, updated_at) values(?,?,?,?,?,?,?,?,0,0,now())";
            jdbc.update(sql, skuId, name, category, subCategory, uom, minStockLevel, standardCost, movingAverageCost == null ? 0.0 : movingAverageCost);
        }
        return Map.of("ok", true, "skuId", skuId);
    }

    @PostMapping("/receive")
    public Map<String, Object> receiveLot(@Valid @RequestBody ReceiveRequest req) {
        String skuId = req.skuId.trim();
        String lotId = req.lotId.trim();
        String locationId = req.locationId.trim();
        String ref = req.referenceId.trim();
        double qty = req.qty;
        double unitCost = req.unitCost;
        if (qty <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qty must be positive");
        if (unitCost < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unitCost must be non-negative");

        ensureSkuExists(skuId);
        ensureLocationExists(locationId);

        int updated = jdbc.update(
                "update inventory_lots set qty_on_hand = qty_on_hand + ?, unit_cost_snapshot=?, received_at=now(), reference_id=?, expiry_iso=?, status='AVAILABLE' where lot_id=?",
                qty, unitCost, ref, req.expiryIso == null ? null : req.expiryIso.trim(), lotId
        );
        if (updated == 0) {
            jdbc.update(
                    "insert into inventory_lots(lot_id, sku_id, location_id, qty_on_hand, unit_cost_snapshot, received_at, reference_id, expiry_iso, status) values(?,?,?,?,?,now(),?,?, 'AVAILABLE')",
                    lotId, skuId, locationId, qty, unitCost, ref, req.expiryIso == null ? null : req.expiryIso.trim()
            );
        }
        adjustSkuTotals(skuId, qty, unitCost);
        insertMovement("INV-RECEIVE-" + System.currentTimeMillis(), skuId, lotId, locationId, qty, unitCost, ref, "Inbound receipt", req.traceToken, "PhysicalStockAdjusted@v1");

        Map<String, Object> payload = new java.util.HashMap<>();
        payload.put("skuId", skuId);
        payload.put("qtyChange", qty);
        payload.put("referenceId", ref);
        payload.put("reason", "Inbound from " + ref);
        payload.put("currentValue", qty * unitCost);
        payload.put("currency", req.currency == null ? "CNY" : req.currency.trim());
        payload.put("locationId", locationId);
        payload.put("lotId", lotId);
        if (req.expiryIso != null && !req.expiryIso.trim().isEmpty()) {
            payload.put("expiryIso", req.expiryIso.trim());
        }
        publishInventoryEvent("PhysicalStockAdjusted@v1", skuId, req.traceToken, payload);
        return Map.of("ok", true, "lotId", lotId, "locationId", locationId);
    }

    @PostMapping("/ship")
    public Map<String, Object> shipLot(@Valid @RequestBody ShipRequest req) {
        String skuId = req.skuId.trim();
        String lotId = req.lotId.trim();
        String orderId = req.orderId.trim();
        double qty = req.qty;
        if (qty <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qty must be positive");

        ensureSalesOrderExists(orderId);
        Map<String, Object> lot = loadLotForUpdate(lotId);
        if (!skuId.equals(String.valueOf(lot.get("skuId")))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lot sku mismatch");
        }
        double onHand = (double) lot.get("qtyOnHand");
        if (onHand + 1e-6 < qty) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "insufficient lot qty");

        jdbc.update("update inventory_lots set qty_on_hand = qty_on_hand - ? where lot_id=?", qty, lotId);
        double unitCost = (double) lot.get("unitCostSnapshot");
        adjustSkuTotals(skuId, -qty, unitCost);
        insertMovement("INV-SHIP-" + System.currentTimeMillis(), skuId, lotId, String.valueOf(lot.get("locationId")), -qty, unitCost, orderId, "Outbound for " + orderId, req.traceToken, "PhysicalStockAdjusted@v1");
        insertShipment(orderId, skuId, lotId, qty, unitCost, String.valueOf(lot.get("locationId")), req.traceToken);

        publishInventoryEvent("PhysicalStockAdjusted@v1", skuId, req.traceToken, Map.of(
                "skuId", skuId,
                "qtyChange", -qty,
                "referenceId", orderId,
                "reason", "Outbound for " + orderId,
                "currentValue", -qty * unitCost,
                "currency", req.currency == null ? "CNY" : req.currency.trim(),
                "locationId", String.valueOf(lot.get("locationId")),
                "lotId", lotId
        ));
        return Map.of("ok", true, "lotId", lotId);
    }

    @PostMapping("/issue")
    public Map<String, Object> issueLot(@Valid @RequestBody IssueRequest req) {
        String skuId = req.skuId.trim();
        String lotId = req.lotId.trim();
        String moId = req.moId.trim();
        double qty = req.qty;
        if (qty <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qty must be positive");

        ensureProductionMoExists(moId, skuId, req.traceToken);
        Map<String, Object> lot = loadLotForUpdate(lotId);
        if (!skuId.equals(String.valueOf(lot.get("skuId")))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lot sku mismatch");
        }
        double onHand = (double) lot.get("qtyOnHand");
        if (onHand + 1e-6 < qty) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "insufficient lot qty");

        jdbc.update("update inventory_lots set qty_on_hand = qty_on_hand - ? where lot_id=?", qty, lotId);
        double unitCost = (double) lot.get("unitCostSnapshot");
        adjustSkuTotals(skuId, -qty, unitCost);
        insertMovement("INV-ISSUE-" + System.currentTimeMillis(), skuId, lotId, String.valueOf(lot.get("locationId")), -qty, unitCost, moId, "Issue to " + moId, req.traceToken, "PhysicalStockAdjusted@v1");
        insertProductionIssue(moId, skuId, lotId, qty, unitCost, String.valueOf(lot.get("locationId")));

        publishInventoryEvent("PhysicalStockAdjusted@v1", skuId, req.traceToken, Map.of(
                "skuId", skuId,
                "qtyChange", -qty,
                "referenceId", moId,
                "reason", "Issue to " + moId,
                "currentValue", -qty * unitCost,
                "currency", req.currency == null ? "CNY" : req.currency.trim(),
                "locationId", String.valueOf(lot.get("locationId")),
                "lotId", lotId
        ));
        return Map.of("ok", true, "lotId", lotId);
    }

    @PostMapping("/adjust")
    public Map<String, Object> adjustStock(@Valid @RequestBody AdjustRequest req) {
        String skuId = req.skuId.trim();
        double qtyDelta = req.qtyDelta;
        if (Math.abs(qtyDelta) < 1e-9) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qtyDelta must be non-zero");
        if (req.remark == null || req.remark.trim().isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "remark is required");

        ensureSkuExists(skuId);
        double unitCost = loadSkuUnitCost(skuId);
        adjustSkuTotals(skuId, qtyDelta, unitCost);
        insertMovement("INV-ADJ-" + System.currentTimeMillis(), skuId, null, null, qtyDelta, unitCost, null, req.remark.trim(), req.traceToken, "PhysicalStockAdjusted@v1");

        publishInventoryEvent("PhysicalStockAdjusted@v1", skuId, req.traceToken, Map.of(
                "skuId", skuId,
                "qtyChange", qtyDelta,
                "referenceId", "",
                "reason", req.remark.trim(),
                "currentValue", qtyDelta * unitCost,
                "currency", req.currency == null ? "CNY" : req.currency.trim()
        ));
        return Map.of("ok", true, "skuId", skuId);
    }

    private void ensureSkuExists(String skuId) {
        Integer count = jdbc.queryForObject("select count(1) from inventory_skus where sku_id=?", Integer.class, skuId);
        if (count != null && count > 0) return;
        jdbc.update(
                "insert into inventory_skus(sku_id, name, category, sub_category, uom, min_stock_level, standard_cost, moving_average_cost, total_on_hand, total_value, updated_at) values(?,?,?,?,?,0,0,0,0,0,now())",
                skuId, skuId, "MATERIAL", null, "PCS"
        );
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

    private void ensureLocationExists(String locationId) {
        Integer count = jdbc.queryForObject("select count(1) from warehouse_locations where location_id=?", Integer.class, locationId);
        if (count != null && count > 0) return;
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "location not found");
    }

    private void ensureSalesOrderExists(String orderId) {
        Integer count = jdbc.queryForObject("select count(1) from sales_orders where order_id=?", Integer.class, orderId);
        if (count != null && count > 0) return;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "sales order not found");
    }

    private void ensureProductionMoExists(String moId, String skuId, String traceToken) {
        Integer count = jdbc.queryForObject("select count(1) from production_mos where mo_id=?", Integer.class, moId);
        if (count != null && count > 0) return;
        jdbc.update(
                "insert into production_mos(mo_id, sku_id, status, planned_qty, trace_token, created_at) values(?,?,?,?,?,now())",
                moId, skuId, "OPEN", 0.0, traceToken
        );
    }

    private Map<String, Object> loadLotForUpdate(String lotId) {
        List<Map<String, Object>> rows = jdbc.query(
                "select lot_id, sku_id, location_id, qty_on_hand, unit_cost_snapshot from inventory_lots where lot_id=?",
                new Object[]{lotId},
                (rs, rowNum) -> Map.of(
                        "lotId", rs.getString("lot_id"),
                        "skuId", rs.getString("sku_id"),
                        "locationId", rs.getString("location_id"),
                        "qtyOnHand", rs.getDouble("qty_on_hand"),
                        "unitCostSnapshot", rs.getDouble("unit_cost_snapshot")
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "lot not found");
        return rows.get(0);
    }

    private double loadSkuUnitCost(String skuId) {
        return jdbc.queryForObject(
                "select coalesce(nullif(moving_average_cost, 0), nullif(standard_cost, 0), 0) from inventory_skus where sku_id=?",
                Double.class,
                skuId
        );
    }

    private void adjustSkuTotals(String skuId, double qtyDelta, double unitCost) {
        jdbc.update(
                "update inventory_skus set total_on_hand = total_on_hand + ?, total_value = total_value + ?, moving_average_cost = case when (total_on_hand + ?) = 0 then 0 else (total_value + ?) / (total_on_hand + ?) end, updated_at=now() where sku_id=?",
                qtyDelta,
                qtyDelta * unitCost,
                qtyDelta,
                qtyDelta * unitCost,
                qtyDelta,
                skuId
        );
    }

    private void insertMovement(String id, String skuId, String lotId, String locationId, double qty, double unitCost, String referenceId, String reason, String traceToken, String eventType) {
        jdbc.update(
                "insert into inventory_movements(movement_id, sku_id, lot_id, location_id, qty_change, unit_cost, reference_id, reason, trace_token, event_type, occurred_on) values(?,?,?,?,?,?,?,?,?,?,now())",
                id,
                skuId,
                lotId,
                locationId,
                qty,
                unitCost,
                referenceId,
                reason,
                traceToken,
                eventType
        );
    }

    private void insertShipment(String orderId, String skuId, String lotId, double qty, double unitCost, String locationId, String traceToken) {
        String shipmentId = "SHIP-" + orderId + "-" + System.currentTimeMillis();
        jdbc.update(
                "insert into shipments(shipment_id, order_id, status, trace_token, shipped_at, created_at) values(?,?,?,?,now(),now())",
                shipmentId, orderId, "SHIPPED", traceToken
        );
        String lineId = shipmentId + "-" + skuId;
        jdbc.update(
                "insert into shipment_lines(line_id, shipment_id, lot_id, sku_id, qty, unit_cost_snapshot, location_id) values(?,?,?,?,?,?,?)",
                lineId, shipmentId, lotId, skuId, qty, unitCost, locationId
        );
    }

    private void insertProductionIssue(String moId, String skuId, String lotId, double qty, double unitCost, String locationId) {
        String lineId = "ISSUE-" + moId + "-" + System.currentTimeMillis();
        jdbc.update(
                "insert into production_issue_lines(line_id, mo_id, lot_id, sku_id, qty, unit_cost_snapshot, location_id, issued_at) values(?,?,?,?,?,?,?,now())",
                lineId, moId, lotId, skuId, qty, unitCost, locationId
        );
    }

    private void publishInventoryEvent(String eventType, String skuId, String traceToken, Map<String, Object> payload) {
        String token = (traceToken == null || traceToken.trim().isEmpty()) ? "TRC-INV-" + skuId : traceToken.trim();
        DomainEvent event = new InventoryStateEvent(
                eventType,
                Instant.now(),
                "INVENTORY",
                token,
                skuId,
                payload
        );
        publisher.publishAll(List.of(event));
    }

    public static class LocationRequest {
        @NotBlank public String id;
        @NotBlank public String name;
        @NotBlank public String zone;
        public boolean isFrozen;
    }

    public static class FreezeLocationRequest {
        @NotBlank public String locationId;
        public boolean isFrozen;
    }

    public static class ReceiveRequest {
        @NotBlank public String skuId;
        @NotBlank public String lotId;
        @NotBlank public String locationId;
        @NotBlank public String referenceId;
        @Positive public double qty;
        @PositiveOrZero public double unitCost;
        public String currency;
        public String expiryIso;
        public String traceToken;
    }

    public static class ShipRequest {
        @NotBlank public String orderId;
        @NotBlank public String skuId;
        @NotBlank public String lotId;
        @Positive public double qty;
        public String currency;
        public String traceToken;
    }

    public static class IssueRequest {
        @NotBlank public String moId;
        @NotBlank public String skuId;
        @NotBlank public String lotId;
        @Positive public double qty;
        public String currency;
        public String traceToken;
    }

    public static class AdjustRequest {
        @NotBlank public String skuId;
        public double qtyDelta;
        @NotBlank public String remark;
        public String currency;
        public String traceToken;
    }
}
