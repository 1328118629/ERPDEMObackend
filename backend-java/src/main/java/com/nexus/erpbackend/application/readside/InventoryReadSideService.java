package com.nexus.erpbackend.application.readside;

import com.nexus.erpbackend.presentation.readside.inventory.InventoryCogsResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

@Service
public class InventoryReadSideService {
    private final JdbcTemplate jdbc;
    private final ReadSideAsyncExecutor async;
    private static final Duration READ_TIMEOUT = Duration.ofMillis(650);

    public InventoryReadSideService(JdbcTemplate jdbc, ReadSideAsyncExecutor async) {
        this.jdbc = jdbc;
        this.async = async;
    }

    public InventoryCogsResponse getCogsByOrder(String orderIdRaw) {
        String orderId = ReadSideUtil.normalize(orderIdRaw);
        if (orderId.isEmpty()) {
            return new InventoryCogsResponse();
        }
        CompletableFuture<InventoryCogsResponse> future = async.supply(
                () -> buildCogs(orderId),
                fallbackCogs(orderId),
                READ_TIMEOUT
        );
        return future.join();
    }

    private InventoryCogsResponse buildCogs(String orderId) {
        InventoryCogsResponse response = new InventoryCogsResponse();
        response.setOrderId(orderId);

        String traceToken = jdbc.query(
                "select trace_token from shipments where order_id=? order by shipped_at desc limit 1",
                rs -> rs.next() ? rs.getString("trace_token") : "",
                orderId
        );
        response.setTraceToken(traceToken == null ? "" : traceToken);

        String sql = """
            select
              sl.sku_id,
              sum(sl.qty) as qty,
              sum(sl.qty * sl.unit_cost_snapshot) as amount
            from shipments s
            join shipment_lines sl on s.shipment_id = sl.shipment_id
            where s.order_id = ?
            group by sl.sku_id
            order by sl.sku_id
            """;

        List<InventoryCogsResponse.Line> lines = jdbc.query(sql, (rs, rowNum) -> {
            InventoryCogsResponse.Line line = new InventoryCogsResponse.Line();
            line.setSkuId(rs.getString("sku_id"));
            line.setQty(rs.getDouble("qty"));
            line.setAmount(rs.getDouble("amount"));
            return line;
        }, orderId);

        double totalQty = 0.0;
        double totalCogs = 0.0;
        Map<String, Double> bySku = new java.util.HashMap<>();
        for (InventoryCogsResponse.Line line : lines) {
            totalQty += line.getQty();
            totalCogs += line.getAmount();
            bySku.put(line.getSkuId(), line.getAmount());
        }

        response.setTotalQty(totalQty);
        response.setTotalCogs(totalCogs);
        response.setBySku(bySku);
        response.setLines(lines);
        return response;
    }

    private InventoryCogsResponse fallbackCogs(String orderId) {
        InventoryCogsResponse response = new InventoryCogsResponse();
        response.setOrderId(orderId);
        response.setTraceToken("");
        response.setTotalQty(0.0);
        response.setTotalCogs(0.0);
        response.setBySku(Map.of());
        response.setLines(List.of());
        return response;
    }
}
