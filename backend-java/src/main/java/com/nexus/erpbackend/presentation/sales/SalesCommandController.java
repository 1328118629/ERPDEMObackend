package com.nexus.erpbackend.presentation.sales;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.domain.common.DomainEvent;
import com.nexus.erpbackend.domain.sales.SalesStateEvent;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/sales")
public class SalesCommandController {
    private final JdbcTemplate jdbc;
    private final DomainEventPublisher publisher;

    public SalesCommandController(JdbcTemplate jdbc, DomainEventPublisher publisher) {
        this.jdbc = jdbc;
        this.publisher = publisher;
    }

    @PostMapping("/orders")
    public Map<String, Object> upsertOrder(@Valid @RequestBody OrderRequest req) {
        String orderId = (req.orderId == null || req.orderId.trim().isEmpty())
                ? "SO-" + System.currentTimeMillis()
                : req.orderId.trim();
        if (req.items == null || req.items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "items is required");
        }
        double totalAmount = req.totalAmount == null ? 0.0 : req.totalAmount;
        if (totalAmount <= 0) {
            totalAmount = req.items.stream().mapToDouble(it -> it.amount != null ? it.amount : it.qty * it.unitPrice).sum();
        }
        String currency = req.currency == null || req.currency.trim().isEmpty() ? "CNY" : req.currency.trim();
        String status = req.status == null || req.status.trim().isEmpty() ? "SUBMITTED" : req.status.trim();
        String traceToken = req.traceToken == null || req.traceToken.trim().isEmpty() ? "TRC-SALES-" + orderId : req.traceToken.trim();

        ExistingOrder existing = loadExistingOrder(orderId);
        String platform = normalize(req.platform, existing != null ? existing.platform : "OFFLINE");
        String platformOrderId = normalize(req.platformOrderId, existing != null ? existing.platformOrderId : orderId);
        String storeName = normalize(req.storeName, existing != null ? existing.storeName : "Direct Store");
        String customerName = normalize(req.customerName, existing != null ? existing.customerName : "");
        Timestamp paymentTime = parseTimestamp(req.paymentTime, existing != null ? existing.paymentTime : null);

        int updated = jdbc.update(
                "update sales_orders set customer_id=?, customer_name=?, status=?, total_amount=?, currency=?, trace_token=?, platform=?, platform_order_id=?, store_name=?, payment_time=?, updated_at=now() where order_id=?",
                req.customerId == null ? null : req.customerId.trim(),
                customerName,
                status,
                totalAmount,
                currency,
                traceToken,
                platform,
                platformOrderId,
                storeName,
                paymentTime,
                orderId
        );
        if (updated == 0) {
            jdbc.update(
                    "insert into sales_orders(order_id, customer_id, customer_name, status, total_amount, currency, trace_token, platform, platform_order_id, store_name, payment_time, created_at, updated_at) values(?,?,?,?,?,?,?,?,?,?,?,now(),now())",
                    orderId,
                    req.customerId == null ? null : req.customerId.trim(),
                    customerName,
                    status,
                    totalAmount,
                    currency,
                    traceToken,
                    platform,
                    platformOrderId,
                    storeName,
                    paymentTime
            );
        }

        if (req.extension != null) {
            upsertExtension(orderId, req.extension);
        }

        jdbc.update("delete from sales_order_lines where order_id=?", orderId);
        for (OrderLine line : req.items) {
            String lineId = line.lineId == null || line.lineId.trim().isEmpty()
                    ? orderId + "-" + line.skuId
                    : line.lineId.trim();
            double amount = line.amount == null ? line.qty * line.unitPrice : line.amount;
            jdbc.update(
                    "insert into sales_order_lines(line_id, order_id, sku_id, sku_name, qty, unit_price, amount) values(?,?,?,?,?,?,?)",
                    lineId,
                    orderId,
                    line.skuId.trim(),
                    line.skuName == null ? null : line.skuName.trim(),
                    line.qty,
                    line.unitPrice,
                    amount
            );
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", orderId);
        payload.put("customerId", req.customerId == null ? "" : req.customerId.trim());
        payload.put("amount", totalAmount);
        payload.put("currency", currency);
        payload.put("platform", platform);
        payload.put("platformOrderId", platformOrderId);
        payload.put("storeName", storeName);
        payload.put("items", req.items.stream().map(it -> {
            Map<String, Object> item = new HashMap<>();
            item.put("lineId", it.lineId == null ? "" : it.lineId.trim());
            item.put("skuId", it.skuId.trim());
            item.put("skuName", it.skuName == null ? "" : it.skuName.trim());
            item.put("orderedQty", it.qty);
            item.put("unitPrice", it.unitPrice);
            item.put("amount", it.amount == null ? it.qty * it.unitPrice : it.amount);
            return item;
        }).toList());

        DomainEvent event = new SalesStateEvent(
                "OrderSubmitted@v1",
                Instant.now(),
                "SALES",
                traceToken,
                orderId,
                payload
        );
        publisher.publishAll(List.of(event));

        return Map.of("ok", true, "orderId", orderId, "traceToken", traceToken);
    }

