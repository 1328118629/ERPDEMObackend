package com.nexus.erpbackend.presentation.customer;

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

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/customers")
public class CustomerController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    private static final TypeReference<List<Map<String, Object>>> LIST_OF_MAP = new TypeReference<>() {};
    private static final TypeReference<List<String>> LIST_OF_STRING = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> MAP_OF_STRING_OBJECT = new TypeReference<>() {};

    public CustomerController(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    public List<Map<String, Object>> listCustomers(@RequestParam(name = "status", required = false) String status) {
        String sql = "select * from customers";
        List<Object> args = new ArrayList<>();
        if (status != null && !status.trim().isEmpty()) {
            sql += " where status = ?";
            args.add(status.trim());
        }
        sql += " order by updated_at desc";
        return jdbc.query(sql, args.toArray(), (rs, rowNum) -> toCustomerResponse(
                rs.getString("customer_id"),
                rs.getString("name"),
                rs.getString("status"),
                rs.getString("parent_customer_id"),
                rs.getString("tier"),
                rs.getDouble("credit_limit"),
                rs.getString("currency"),
                rs.getString("payment_term"),
                rs.getBoolean("is_blocked"),
                rs.getString("block_reason"),
                rs.getString("settlement_term_code"),
                rs.getInt("reconciliation_cycle_days"),
                rs.getString("tax_id"),
                rs.getString("invoice_type"),
                rs.getDouble("open_ar"),
                rs.getTimestamp("last_payment_at") != null ? rs.getTimestamp("last_payment_at").toInstant().toString() : null,
                rs.getInt("overdue_days"),
                rs.getString("contacts_json"),
                rs.getString("addresses_json"),
                rs.getString("tags_json"),
                rs.getString("external_ids_json"),
                rs.getString("notes_json"),
                rs.getTimestamp("created_at").toInstant().toString(),
                rs.getTimestamp("updated_at").toInstant().toString()
        ));
    }

    @GetMapping("/{customerId}")
    public Map<String, Object> getCustomer(@PathVariable("customerId") String customerId) {
        List<Map<String, Object>> rows = jdbc.query(
                "select * from customers where customer_id=?",
                new Object[]{customerId.trim()},
                (rs, rowNum) -> toCustomerResponse(
                        rs.getString("customer_id"),
                        rs.getString("name"),
                        rs.getString("status"),
                        rs.getString("parent_customer_id"),
                        rs.getString("tier"),
                        rs.getDouble("credit_limit"),
                        rs.getString("currency"),
                        rs.getString("payment_term"),
                        rs.getBoolean("is_blocked"),
                        rs.getString("block_reason"),
                        rs.getString("settlement_term_code"),
                        rs.getInt("reconciliation_cycle_days"),
                        rs.getString("tax_id"),
                        rs.getString("invoice_type"),
                        rs.getDouble("open_ar"),
                        rs.getTimestamp("last_payment_at") != null ? rs.getTimestamp("last_payment_at").toInstant().toString() : null,
                        rs.getInt("overdue_days"),
                        rs.getString("contacts_json"),
                        rs.getString("addresses_json"),
                        rs.getString("tags_json"),
                        rs.getString("external_ids_json"),
                        rs.getString("notes_json"),
                        rs.getTimestamp("created_at").toInstant().toString(),
                        rs.getTimestamp("updated_at").toInstant().toString()
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return rows.get(0);
    }

    @PostMapping
    public Map<String, Object> upsertCustomer(@Valid @RequestBody CustomerUpsertRequest req) throws Exception {
        String id = normalize(req.id);
        String name = normalize(req.name);
        if (id.isEmpty() || name.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "id and name are required");

        String contactsJson = objectMapper.writeValueAsString(req.contacts == null ? List.of() : req.contacts);
        String addressesJson = objectMapper.writeValueAsString(req.addresses == null ? List.of() : req.addresses);
        String tagsJson = objectMapper.writeValueAsString(req.tags == null ? List.of() : req.tags);
        String externalIdsJson = objectMapper.writeValueAsString(req.externalIds == null ? Map.of() : req.externalIds);
        String notesJson = objectMapper.writeValueAsString(req.notes == null ? List.of() : req.notes);

        int updated = jdbc.update("""
                update customers
                   set name=?,
                       status=?,
                       parent_customer_id=?,
                       tier=?,
                       credit_limit=?,
                       currency=?,
                       payment_term=?,
                       is_blocked=?,
                       block_reason=?,
                       settlement_term_code=?,
                       reconciliation_cycle_days=?,
                       tax_id=?,
                       invoice_type=?,
                       open_ar=?,
                       last_payment_at=?,
                       overdue_days=?,
                       contacts_json=(?::jsonb),
                       addresses_json=(?::jsonb),
                       tags_json=(?::jsonb),
                       external_ids_json=(?::jsonb),
                       notes_json=(?::jsonb),
                       updated_at=now()
                 where customer_id=?
                """,
                name,
                normalize(req.status, "ACTIVE"),
                normalize(req.parentCustomerId),
                normalize(req.tier, "STANDARD"),
                req.creditLimit == null ? 0 : req.creditLimit,
                normalize(req.currency, "CNY"),
                normalize(req.paymentTerm, ""),
                req.isBlocked != null && req.isBlocked,
                normalize(req.blockReason),
                normalize(req.settlementTermCode, ""),
                req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                normalize(req.taxId),
                normalize(req.invoiceType, "VAT_NORMAL"),
                req.openAr == null ? 0 : req.openAr,
                req.lastPaymentAt,
                req.overdueDays == null ? 0 : req.overdueDays,
                contactsJson,
                addressesJson,
                tagsJson,
                externalIdsJson,
                notesJson,
                id
        );
        if (updated == 0) {
            jdbc.update("""
                    insert into customers(
                        customer_id, name, status, parent_customer_id, tier, credit_limit, currency, payment_term,
                        is_blocked, block_reason, settlement_term_code, reconciliation_cycle_days, tax_id, invoice_type,
                        open_ar, last_payment_at, overdue_days, contacts_json, addresses_json, tags_json, external_ids_json,
                        notes_json, created_at, updated_at
                    ) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,(?::jsonb),(?::jsonb),(?::jsonb),(?::jsonb),(?::jsonb),now(),now())
                    """,
                    id,
                    name,
                    normalize(req.status, "ACTIVE"),
                    normalize(req.parentCustomerId),
                    normalize(req.tier, "STANDARD"),
                    req.creditLimit == null ? 0 : req.creditLimit,
                    normalize(req.currency, "CNY"),
                    normalize(req.paymentTerm, ""),
                    req.isBlocked != null && req.isBlocked,
                    normalize(req.blockReason),
                    normalize(req.settlementTermCode, ""),
                    req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                    normalize(req.taxId),
                    normalize(req.invoiceType, "VAT_NORMAL"),
                    req.openAr == null ? 0 : req.openAr,
                    req.lastPaymentAt,
                    req.overdueDays == null ? 0 : req.overdueDays,
                    contactsJson,
                    addressesJson,
                    tagsJson,
                    externalIdsJson,
                    notesJson
            );
        }
        return Map.of("ok", true, "customerId", id);
    }

    @PostMapping("/{customerId}/biz")
    public Map<String, Object> updateCustomerBiz(@PathVariable("customerId") String customerId, @Valid @RequestBody CustomerBizRequest req) {
        String id = normalize(customerId);
        int updated = jdbc.update("""
                update customers
                   set status=?,
                       tier=?,
                       credit_limit=?,
                       payment_term=?,
                       is_blocked=?,
                       block_reason=?,
                       settlement_term_code=?,
                       reconciliation_cycle_days=?,
                       tax_id=?,
                       invoice_type=?,
                       updated_at=now()
                 where customer_id=?
                """,
                normalize(req.status, "ACTIVE"),
                normalize(req.tier, "STANDARD"),
                req.creditLimit,
                normalize(req.paymentTerm, ""),
                req.isBlocked,
                normalize(req.blockReason),
                normalize(req.settlementTermCode, ""),
                req.reconciliationCycleDays == null ? 30 : req.reconciliationCycleDays,
                normalize(req.taxId),
                normalize(req.invoiceType, "VAT_NORMAL"),
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return Map.of("ok", true, "customerId", id);
    }

    @PostMapping("/{customerId}/hierarchy")
    public Map<String, Object> updateHierarchy(@PathVariable("customerId") String customerId, @Valid @RequestBody CustomerHierarchyRequest req) {
        String id = normalize(customerId);
        int updated = jdbc.update(
                "update customers set parent_customer_id=?, updated_at=now() where customer_id=?",
                normalize(req.parentCustomerId),
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return Map.of("ok", true, "customerId", id);
    }

    @PostMapping("/{customerId}/note")
    public Map<String, Object> addNote(@PathVariable("customerId") String customerId, @Valid @RequestBody NoteRequest req) throws Exception {
        String id = normalize(customerId);
        Map<String, Object> row = loadCustomerRow(id);
        List<Map<String, Object>> notes = readJsonList((String) row.get("notes_json"));
        notes.add(Map.of(
                "at", Instant.now().toString(),
                "actor", normalize(req.actor, "UNKNOWN"),
                "note", normalize(req.note)
        ));
        jdbc.update(
                "update customers set notes_json=(?::jsonb), updated_at=now() where customer_id=?",
                objectMapper.writeValueAsString(notes),
                id
        );
        return Map.of("ok", true, "customerId", id);
    }

    @PostMapping("/{customerId}/contact")
    public Map<String, Object> upsertContact(@PathVariable("customerId") String customerId, @Valid @RequestBody ContactRequest req) throws Exception {
        String id = normalize(customerId);
        Map<String, Object> row = loadCustomerRow(id);
        List<Map<String, Object>> contacts = readJsonList((String) row.get("contacts_json"));
        String contactId = normalize(req.id);
        if (contactId.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "contact id is required");
        Map<String, Object> next = Map.of(
                "id", contactId,
                "name", normalize(req.name),
                "email", normalize(req.email),
                "phone", normalize(req.phone),
                "title", normalize(req.title),
                "isPrimary", req.isPrimary,
                "createdAt", normalize(req.createdAt, Instant.now().toString())
        );
        boolean replaced = false;
        for (int i = 0; i < contacts.size(); i++) {
            if (contactId.equals(String.valueOf(contacts.get(i).get("id")))) {
                contacts.set(i, next);
                replaced = true;
                break;
            }
        }
        if (!replaced) contacts.add(next);
        if (req.isPrimary) {
            contacts = contacts.stream().map(c -> {
                c.put("isPrimary", contactId.equals(String.valueOf(c.get("id"))));
                return c;
            }).toList();
        }
        jdbc.update(
                "update customers set contacts_json=(?::jsonb), updated_at=now() where customer_id=?",
                objectMapper.writeValueAsString(contacts),
                id
        );
        return Map.of("ok", true, "customerId", id, "contactId", contactId);
    }

    @PostMapping("/{customerId}/address")
    public Map<String, Object> upsertAddress(@PathVariable("customerId") String customerId, @Valid @RequestBody AddressRequest req) throws Exception {
        String id = normalize(customerId);
        Map<String, Object> row = loadCustomerRow(id);
        List<Map<String, Object>> addresses = readJsonList((String) row.get("addresses_json"));
        String addressId = normalize(req.id);
        if (addressId.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "address id is required");
        Map<String, Object> next = Map.of(
                "id", addressId,
                "label", normalize(req.label),
                "country", normalize(req.country, "CN"),
                "region", normalize(req.region, "CN"),
                "city", normalize(req.city),
                "line1", normalize(req.line1),
                "postalCode", normalize(req.postalCode),
                "isDefaultShipping", req.isDefaultShipping,
                "isDefaultBilling", req.isDefaultBilling,
                "createdAt", normalize(req.createdAt, Instant.now().toString())
        );
        boolean replaced = false;
        for (int i = 0; i < addresses.size(); i++) {
            if (addressId.equals(String.valueOf(addresses.get(i).get("id")))) {
                addresses.set(i, next);
                replaced = true;
                break;
            }
        }
        if (!replaced) addresses.add(next);
        if (req.isDefaultShipping) {
            addresses = addresses.stream().map(a -> {
                a.put("isDefaultShipping", addressId.equals(String.valueOf(a.get("id"))));
                return a;
            }).toList();
        }
        if (req.isDefaultBilling) {
            addresses = addresses.stream().map(a -> {
                a.put("isDefaultBilling", addressId.equals(String.valueOf(a.get("id"))));
                return a;
            }).toList();
        }
        jdbc.update(
                "update customers set addresses_json=(?::jsonb), updated_at=now() where customer_id=?",
                objectMapper.writeValueAsString(addresses),
                id
        );
        return Map.of("ok", true, "customerId", id, "addressId", addressId);
    }

    @PostMapping("/{customerId}/ar/open")
    public Map<String, Object> openAr(@PathVariable("customerId") String customerId, @Valid @RequestBody ArRequest req) {
        String id = normalize(customerId);
        int updated = jdbc.update(
                "update customers set open_ar=open_ar+?, updated_at=now() where customer_id=?",
                req.amount,
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return Map.of("ok", true, "customerId", id);
    }

    @PostMapping("/{customerId}/ar/paid")
    public Map<String, Object> paidAr(@PathVariable("customerId") String customerId, @Valid @RequestBody ArRequest req) {
        String id = normalize(customerId);
        int updated = jdbc.update(
                "update customers set open_ar=greatest(open_ar-?,0), last_payment_at=now(), updated_at=now() where customer_id=?",
                req.amount,
                id
        );
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return Map.of("ok", true, "customerId", id);
    }

    private Map<String, Object> loadCustomerRow(String id) {
        List<Map<String, Object>> rows = jdbc.query(
                "select customer_id, contacts_json, addresses_json, notes_json from customers where customer_id=?",
                new Object[]{id},
                (rs, rowNum) -> Map.of(
                        "customer_id", rs.getString("customer_id"),
                        "contacts_json", rs.getString("contacts_json"),
                        "addresses_json", rs.getString("addresses_json"),
                        "notes_json", rs.getString("notes_json")
                )
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "customer not found");
        return rows.get(0);
    }

    private List<Map<String, Object>> readJsonList(String json) {
        if (json == null || json.trim().isEmpty()) return new ArrayList<>();
        try {
            return objectMapper.readValue(json, LIST_OF_MAP);
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private List<String> readJsonStringList(String json) {
        if (json == null || json.trim().isEmpty()) return new ArrayList<>();
        try {
            return objectMapper.readValue(json, LIST_OF_STRING);
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private Map<String, Object> readJsonMap(String json) {
        if (json == null || json.trim().isEmpty()) return Map.of();
        try {
            return objectMapper.readValue(json, MAP_OF_STRING_OBJECT);
        } catch (Exception e) {
            return Map.of();
        }
    }

    private Map<String, Object> toCustomerResponse(
            String id,
            String name,
            String status,
            String parentCustomerId,
            String tier,
            double creditLimit,
            String currency,
            String paymentTerm,
            boolean isBlocked,
            String blockReason,
            String settlementTermCode,
            int reconciliationCycleDays,
            String taxId,
            String invoiceType,
            double openAr,
            String lastPaymentAt,
            int overdueDays,
            String contactsJson,
            String addressesJson,
            String tagsJson,
            String externalIdsJson,
            String notesJson,
            String createdAt,
            String updatedAt
    ) {
        Map<String, Object> master = new HashMap<>();
        master.put("id", id);
        master.put("name", name);
        master.put("status", status);
        master.put("parentCustomerId", parentCustomerId);
        master.put("createdAt", createdAt);
        master.put("updatedAt", updatedAt);

        Map<String, Object> biz = new HashMap<>();
        biz.put("customerId", id);
        biz.put("tier", tier);
        biz.put("creditLimit", creditLimit);
        biz.put("currency", currency);
        biz.put("paymentTerm", paymentTerm);
        biz.put("isBlocked", isBlocked);
        biz.put("blockReason", blockReason == null ? "" : blockReason);
        biz.put("settlementTermCode", settlementTermCode == null ? "" : settlementTermCode);
        biz.put("reconciliationCycleDays", reconciliationCycleDays);
        biz.put("taxId", taxId == null ? "" : taxId);
        biz.put("invoiceType", invoiceType == null ? "VAT_NORMAL" : invoiceType);

        Map<String, Object> state = new HashMap<>();
        state.put("customerId", id);
        state.put("openAr", openAr);
        state.put("lastPaymentAt", lastPaymentAt);
        state.put("overdueDays", overdueDays);

        Map<String, Object> extension = new HashMap<>();
        extension.put("customerId", id);
        extension.put("contacts", readJsonList(contactsJson));
        extension.put("addresses", readJsonList(addressesJson));
        extension.put("tags", readJsonStringList(tagsJson));
        extension.put("externalIds", readJsonMap(externalIdsJson));
        extension.put("notes", readJsonList(notesJson));

        Map<String, Object> response = new HashMap<>();
        response.put("id", id);
        response.put("master", master);
        response.put("biz", biz);
        response.put("state", state);
        response.put("extension", extension);
        return response;
    }

    private static String normalize(String value) {
        return normalize(value, "");
    }

    private static String normalize(String value, String fallback) {
        if (value == null) return fallback;
        String out = value.trim();
        return out.isEmpty() ? fallback : out;
    }

    public static class CustomerUpsertRequest {
        @NotBlank public String id;
        @NotBlank public String name;
        public String status;
        public String parentCustomerId;
        public String tier;
        public Double creditLimit;
        public String currency;
        public String paymentTerm;
        public Boolean isBlocked;
        public String blockReason;
        public String settlementTermCode;
        public Integer reconciliationCycleDays;
        public String taxId;
        public String invoiceType;
        public Double openAr;
        public String lastPaymentAt;
        public Integer overdueDays;
        public List<Map<String, Object>> contacts;
        public List<Map<String, Object>> addresses;
        public List<String> tags;
        public Map<String, Object> externalIds;
        public List<Map<String, Object>> notes;
    }

    public static class CustomerBizRequest {
        public String status;
        public String tier;
        @PositiveOrZero public double creditLimit;
        public String paymentTerm;
        public boolean isBlocked;
        public String blockReason;
        public String settlementTermCode;
        public Integer reconciliationCycleDays;
        public String taxId;
        public String invoiceType;
    }

    public static class CustomerHierarchyRequest {
        public String parentCustomerId;
    }

    public static class NoteRequest {
        @NotBlank public String actor;
        @NotBlank public String note;
    }

    public static class ContactRequest {
        @NotBlank public String id;
        @NotBlank public String name;
        public String email;
        public String phone;
        public String title;
        public boolean isPrimary;
        public String createdAt;
    }

    public static class AddressRequest {
        @NotBlank public String id;
        @NotBlank public String label;
        public String country;
        public String region;
        @NotBlank public String city;
        @NotBlank public String line1;
        public String postalCode;
        public boolean isDefaultShipping;
        public boolean isDefaultBilling;
        public String createdAt;
    }

    public static class ArRequest {
        @PositiveOrZero public double amount;
    }
}
