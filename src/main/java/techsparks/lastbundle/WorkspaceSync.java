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
 * Auth boundary: there is no per-NGO identity here yet. Locally the endpoint
 * is open for development; when WORKSPACE_SYNC_TOKEN is set (see Handler)
 * callers must send it as X-Workspace-Token. Do not expose this endpoint
 * publicly without that token or, preferably, Cognito per-NGO auth.
 */
final class WorkspaceSync {
    private static final ObjectMapper JSON = DynamoStore.JSON;
    static final String KEY = "WORKSPACE#PICKUPS";
    static final int MAX_PICKUPS = 200;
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