    @GetMapping("/orders/{orderId}")
    public Map<String, Object> getOrder(@PathVariable("orderId") String orderId) {
        List<Map<String, Object>> rows = jdbc.query(
                "select o.order_id, o.customer_id, o.customer_name, o.platform, o.platform_order_id, o.store_name, o.status, o.total_amount, o.currency, o.trace_token, o.payment_time, o.created_at, o.updated_at," +
                        " e.raw_payload, e.buyer_message, e.shipping_address, e.customer_phone, e.demand_snapshot, e.logistics_company, e.tracking_number, e.strategy_snapshot" +
                        " from sales_orders o left join sales_order_extensions e on e.order_id = o.order_id where o.order_id=?",
                new Object[]{orderId},
                (rs, rowNum) -> {
                    Map<String, Object> header = new HashMap<>();
                    header.put("orderId", rs.getString("order_id"));
                    header.put("customerId", rs.getString("customer_id"));
                    header.put("customerName", rs.getString("customer_name"));
                    header.put("platform", rs.getString("platform"));
                    header.put("platformOrderId", rs.getString("platform_order_id"));
                    header.put("storeName", rs.getString("store_name"));
                    header.put("status", rs.getString("status"));
                    header.put("totalAmount", rs.getDouble("total_amount"));
                    header.put("currency", rs.getString("currency"));
                    header.put("traceToken", rs.getString("trace_token"));
                    header.put("paymentTime", rs.getTimestamp("payment_time") != null ? rs.getTimestamp("payment_time").toInstant().toString() : null);
                    header.put("createdAt", rs.getTimestamp("created_at").toInstant().toString());
                    header.put("updatedAt", rs.getTimestamp("updated_at").toInstant().toString());

                    Map<String, Object> extension = new HashMap<>();
                    extension.put("rawPayload", rs.getString("raw_payload"));
                    extension.put("buyerMessage", rs.getString("buyer_message"));
                    extension.put("shippingAddress", rs.getString("shipping_address"));
                    extension.put("customerPhone", rs.getString("customer_phone"));
                    extension.put("demandSnapshot", rs.getString("demand_snapshot"));
                    extension.put("logisticsCompany", rs.getString("logistics_company"));
                    extension.put("trackingNumber", rs.getString("tracking_number"));
                    extension.put("strategySnapshot", rs.getString("strategy_snapshot"));
                    header.put("extension", extension);
                    return header;
                }
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "order not found");
        Map<String, Object> header = rows.get(0);
        List<Map<String, Object>> lines = jdbc.query(
                "select line_id, sku_id, sku_name, qty, unit_price, amount from sales_order_lines where order_id=? order by line_id",
                new Object[]{orderId},
                (rs, rowNum) -> Map.of(
                        "lineId", rs.getString("line_id"),
                        "skuId", rs.getString("sku_id"),
                        "skuName", rs.getString("sku_name"),
                        "qty", rs.getDouble("qty"),
                        "unitPrice", rs.getDouble("unit_price"),
                        "amount", rs.getDouble("amount")
                )
        );
        header.put("items", lines);
        return header;
    }

