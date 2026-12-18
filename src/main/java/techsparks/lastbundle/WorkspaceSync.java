package techsparks.lastbundle;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.*;

/**
 * Frontend workspace sync: the real-world workspace UI keeps its pickups on
 * one device today; this endpoint lets it push that list to the backend and
 * read back a redacted list for the map.
 *
 * Storage reuses the existing raw-row abstraction (DynamoDB payload blob +
 * conditional replace on revision, key {@code WORKSPACE#PICKUPS}), so no
 * DynamoDB schema change is needed and it works identically against
 * DynamoDB Local and managed DynamoDB.
 *
 * Privacy: exact address / exact coordinates / instructions are stored but
 * are NEVER returned by this service. Both POST echo and GET return the
 * redacted offer view (area hint + approximate coordinates). Exact details
 * are only revealed through the pilot volunteer accept flow.
 *
 * Records/audit sync ({@code /api/workspace/records}, key
 * {@code WORKSPACE#RECORDS}) is the append-only counterpart: records are
 * merged by id (first stored copy wins, never deleted), and only the
 * whitelisted record fields are ever stored or returned — unknown fields
 * such as exact addresses or handoff codes are stripped on ingest, so
 * they cannot leak back out through GET or the POST echo.
 *
 * Auth boundary: there is no per-NGO identity here yet. Locally the endpoint
 * is open for development; when WORKSPACE_SYNC_TOKEN is set (see Handler)
 * callers must send it as X-Workspace-Token. Do not expose this endpoint
 * publicly without that token or, preferably, Cognito per-NGO auth.
 */
final class WorkspaceSync {
    private static final ObjectMapper JSON = DynamoStore.JSON;
    static final String KEY = "WORKSPACE#PICKUPS";
    static final String RECORDS_KEY = "WORKSPACE#RECORDS";
    static final int MAX_PICKUPS = 200;
    static final int MAX_RECORDS_PER_SYNC = 1000;
    /** Earliest accepted record timestamp (2000-01-01T00:00:00Z). */
    private static final long MIN_RECORD_AT = 946_684_800_000L;
    /** Clock-skew allowance for record timestamps from client devices. */
    private static final long MAX_RECORD_FUTURE_MS = 7L * 24 * 60 * 60_000L;
    private static final Set<String> RECORD_TYPES = Set.of(
        "ORDER_CREATED", "OFFER_CREATED", "OFFER_ACCEPTED", "OFFER_DECLINED",
        "CHECKIN_MISSED", "COMPLETED", "ADDRESS_REVEALED", "DONATION_REQUESTED"
    );
    private static final Set<String> STATUSES = Set.of(
        "READY", "OPEN", "AWAITING_ACCEPTANCE", "ACCEPTED", "CLAIMED",
        "CHECKED_IN", "NEEDS_ATTENTION", "NO_SHOW", "COMPLETED"
    );

