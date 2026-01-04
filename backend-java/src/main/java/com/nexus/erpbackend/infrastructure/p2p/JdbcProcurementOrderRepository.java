package com.nexus.erpbackend.infrastructure.p2p;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.domain.p2p.OrderStatus;
import com.nexus.erpbackend.domain.p2p.PaymentStatus;
import com.nexus.erpbackend.domain.p2p.ProcurementBusinessContext;
import com.nexus.erpbackend.domain.p2p.ProcurementExtension;
import com.nexus.erpbackend.domain.p2p.ProcurementLine;
import com.nexus.erpbackend.domain.p2p.ProcurementMaster;
import com.nexus.erpbackend.domain.p2p.ProcurementOrder;
import com.nexus.erpbackend.domain.p2p.ProcurementOrderRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * JDBC repository skeleton for ProcurementOrder.
 * TODO: Replace with real persistence once tables are finalized.
 */
@Repository
public class JdbcProcurementOrderRepository implements ProcurementOrderRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public JdbcProcurementOrderRepository(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    public Optional<ProcurementOrder> findById(String id) {
        String key = normalize(id);
        if (key == null) return Optional.empty();

        String sql = """
            select
              po_id, supplier_id, supplier_name, currency, total_amount,
              status, payment_status, order_date, expected_delivery_date,
              business_context::text as business_context_text,
              extension_notes::text as extension_notes_text
            from procurement_orders
            where po_id = ?
            """;

        List<ProcurementOrder> orders = jdbc.query(sql, (ResultSet rs, int rowNum) -> {
            String poId = rs.getString("po_id");
            String supplierId = rs.getString("supplier_id");
            String supplierName = rs.getString("supplier_name");
            String currency = rs.getString("currency");
            double totalAmount = rs.getDouble("total_amount");
            Instant orderDate = toInstant(rs.getTimestamp("order_date"));
            Instant expectedDate = toInstant(rs.getTimestamp("expected_delivery_date"));

            ProcurementMaster master = new ProcurementMaster(
                    poId,
                    supplierId == null ? "" : supplierId,
                    supplierName == null ? "" : supplierName,
                    currency == null ? "CNY" : currency,
                    totalAmount,
                    orderDate,
                    expectedDate == null ? orderDate : expectedDate
            );
            master.setStatus(parseOrderStatus(rs.getString("status")));
            master.setPaymentStatus(parsePaymentStatus(rs.getString("payment_status")));

            Map<String, Object> businessAttrs = parseJsonMap(rs.getString("business_context_text"));
            Map<String, Object> extensionNotes = parseJsonMap(rs.getString("extension_notes_text"));

            ProcurementBusinessContext business = new ProcurementBusinessContext(businessAttrs);
            ProcurementExtension extension = new ProcurementExtension(extensionNotes);
            List<ProcurementLine> lines = fetchLines(poId);
            return new ProcurementOrder(master, business, extension, lines);
        }, key);

        if (orders.isEmpty()) return Optional.empty();
        return Optional.of(orders.get(0));
    }

    @Override
    public void save(ProcurementOrder order) {
        if (order == null) return;
        ProcurementMaster master = order.getMaster();
        String poId = normalize(master.getId());
        if (poId == null) return;

        String insertSql = """
            insert into procurement_orders(
              po_id, supplier_id, supplier_name, currency, total_amount,
              status, payment_status, order_date, expected_delivery_date,
              master_snapshot, business_context, extension_notes
            )
            values (?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    (?::jsonb), (?::jsonb), (?::jsonb))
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
              business_context = excluded.business_context,
              extension_notes = excluded.extension_notes,
              updated_at = now()
            """;

        String masterSnapshot = safeJsonMap(buildMasterSnapshot(master));
        String businessJson = safeJsonMap(order.getBusiness() == null ? null : order.getBusiness().getAttributes());
        String extensionJson = safeJsonMap(order.getExtension() == null ? null : order.getExtension().getNotes());

        jdbc.update(
                insertSql,
                poId,
                normalize(master.getSupplierId()),
                normalize(master.getSupplierName()),
                normalize(master.getCurrency(), "CNY"),
                master.getTotalAmount(),
                master.getStatus().name(),
                master.getPaymentStatus().name(),
                Timestamp.from(master.getOrderDate()),
                Timestamp.from(master.getExpectedDeliveryDate()),
                masterSnapshot,
                businessJson,
                extensionJson
        );

        jdbc.update("delete from procurement_order_lines where po_id = ?", poId);
        String lineSql = """
            insert into procurement_order_lines(
              line_id, po_id, sku_id, product_name, ordered_qty, received_qty, unit_price
            )
            values (?, ?, ?, ?, ?, ?, ?)
            """;
        for (ProcurementLine line : order.getLines()) {
            jdbc.update(
                    lineSql,
                    normalize(line.getId()),
                    poId,
                    normalize(line.getSkuId()),
                    normalize(line.getProductName()),
                    line.getOrderedQty(),
                    line.getReceivedQty(),
                    line.getUnitPrice()
            );
        }
    }

    private List<ProcurementLine> fetchLines(String poId) {
        String lineSql = """
            select line_id, sku_id, product_name, ordered_qty, received_qty, unit_price
            from procurement_order_lines
            where po_id = ?
            order by line_id asc
            """;
        return jdbc.query(lineSql, (ResultSet rs, int rowNum) -> {
            String lineId = rs.getString("line_id");
            String skuId = rs.getString("sku_id");
            String productName = rs.getString("product_name");
            double orderedQty = rs.getDouble("ordered_qty");
            double receivedQty = rs.getDouble("received_qty");
            double unitPrice = rs.getDouble("unit_price");
            ProcurementLine line = new ProcurementLine(lineId, skuId, productName, orderedQty, unitPrice);
            if (receivedQty > 0) line.receive(receivedQty);
            return line;
        }, poId);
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

    private Instant toInstant(Timestamp ts) {
        return ts == null ? Instant.now() : ts.toInstant();
    }

    private OrderStatus parseOrderStatus(String raw) {
        if (raw == null || raw.trim().isEmpty()) return OrderStatus.DRAFT;
        try {
            return OrderStatus.valueOf(raw.trim());
        } catch (Exception e) {
            return OrderStatus.DRAFT;
        }
    }

    private PaymentStatus parsePaymentStatus(String raw) {
        if (raw == null || raw.trim().isEmpty()) return PaymentStatus.UNPAID;
        try {
            return PaymentStatus.valueOf(raw.trim());
        } catch (Exception e) {
            return PaymentStatus.UNPAID;
        }
    }

    private String safeJsonMap(Map<String, Object> map) {
        try {
            if (map == null) return "{}";
            return objectMapper.writeValueAsString(map);
        } catch (Exception e) {
            return "{}";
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

    private Map<String, Object> buildMasterSnapshot(ProcurementMaster master) {
        Map<String, Object> snapshot = new HashMap<>();
        snapshot.put("id", master.getId());
        snapshot.put("supplierId", master.getSupplierId());
        snapshot.put("supplierName", master.getSupplierName());
        snapshot.put("currency", master.getCurrency());
        snapshot.put("totalAmount", master.getTotalAmount());
        snapshot.put("status", master.getStatus().name());
        snapshot.put("paymentStatus", master.getPaymentStatus().name());
        snapshot.put("orderDate", master.getOrderDate().toString());
        snapshot.put("expectedDeliveryDate", master.getExpectedDeliveryDate().toString());
        return snapshot;
    }
}