    @GetMapping("/orders")
    public List<Map<String, Object>> listOrders() {
        return jdbc.query(
                "select order_id, customer_id, customer_name, platform, platform_order_id, store_name, status, total_amount, currency, trace_token, payment_time, created_at, updated_at from sales_orders order by updated_at desc",
                (rs, rowNum) -> {
                    Map<String, Object> row = new HashMap<>();
                    row.put("orderId", rs.getString("order_id"));
                    row.put("customerId", rs.getString("customer_id"));
                    row.put("customerName", rs.getString("customer_name"));
                    row.put("platform", rs.getString("platform"));
                    row.put("platformOrderId", rs.getString("platform_order_id"));
                    row.put("storeName", rs.getString("store_name"));
                    row.put("status", rs.getString("status"));
                    row.put("totalAmount", rs.getDouble("total_amount"));
                    row.put("currency", rs.getString("currency"));
                    row.put("traceToken", rs.getString("trace_token"));
                    row.put("paymentTime", rs.getTimestamp("payment_time") != null ? rs.getTimestamp("payment_time").toInstant().toString() : null);
                    row.put("createdAt", rs.getTimestamp("created_at").toInstant().toString());
                    row.put("updatedAt", rs.getTimestamp("updated_at").toInstant().toString());
                    return row;
                }
        );
    }

    private ExistingOrder loadExistingOrder(String orderId) {
        List<ExistingOrder> rows = jdbc.query(
                "select platform_order_id, platform, store_name, customer_name, payment_time from sales_orders where order_id=?",
                new Object[]{orderId},
                (rs, rowNum) -> new ExistingOrder(
                        rs.getString("platform_order_id"),
                        rs.getString("platform"),
                        rs.getString("store_name"),
                        rs.getString("customer_name"),
                        rs.getTimestamp("payment_time")
                )
        );
        return rows.isEmpty() ? null : rows.get(0);
    }

    private void upsertExtension(String orderId, OrderExtensionRequest extension) {
        jdbc.update("""
                insert into sales_order_extensions(order_id, raw_payload, buyer_message, shipping_address, customer_phone, demand_snapshot, logistics_company, tracking_number, strategy_snapshot)
                values(?,?,?,?,?,?,?,?,?)
                on conflict (order_id) do update
                    set raw_payload=excluded.raw_payload,
                        buyer_message=excluded.buyer_message,
                        shipping_address=excluded.shipping_address,
                        customer_phone=excluded.customer_phone,
                        demand_snapshot=excluded.demand_snapshot,
                        logistics_company=excluded.logistics_company,
                        tracking_number=excluded.tracking_number,
                        strategy_snapshot=excluded.strategy_snapshot
                """,
                orderId,
                normalize(extension.rawPayload),
                normalize(extension.buyerMessage),
                normalize(extension.shippingAddress),
                normalize(extension.customerPhone),
                normalize(extension.demandSnapshot),
                normalize(extension.logisticsCompany),
                normalize(extension.trackingNumber),
                normalize(extension.strategySnapshot)
        );
    }

    private static Timestamp parseTimestamp(String raw, Timestamp fallback) {
        if (raw == null || raw.trim().isEmpty()) return fallback;
        try {
            return Timestamp.from(Instant.parse(raw.trim()));
        } catch (Exception ignored) {
            return fallback;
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

    public static class OrderRequest {
        public String orderId;
        public String customerId;
        public String customerName;
        public String platform;
        public String platformOrderId;
        public String storeName;
        public String status;
        public Double totalAmount;
        public String currency;
        public String traceToken;
        public String paymentTime;
        public OrderExtensionRequest extension;
        @Valid public List<OrderLine> items;
    }

    public static class OrderLine {
        public String lineId;
        @NotBlank public String skuId;
        public String skuName;
        @Positive public double qty;
        @Positive public double unitPrice;
        public Double amount;
    }

    public static class OrderExtensionRequest {
        public String rawPayload;
        public String buyerMessage;
        public String shippingAddress;
        public String customerPhone;
        public String demandSnapshot;
        public String logisticsCompany;
        public String trackingNumber;
        public String strategySnapshot;
    }

    private static class ExistingOrder {
        private final String platformOrderId;
        private final String platform;
        private final String storeName;
        private final String customerName;
        private final Timestamp paymentTime;

        private ExistingOrder(String platformOrderId, String platform, String storeName, String customerName, Timestamp paymentTime) {
            this.platformOrderId = platformOrderId;
            this.platform = platform;
            this.storeName = storeName;
            this.customerName = customerName;
            this.paymentTime = paymentTime;
        }
    }
}