    @JsonIgnoreProperties(ignoreUnknown = true)
    record WorkspacePickup(
        String id,
        String category,
        String itemName,
        Integer quantity,
        String unit,
        String areaHint,
        String exactAddress,
        String instructions,
        String neededBy,
        Double latitude,
        Double longitude,
        Long deadlineAt,
        String status,
        String assignedVolunteerId,
        String offeredVolunteerId
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record WorkspaceDoc(List<WorkspacePickup> pickups, long syncedAt) {
        WorkspaceDoc { pickups = pickups == null ? List.of() : List.copyOf(pickups); }
        static WorkspaceDoc empty() { return new WorkspaceDoc(List.of(), 0L); }
    }

    /**
     * One audit/record event. This field list IS the whitelist: anything
     * else a client sends (exactAddress, code, latitude, instructions,
     * token, ...) is dropped during parsing and never reaches storage.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record WorkspaceRecord(
        String id,
        String type,
        String pickupId,
        String volunteerId,
        String volunteerName,
        String donorName,
        String status,
        long at,
        String by,
        boolean sample
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RecordsDoc(List<WorkspaceRecord> records, long syncedAt) {
        RecordsDoc { records = records == null ? List.of() : List.copyOf(records); }
        static RecordsDoc empty() { return new RecordsDoc(List.of(), 0L); }
    }

    record Reply(int code, Map<String, Object> body) {
        static Reply err(int code, String outcome, String message) {
            var m = new LinkedHashMap<String, Object>();
            m.put("outcome", outcome);
            if (message != null) m.put("message", message);
            return new Reply(code, m);
        }
    }

    private final PilotService.RawStore store;

    WorkspaceSync(PilotService.RawStore store) {
        this.store = store;
    }

    /** Redacted offer/map view: no exact address, instructions, or exact pin. */
    static Map<String, Object> redactedView(WorkspacePickup p) {
        var m = new LinkedHashMap<String, Object>();
        m.put("id", p.id());
        m.put("category", p.category());
        m.put("itemName", p.itemName());
        m.put("items", p.itemName());
        m.put("quantity", p.quantity());
        m.put("unit", p.unit());
        m.put("areaHint", p.areaHint());
        m.put("neededBy", p.neededBy());
        m.put("addressVisible", false);
        m.put("exactAddress", null);
        m.put("pickupAddress", null);
        Coordinates.putView(m, p.latitude(), p.longitude(), false);
        m.put("deadlineAt", p.deadlineAt());
        m.put("deadline", p.deadlineAt());
        m.put("status", p.status());
        m.put("assignedVolunteerId", p.assignedVolunteerId());
        m.put("offeredVolunteerId", p.offeredVolunteerId());
        return m;
    }

    Reply listPickups() {
        var doc = readDoc();
        var views = new ArrayList<Map<String, Object>>(doc.pickups().size());
        for (var p : doc.pickups()) views.add(redactedView(p));
        var body = new LinkedHashMap<String, Object>();
        body.put("outcome", "WORKSPACE_PICKUPS");
        body.put("count", views.size());
        body.put("syncedAt", doc.syncedAt());
        body.put("pickups", views);
        return new Reply(200, body);
    }

    /**
     * Replace the synced set with the posted array (the workspace UI owns
     * the list and pushes its current state). Validates every entry before
     * writing anything, so a bad entry rejects the whole sync.
     */
    Reply syncPickups(JsonNode array, long now) {
        if (array == null || !array.isArray()) {
            return Reply.err(400, "INVALID_WORKSPACE_PICKUPS", "Send a JSON array of workspace pickups.");
        }
        if (array.size() > MAX_PICKUPS) {
            return Reply.err(400, "INVALID_WORKSPACE_PICKUPS", "At most " + MAX_PICKUPS + " pickups per sync.");
        }
        var parsed = new ArrayList<WorkspacePickup>(array.size());
        var seenIds = new HashSet<String>();
        for (int i = 0; i < array.size(); i++) {
            var node = array.get(i);
            var result = parsePickup(node, i);
            if (result.error() != null) return result.error();
            if (!seenIds.add(result.pickup().id())) {
                return Reply.err(400, "INVALID_WORKSPACE_PICKUPS", "Duplicate pickup id at index " + i + ": " + result.pickup().id());
            }
            parsed.add(result.pickup());
        }

        var doc = new WorkspaceDoc(parsed, now);
        String payload;
        try { payload = JSON.writeValueAsString(doc); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
        for (int retry = 0; retry < 8; retry++) {
            var row = store.readRaw(KEY);
            if (store.replaceRaw(KEY, row.revision(), payload)) {
                var views = new ArrayList<Map<String, Object>>(parsed.size());
                for (var p : parsed) views.add(redactedView(p));
                var body = new LinkedHashMap<String, Object>();
                body.put("outcome", "WORKSPACE_PICKUPS_SYNCED");
                body.put("count", parsed.size());
                body.put("stored", parsed.size());
                body.put("syncedAt", now);
                body.put("pickups", views);
                return new Reply(200, body);
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    // ------------------------------------------------------------------
    // Records / audit sync (append-only)
    // ------------------------------------------------------------------

    /** Whitelisted record view — the only fields GET/POST ever return. */
    static Map<String, Object> recordView(WorkspaceRecord r) {
        var m = new LinkedHashMap<String, Object>();
        m.put("id", r.id());
        m.put("type", r.type());
        m.put("pickupId", r.pickupId());
        m.put("volunteerId", r.volunteerId());
        m.put("volunteerName", r.volunteerName());
        m.put("donorName", r.donorName());
        m.put("status", r.status());
        m.put("at", r.at());
        m.put("by", r.by());
        m.put("sample", r.sample());
        return m;
    }

    Reply listRecords() {
        return listRecords(null, Map.of());
    }

    /**
     * Role filtering (placeholder identity, not authentication — see class
     * doc; the workspace token / future Cognito JWT is the real gate):
     * no role header (local dev) or COORDINATOR sees every record;
     * VOLUNTEER sees only records matching the {@code volunteerId} and/or
     * {@code volunteerName} query parameter; DONOR sees only records
     * matching {@code donorName}. A volunteer/donor request without its
     * identity parameter fails closed with an empty list rather than
     * leaking the full audit trail. An unrecognised role is a 400.
     */
    Reply listRecords(String roleHeader, Map<String, String> query) {
        var role = parseRole(roleHeader);
        if (role.error() != null) return role.error();
        var doc = readRecordsDoc(store.readRaw(RECORDS_KEY).payload());
        return recordsReply("WORKSPACE_RECORDS", doc, role.role(), query, null, null);
    }

    Reply syncRecords(JsonNode body, long now) {
        return syncRecords(body, now, null, Map.of());
    }

    /**
     * Merge posted records into the stored set. Accepts a bare JSON array
     * or {@code {"records": [...]}}. Append-only and permanent: ids that
     * are already stored keep their first stored copy (re-posting an id
     * with different fields changes nothing), nothing is ever deleted —
     * posting an empty array is a no-op — and duplicates inside one
     * payload are deduped the same way. Every entry is validated before
     * anything is written, so one bad record rejects the whole sync.
     * Any role may post (a volunteer device legitimately syncs records it
     * holds locally); the role filter only shapes the echoed list.
     */
    Reply syncRecords(JsonNode body, long now, String roleHeader, Map<String, String> query) {
        var role = parseRole(roleHeader);
        if (role.error() != null) return role.error();
        JsonNode array = body != null && body.isObject() ? body.path("records") : body;
        if (array == null || !array.isArray()) {
            return Reply.err(400, "INVALID_WORKSPACE_RECORDS", "Send a JSON array of records or {\"records\": [...]}.");
        }
        if (array.size() > MAX_RECORDS_PER_SYNC) {
            return Reply.err(400, "INVALID_WORKSPACE_RECORDS", "At most " + MAX_RECORDS_PER_SYNC + " records per sync.");
        }
        var incoming = new LinkedHashMap<String, WorkspaceRecord>();
        int duplicates = 0;
        for (int i = 0; i < array.size(); i++) {
            var result = parseRecord(array.get(i), i, now);
            if (result.error() != null) return result.error();
            if (incoming.putIfAbsent(result.record().id(), result.record()) != null) duplicates++;
        }

        for (int retry = 0; retry < 8; retry++) {
            var row = store.readRaw(RECORDS_KEY);
            var stored = readRecordsDoc(row.payload());
            var merged = new LinkedHashMap<String, WorkspaceRecord>();
            for (var r : stored.records()) merged.putIfAbsent(r.id(), r);
            int added = 0;
            int dup = duplicates;
            for (var r : incoming.values()) {
                if (merged.putIfAbsent(r.id(), r) == null) added++;
                else dup++;
            }
            var sorted = new ArrayList<>(merged.values());
            sorted.sort(Comparator.comparingLong(WorkspaceRecord::at).thenComparing(WorkspaceRecord::id));
            if (added == 0) {
                // Idempotent re-sync: skip the write entirely (cost guardrail).
                var doc = new RecordsDoc(sorted, stored.syncedAt());
                return recordsReply("WORKSPACE_RECORDS_SYNCED", doc, role.role(), query, 0, dup);
            }
            var doc = new RecordsDoc(sorted, now);
            String payload;
            try { payload = JSON.writeValueAsString(doc); }
            catch (JsonProcessingException e) { throw new IllegalStateException(e); }
            if (store.replaceRaw(RECORDS_KEY, row.revision(), payload)) {
                return recordsReply("WORKSPACE_RECORDS_SYNCED", doc, role.role(), query, added, dup);
            }
            // Conditional replace lost a race: re-read and re-merge.
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    private Reply recordsReply(String outcome, RecordsDoc doc, Roles.Role role,
                               Map<String, String> query, Integer added, Integer duplicates) {
        var visible = filterRecords(doc.records(), role, query);
        var views = new ArrayList<Map<String, Object>>(visible.size());
        for (var r : visible) views.add(recordView(r));
        var body = new LinkedHashMap<String, Object>();
        body.put("outcome", outcome);
        body.put("count", views.size());
        body.put("total", doc.records().size());
        body.put("stored", doc.records().size());
        if (added != null) body.put("added", added);
        if (duplicates != null) body.put("duplicates", duplicates);
        body.put("syncedAt", doc.syncedAt());
        body.put("records", views);
        return new Reply(200, body);
    }

    private record ParsedRole(Roles.Role role, Reply error) {}

    private static ParsedRole parseRole(String roleHeader) {
        if (roleHeader == null || roleHeader.isBlank()) return new ParsedRole(null, null);
        var role = Roles.parse(roleHeader);
        if (role == null) {
            return new ParsedRole(null, Reply.err(400, "INVALID_ROLE",
                "X-LastBundle-Role must be COORDINATOR, VOLUNTEER or DONOR."));
        }
        return new ParsedRole(role, null);
    }

    private static List<WorkspaceRecord> filterRecords(List<WorkspaceRecord> records,
                                                       Roles.Role role, Map<String, String> query) {
        if (role == null || role == Roles.Role.COORDINATOR) return records;
        var q = query == null ? Map.<String, String>of() : query;
        if (role == Roles.Role.VOLUNTEER) {
            String volunteerId = cleanQuery(q.get("volunteerId"));
            String volunteerName = cleanQuery(q.get("volunteerName"));
            if (volunteerId == null && volunteerName == null) return List.of();
            return records.stream()
                .filter(r -> volunteerId == null || volunteerId.equals(r.volunteerId()))
                .filter(r -> volunteerName == null || volunteerName.equalsIgnoreCase(r.volunteerName()))
                .toList();
        }
        // DONOR
        String donorName = cleanQuery(q.get("donorName"));
        if (donorName == null) return List.of();
        return records.stream()
            .filter(r -> donorName.equalsIgnoreCase(r.donorName()))
            .toList();
    }

    private static String cleanQuery(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim().replaceAll("\\s+", " ");
        return trimmed.isEmpty() ? null : trimmed;
    }

    private record ParsedRecord(WorkspaceRecord record, Reply error) {}

    private ParsedRecord parseRecord(JsonNode node, int index, long now) {
        String where = "record at index " + index;
        if (node == null || !node.isObject()) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_WORKSPACE_RECORDS", "Expected an object for " + where + "."));
        }
        String id = text(node, "id", 128);
        if (id == null || !id.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}")) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_ID", "Missing or invalid id for " + where + "."));
        }
        String type = text(node, "type", 40);
        if (type != null) type = type.toUpperCase(Locale.ROOT);
        if (type == null || !(RECORD_TYPES.contains(type) || type.matches("SHIFT_[A-Z][A-Z_]{1,30}"))) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_TYPE", "Missing or unknown type for " + where + "."));
        }
        String pickupId = optionalId(node, "pickupId");
        if (pickupId == INVALID_ID) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_ID", "Invalid pickupId for " + where + "."));
        }
        String volunteerId = optionalId(node, "volunteerId");
        if (volunteerId == INVALID_ID) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_ID", "Invalid volunteerId for " + where + "."));
        }
        Long at = recordAt(node);
        if (at == null || at < MIN_RECORD_AT || at > now + MAX_RECORD_FUTURE_MS) {
            return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_AT",
                "at must be epoch milliseconds (not before 2000, not far in the future) for " + where + "."));
        }
        String status = text(node, "status", 40);
        if (status != null) {
            status = status.toUpperCase(Locale.ROOT);
            if (!status.matches("[A-Z][A-Z0-9_]{0,39}")) {
                return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_STATUS", "Invalid status for " + where + "."));
            }
        }
        boolean sample = false;
        if (node.hasNonNull("sample")) {
            if (!node.path("sample").isBoolean()) {
                return new ParsedRecord(null, Reply.err(400, "INVALID_RECORD_SAMPLE", "sample must be a boolean for " + where + "."));
            }
            sample = node.path("sample").asBoolean();
        }
        // Whitelist: only these fields are read; everything else is dropped.
        return new ParsedRecord(new WorkspaceRecord(
            id, type, pickupId, volunteerId,
            text(node, "volunteerName", 80), text(node, "donorName", 80),
            status, at, text(node, "by", 80), sample
        ), null);
    }

    private static final String INVALID_ID = "\0invalid";

    /** Optional id field: null when absent/blank, INVALID_ID when malformed. */
    private static String optionalId(JsonNode node, String field) {
        if (!node.hasNonNull(field)) return null;
        if (!node.path(field).isTextual()) return INVALID_ID;
        String value = text(node, field, 128);
        if (value == null) return null;
        return value.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}") ? value : INVALID_ID;
    }

    private static Long recordAt(JsonNode node) {
        var value = node.path("at");
        if (value.isIntegralNumber()) return value.asLong();
        if (value.isTextual() && !value.asText().isBlank()) {
            try { return Long.valueOf(value.asText().trim()); }
            catch (NumberFormatException e) { return null; }
        }
        return null;
    }

    private RecordsDoc readRecordsDoc(String payload) {
        if (payload == null) return RecordsDoc.empty();
        try { return JSON.readValue(payload, RecordsDoc.class); }
        catch (Exception e) { throw new IllegalStateException("Corrupt workspace records row", e); }
    }

    private record Parsed(WorkspacePickup pickup, Reply error) {}

    private Parsed parsePickup(JsonNode node, int index) {
        String where = "pickup at index " + index;
        if (node == null || !node.isObject()) {
            return new Parsed(null, Reply.err(400, "INVALID_WORKSPACE_PICKUPS", "Expected an object for " + where + "."));
        }
        String id = text(node, "id", 64);
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,64}")) {
            return new Parsed(null, Reply.err(400, "INVALID_WORKSPACE_PICKUPS", "Missing or invalid id for " + where + "."));
        }
        String category = text(node, "category", 40);
        if (category != null && !Workflow.CATEGORIES.contains(category)) {
            return new Parsed(null, Reply.err(400, "INVALID_CATEGORY", "Unknown category for " + where + "."));
        }
        String itemName = text(node, "itemName", 80);
        if (itemName == null) itemName = text(node, "items", 80);
        if (itemName == null || itemName.isEmpty()) {
            return new Parsed(null, Reply.err(400, "INVALID_ITEM_NAME", "Missing items/itemName for " + where + "."));
        }
        Integer quantity = null;
        var qtyNode = node.path("quantity");
        if (qtyNode.isNumber()) quantity = qtyNode.asInt();
        else if (qtyNode.isTextual() && !qtyNode.asText().isBlank()) {
            try { quantity = Integer.valueOf(qtyNode.asText().trim()); }
            catch (NumberFormatException e) {
                return new Parsed(null, Reply.err(400, "INVALID_QUANTITY", "Quantity must be a number for " + where + "."));
            }
        }
        if (quantity != null && (quantity < 1 || quantity > 10000)) {
            return new Parsed(null, Reply.err(400, "INVALID_QUANTITY", "Quantity must be 1-10,000 for " + where + "."));
        }
        Double latitude = number(node, "latitude");
        Double longitude = number(node, "longitude");
        if ((node.hasNonNull("latitude") && latitude == null)
            || (node.hasNonNull("longitude") && longitude == null)
            || !Coordinates.isValidPair(latitude, longitude)) {
            return new Parsed(null, Reply.err(400, "INVALID_COORDINATES",
                "Latitude must be -90..90 and longitude -180..180 (send both or neither) for " + where + "."));
        }
        String status = text(node, "status", 32);
        if (status == null || status.isEmpty()) status = "READY";
        status = status.toUpperCase(Locale.ROOT);
        if (!STATUSES.contains(status)) {
            return new Parsed(null, Reply.err(400, "INVALID_STATUS", "Unknown status for " + where + "."));
        }
        Long deadlineAt = deadline(node);
        if (deadlineAt == null && (node.hasNonNull("deadlineAt") || node.hasNonNull("deadline"))) {
            return new Parsed(null, Reply.err(400, "INVALID_DEADLINE", "Deadline must be epoch millis or an ISO-8601 instant for " + where + "."));
        }
        String exactAddress = text(node, "exactAddress", 240);
        if (exactAddress == null) exactAddress = text(node, "pickupAddress", 240);
        String instructions = text(node, "instructions", 240);
        if (instructions == null) instructions = text(node, "handoffInstructions", 240);
        return new Parsed(new WorkspacePickup(
            id, category, itemName, quantity, text(node, "unit", 40),
            text(node, "areaHint", 80), exactAddress, instructions,
            text(node, "neededBy", 80), latitude, longitude, deadlineAt, status,
            text(node, "assignedVolunteerId", 64), text(node, "offeredVolunteerId", 64)
        ), null);
    }

    private WorkspaceDoc readDoc() {
        var row = store.readRaw(KEY);
        if (row.payload() == null) return WorkspaceDoc.empty();
        try { return JSON.readValue(row.payload(), WorkspaceDoc.class); }
        catch (Exception e) { throw new IllegalStateException("Corrupt workspace sync row", e); }
    }

    private static String text(JsonNode node, String field, int maxLen) {
        var value = node.path(field);
        if (!value.isTextual()) return null;
        String trimmed = value.asText().trim().replaceAll("\\s+", " ");
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    private static Double number(JsonNode node, String field) {
        var value = node.path(field);
        if (value.isNumber()) return value.asDouble();
        if (value.isTextual() && !value.asText().isBlank()) {
            try { return Double.valueOf(value.asText().trim()); }
            catch (NumberFormatException e) { return null; }
        }
        return null;
    }

    private static Long deadline(JsonNode node) {
        var value = node.hasNonNull("deadlineAt") ? node.path("deadlineAt") : node.path("deadline");
        if (value.isNumber()) return value.asLong();
        if (value.isTextual() && !value.asText().isBlank()) {
            String raw = value.asText().trim();
            try { return Long.valueOf(raw); } catch (NumberFormatException ignored) { /* try ISO below */ }
            try { return Instant.parse(raw).toEpochMilli(); }
            catch (Exception e) { return null; }
        }
        return null;
    }
}
