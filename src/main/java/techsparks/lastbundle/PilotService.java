package techsparks.lastbundle;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

final class PilotService {
    interface RawStore {
        RawRow readRaw(String id);
        boolean replaceRaw(String id, long expectedRevision, String payloadJson);
        boolean deleteRaw(String id);
    }

    record RawRow(long revision, String payload) {}

    private static final ObjectMapper JSON = DynamoStore.JSON;
    private static final String META_KEY = "PILOT#META";
    private static final String VOLS_KEY = "PILOT#VOLS";
    private static final String INDEX_KEY = "PILOT#INDEX";
    private static final String PICKUP_PREFIX = "PILOT#PICKUP#";
    private static final String SHIFT_PREFIX = "PILOT#SHIFT#";
    private static final String SESSION_PREFIX = "PILOT#SESSION#";
    private static final long SESSION_TTL_MS = 24L * 60 * 60_000L;
    private static final long APPROACHING_CUTOFF_MINUTES = 10L;
    private static final List<String> SHIFT_CATEGORIES = List.of("Tutoring", "Elderly Visits", "Community Clean-up");

    @JsonIgnoreProperties(ignoreUnknown = true)
    record WorkspaceMeta(boolean initialized, String workspaceName, String coordSalt, String coordHash) {
        static WorkspaceMeta empty() { return new WorkspaceMeta(false, null, null, null); }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PilotVolunteer(String id, String name, String area, int travelMinutes, boolean available, String pinSalt, String pinHash) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record VolunteersDoc(int nextSeq, List<PilotVolunteer> volunteers) {
        VolunteersDoc { volunteers = volunteers == null ? List.of() : List.copyOf(volunteers); }
        static VolunteersDoc empty() { return new VolunteersDoc(1, List.of()); }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record IndexDoc(int nextPickupSeq, int nextShiftSeq, List<String> pickupIds, List<String> shiftIds) {
        IndexDoc {
            pickupIds = pickupIds == null ? List.of() : List.copyOf(pickupIds);
            shiftIds = shiftIds == null ? List.of() : List.copyOf(shiftIds);
        }
        static IndexDoc empty() { return new IndexDoc(1, 1, List.of(), List.of()); }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PilotSession(String role, String volunteerId, long createdAt, long expiresAt) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PilotEvent(String type, String actorLabel, long at, String detail) {}

    enum Status { OPEN, AWAITING_ACCEPTANCE, CLAIMED, CHECKED_IN, NO_SHOW, COMPLETED }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PilotPickup(
        String id,
        String category,
        String itemName,
        int quantity,
        String unit,
        String neededBy,
        String pickupAddress,
        String areaHint,
        String handoffInstructions,
        Double latitude,
        Double longitude,
        Status status,
        String offerVolunteerId,
        String assignedVolunteerId,
        int offerMinutes,
        int checkInMinutes,
        long cutoffAt,
        long deadline,
        long offerExpiresAt,
        String activeHash,
        String revokedHash,
        String offerOutcome,
        String offerOutcomeReason,
        long completedAt,
        List<PilotEvent> events
    ) {
        PilotPickup { events = events == null ? List.of() : List.copyOf(events); }

        boolean checkInExpired(long now) { return status == Status.CLAIMED && now >= deadline; }
        boolean offerExpired(long now) { return status == Status.AWAITING_ACCEPTANCE && now >= offerExpiresAt; }
        boolean hasActiveOffer(long now) { return status == Status.AWAITING_ACCEPTANCE && now < offerExpiresAt; }

        PilotPickup withUpdate(Status nextStatus, String nextOfferVol, String nextAssignedVol,
                               long nextCutoffAt, long nextDeadline, long nextOfferExpires,
                               String nextActiveHash, String nextRevokedHash,
                               String nextOfferOutcome, String nextOfferReason,
                               long nextCompletedAt, PilotEvent event) {
            var log = new ArrayList<>(events);
            if (event != null) log.add(event);
            return new PilotPickup(
                id, category, itemName, quantity, unit, neededBy, pickupAddress, areaHint, handoffInstructions, latitude, longitude,
                nextStatus, nextOfferVol, nextAssignedVol, offerMinutes, checkInMinutes,
                nextCutoffAt, nextDeadline, nextOfferExpires, nextActiveHash, nextRevokedHash,
                nextOfferOutcome, nextOfferReason, nextCompletedAt, log
            );
        }

        PilotPickup appendEvent(PilotEvent extra) {
            if (extra == null) return this;
            var log = new ArrayList<>(events);
            log.add(extra);
            return new PilotPickup(
                id, category, itemName, quantity, unit, neededBy, pickupAddress, areaHint, handoffInstructions, latitude, longitude,
                status, offerVolunteerId, assignedVolunteerId, offerMinutes, checkInMinutes,
                cutoffAt, deadline, offerExpiresAt, activeHash, revokedHash,
                offerOutcome, offerOutcomeReason, completedAt, log
            );
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PilotShift(
        String id,
        String category,
        String title,
        String scheduledTime,
        String location,
        Workflow.Status status,
        String volunteerId,
        String volunteerName,
        List<PilotEvent> events
    ) {
        PilotShift { events = events == null ? List.of() : List.copyOf(events); }
        PilotShift withUpdate(Workflow.Status nextStatus, String nextVolId, String nextVolName, PilotEvent ev) {
            var log = new ArrayList<>(events);
            if (ev != null) log.add(ev);
            return new PilotShift(id, category, title, scheduledTime, location, nextStatus, nextVolId, nextVolName, log);
        }
    }

    record Reply(int code, Map<String, Object> body, String csvBody) {
        static Reply json(int code, Map<String, Object> body) { return new Reply(code, body, null); }
        static Reply err(int code, String outcome, String message) {
            var m = new LinkedHashMap<String, Object>();
            m.put("outcome", outcome);
            if (message != null) m.put("message", message);
            return new Reply(code, m, null);
        }
    }

    private final RawStore store;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    PilotService(RawStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    private <T> T readDoc(String key, Class<T> type, T fallback) {
        var row = store.readRaw(key);
        if (row.payload() == null) return fallback;
        try { return JSON.readValue(row.payload(), type); }
        catch (Exception e) { throw new IllegalStateException("Corrupt pilot row: " + key, e); }
    }

    private String toJson(Object obj) {
        try { return JSON.writeValueAsString(obj); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    private String randomHex(int bytes) {
        var b = new byte[bytes];
        random.nextBytes(b);
        return HexFormat.of().withUpperCase().formatHex(b);
    }

    private String randomPin() {
        final String alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
        var sb = new StringBuilder(6);
        for (int i = 0; i < 6; i++) sb.append(alphabet.charAt(random.nextInt(alphabet.length())));
        return sb.toString();
    }

    static String sha256(String raw) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static boolean secureEqualsHex(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.US_ASCII), b.getBytes(StandardCharsets.US_ASCII));
    }

    private static String cleanText(String raw, int maxLen) {
        if (raw == null) return "";
        String t = raw.trim().replaceAll("\\s+", " ");
        return t.length() > maxLen ? t.substring(0, maxLen) : t;
    }

    Reply status() {
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        var m = new LinkedHashMap<String, Object>();
        m.put("outcome", "PILOT_STATUS");
        m.put("initialized", meta.initialized());
        m.put("workspaceName", meta.initialized() ? meta.workspaceName() : null);
        m.put("categories", Workflow.CATEGORIES);
        m.put("shiftCategories", SHIFT_CATEGORIES);
        m.put("approachingCutoffMinutes", APPROACHING_CUTOFF_MINUTES);
        return Reply.json(200, m);
    }

    Reply setup(String workspaceName, String passcode) {
        String name = cleanText(workspaceName, 60);
        if (name.length() < 2) return Reply.err(400, "INVALID_WORKSPACE_NAME", "Enter an organization or hub name (2+ chars).");
        String pin = passcode == null ? "" : passcode.trim();
        if (pin.length() < 4 || pin.length() > 64) return Reply.err(400, "INVALID_PASSCODE", "Coordinator passcode must be 4-64 characters.");

        for (int retry = 0; retry < 4; retry++) {
            var row = store.readRaw(META_KEY);
            if (row.payload() != null) {
                var existing = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
                if (existing.initialized()) return Reply.err(409, "ALREADY_INITIALIZED", "Pilot workspace is already initialized.");
            }
            String salt = randomHex(8);
            var meta = new WorkspaceMeta(true, name, salt, sha256(salt + ":" + pin));
            if (store.replaceRaw(META_KEY, row.revision(), toJson(meta))) {
                String token = issueSession("COORDINATOR", null);
                var body = new LinkedHashMap<String, Object>();
                body.put("outcome", "WORKSPACE_CREATED");
                body.put("role", "COORDINATOR");
                body.put("token", token);
                body.put("workspaceName", name);
                return Reply.json(201, body);
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Concurrent setup detected.");
    }

    Reply authCoordinator(String passcode) {
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        if (!meta.initialized()) return Reply.err(404, "NOT_INITIALIZED", "Initialize pilot workspace first.");
        String pin = passcode == null ? "" : passcode.trim();
        if (!secureEqualsHex(meta.coordHash(), sha256(meta.coordSalt() + ":" + pin))) {
            return Reply.err(401, "INVALID_CREDENTIALS", "Incorrect coordinator passcode.");
        }
        String token = issueSession("COORDINATOR", null);
        return Reply.json(200, Map.of(
            "outcome", "AUTHENTICATED",
            "role", "COORDINATOR",
            "token", token,
            "workspaceName", meta.workspaceName()
        ));
    }

    Reply authVolunteer(String volunteerId, String pin) {
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        if (!meta.initialized()) return Reply.err(404, "NOT_INITIALIZED", "Pilot workspace is not initialized.");
        String normId = cleanText(volunteerId, 24).toUpperCase(Locale.ROOT);
        String normPin = pin == null ? "" : pin.trim().toUpperCase(Locale.ROOT);
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var match = vols.volunteers().stream().filter(v -> v.id().equals(normId)).findFirst().orElse(null);
        if (match == null || !secureEqualsHex(match.pinHash(), sha256(match.pinSalt() + ":" + normPin))) {
            return Reply.err(401, "INVALID_CREDENTIALS", "Incorrect volunteer ID or PIN.");
        }
        String token = issueSession("VOLUNTEER", match.id());
        return Reply.json(200, Map.of(
            "outcome", "AUTHENTICATED",
            "role", "VOLUNTEER",
            "volunteerId", match.id(),
            "displayName", match.name(),
            "token", token,
            "workspaceName", meta.workspaceName()
        ));
    }

    private String issueSession(String role, String volunteerId) {
        long now = clock.millis();
        String token = (role.equals("COORDINATOR") ? "PC-" : "PV-") + randomHex(12);
        var session = new PilotSession(role, volunteerId, now, now + SESSION_TTL_MS);
        store.replaceRaw(SESSION_PREFIX + sha256(token), 0L, toJson(session));
        return token;
    }

    private PilotSession requireSession(String token, String requiredRole) {
        if (token == null || token.isBlank()) throw new AuthError(401, "UNAUTHENTICATED", "Sign in required.");
        var row = store.readRaw(SESSION_PREFIX + sha256(token.trim()));
        if (row.payload() == null) throw new AuthError(401, "UNAUTHENTICATED", "Invalid or unknown session.");
        PilotSession session;
        try { session = JSON.readValue(row.payload(), PilotSession.class); }
        catch (Exception e) { throw new AuthError(401, "UNAUTHENTICATED", "Corrupt session."); }
        if (clock.millis() >= session.expiresAt()) throw new AuthError(401, "SESSION_EXPIRED", "Session expired. Sign in again.");
        if (requiredRole != null && !requiredRole.equals(session.role())) {
            throw new AuthError(403, "FORBIDDEN", "Action restricted to " + requiredRole.toLowerCase(Locale.ROOT) + " role.");
        }
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        if (!meta.initialized()) {
            throw new AuthError(401, "UNAUTHENTICATED", "Workspace no longer initialized.");
        }
        return session;
    }

    static final class AuthError extends RuntimeException {
        final int code; final String outcome;
        AuthError(int code, String outcome, String msg) { super(msg); this.code = code; this.outcome = outcome; }
    }

    private PilotVolunteer findVol(VolunteersDoc doc, String id) {
        if (id == null) return null;
        return doc.volunteers().stream().filter(v -> v.id().equals(id)).findFirst().orElse(null);
    }

    private String volLabel(VolunteersDoc doc, String id) {
        if (id == null || id.isBlank() || "-".equals(id)) return "Unassigned";
        var v = findVol(doc, id);
        if (v == null) return id;
        return (v.area() != null && !v.area().isBlank()) ? v.name() + " (" + v.area() + ")" : v.name();
    }

    private List<PilotPickup> loadAndMaterializePickups(VolunteersDoc vols, long now) {
        var index = readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
        var list = new ArrayList<PilotPickup>(index.pickupIds().size());
        for (String id : index.pickupIds()) {
            list.add(readAndMaterializePickup(id, vols, now));
        }
        return list;
    }

    private PilotPickup readAndMaterializePickup(String id, VolunteersDoc vols, long now) {
        String key = PICKUP_PREFIX + id;
        var row = store.readRaw(key);
        if (row.payload() == null) return null;
        PilotPickup p;
        try { p = JSON.readValue(row.payload(), PilotPickup.class); }
        catch (Exception e) { throw new IllegalStateException("Corrupt pickup: " + id, e); }
        if (p.checkInExpired(now)) {
            String missedVol = volLabel(vols, p.assignedVolunteerId());
            String reason = missedVol + " missed the check-in deadline";
            var revoked = !"-".equals(p.activeHash()) ? p.activeHash() : p.revokedHash();
            var next = p.withUpdate(
                Status.NO_SHOW, null, null, p.cutoffAt(), 0L, 0L, "-", revoked,
                "CHECKIN_MISSED", reason, 0L,
                new PilotEvent("CHECKIN_MISSED", missedVol, now, reason)
            );
            if (store.replaceRaw(key, row.revision(), toJson(next))) return next;
            return readDoc(key, PilotPickup.class, p);
        }
        if (p.offerExpired(now)) {
            String expiredVol = volLabel(vols, p.offerVolunteerId());
            String reason = expiredVol + " offer expired before response";
            var next = p.withUpdate(
                Status.NO_SHOW, p.offerVolunteerId(), null, p.cutoffAt(), 0L, 0L, "-", p.revokedHash(),
                "EXPIRED", reason, 0L,
                new PilotEvent("OFFER_EXPIRED", expiredVol, now, reason)
            );
            if (store.replaceRaw(key, row.revision(), toJson(next))) return next;
            return readDoc(key, PilotPickup.class, p);
        }
        return p;
    }

    private String conflictingPickup(List<PilotPickup> all, String targetId, String volunteerId, long now) {
        for (var other : all) {
            if (other == null || other.id().equals(targetId)) continue;
            boolean assignedActive = volunteerId.equals(other.assignedVolunteerId())
                && ((other.status() == Status.CLAIMED && now < other.deadline()) || other.status() == Status.CHECKED_IN);
            boolean offeredActive = other.hasActiveOffer(now) && volunteerId.equals(other.offerVolunteerId());
            if (assignedActive || offeredActive) return other.id();
        }
        return null;
    }

    private List<Map<String, Object>> evaluateBackups(PilotPickup target, VolunteersDoc vols, List<PilotPickup> all, long now) {
        var eligible = new ArrayList<Map<String, Object>>();
        var excluded = new ArrayList<Map<String, Object>>();
        long cutoff = target.cutoffAt();

        for (var v : vols.volunteers()) {
            String etaPrefix = "Travel estimate: " + v.travelMinutes() + " min";
            if (!v.available()) {
                excluded.add(backupRow(v, false, false, null, etaPrefix, "Volunteer marked unavailable"));
                continue;
            }
            String conflict = conflictingPickup(all, target.id(), v.id(), now);
            if (conflict != null) {
                excluded.add(backupRow(v, false, false, null, etaPrefix, "Active assignment on " + conflict));
                continue;
            }
            if (now >= cutoff) {
                excluded.add(backupRow(v, false, false, null, etaPrefix, "Pickup cutoff passed"));
                continue;
            }
            long arrivalAt = now + v.travelMinutes() * 60_000L;
            if (arrivalAt > cutoff) {
                long rem = Math.max(0L, Math.round((cutoff - now) / 60_000.0));
                excluded.add(backupRow(v, false, false, null, etaPrefix, "Cannot reach before cutoff (" + rem + " min left)"));
                continue;
            }
            int slack = (int) Math.max(0L, Math.round((cutoff - arrivalAt) / 60_000.0));
            eligible.add(backupRow(v, true, false, slack, etaPrefix + " · " + slack + " min before cutoff", null));
        }

        eligible.sort(Comparator.comparingInt(m -> (Integer) m.get("travelMinutes")));
        var out = new ArrayList<Map<String, Object>>(eligible.size() + excluded.size());
        for (int i = 0; i < eligible.size(); i++) {
            var copy = new LinkedHashMap<>(eligible.get(i));
            copy.put("recommended", i == 0);
            copy.put("rank", i + 1);
            out.add(copy);
        }
        out.addAll(excluded);
        return out;
    }

    private Map<String, Object> backupRow(PilotVolunteer v, boolean eligible, boolean recommended, Integer slack, String etaLabel, String reason) {
        var m = new LinkedHashMap<String, Object>();
        m.put("id", v.id());
        m.put("name", v.name());
        m.put("area", v.area());
        m.put("travelMinutes", v.travelMinutes());
        m.put("available", v.available());
        m.put("eligible", eligible);
        m.put("recommended", recommended);
        if (slack != null) m.put("slackMinutes", slack);
        m.put("etaLabel", etaLabel);
        if (reason != null) m.put("exclusionReason", reason);
        return m;
    }

    private Map<String, String> evaluateRisk(PilotPickup p, boolean anyEligible, long remainingMin, long now) {
        var r = new LinkedHashMap<String, String>();
        if (p.status() == Status.COMPLETED) {
            r.put("riskLevel", "COMPLETED");
            r.put("riskLabel", "Completed");
            r.put("riskReason", "Handoff verified once with immutable audit history.");
            r.put("riskNextAction", "Download code-free receipt");
            return r;
        }
        if (now >= p.cutoffAt()) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            r.put("riskReason", "Pickup cutoff has passed.");
            r.put("riskNextAction", "Extend pickup window before offering.");
            return r;
        }
        boolean unresolvedOffer = p.status() == Status.NO_SHOW && List.of("DECLINED", "EXPIRED", "REJECTED", "CHECKIN_MISSED").contains(p.offerOutcome());
        if (unresolvedOffer) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            r.put("riskReason", p.offerOutcomeReason());
            r.put("riskNextAction", anyEligible ? "Offer pickup to an eligible backup volunteer." : "Extend pickup window or register another backup.");
            return r;
        }
        if (p.status() == Status.NO_SHOW && !anyEligible) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            r.put("riskReason", "No registered volunteer can make the pickup cutoff.");
            r.put("riskNextAction", "Extend pickup window or onboard an available volunteer.");
            return r;
        }
        if (p.status() == Status.AWAITING_ACCEPTANCE) {
            r.put("riskLevel", "MEDIUM");
            r.put("riskLabel", "Medium risk");
            r.put("riskReason", "Awaiting backup response before offer expires.");
            r.put("riskNextAction", "Volunteer must accept or decline from their phone.");
            return r;
        }
        if (remainingMin <= APPROACHING_CUTOFF_MINUTES) {
            r.put("riskLevel", "MEDIUM");
            r.put("riskLabel", "Medium risk");
            r.put("riskReason", "Pickup cutoff approaching (<= " + APPROACHING_CUTOFF_MINUTES + " min threshold, " + remainingMin + " min left).");
            r.put("riskNextAction", "Complete volunteer check-in and handoff verification.");
            return r;
        }
        r.put("riskLevel", "LOW");
        r.put("riskLabel", "Low risk");
        r.put("riskReason", "On track (" + remainingMin + " min before cutoff).");
        r.put("riskNextAction", p.status() == Status.OPEN ? "Offer pickup to an eligible volunteer." : "Monitor active pickup progress.");
        return r;
    }

    private Map<String, Object> coordinatorPickupView(PilotPickup p, VolunteersDoc vols, List<PilotPickup> all, long now) {
        var options = evaluateBackups(p, vols, all, now);
        boolean anyEligible = options.stream().anyMatch(m -> Boolean.TRUE.equals(m.get("eligible")));
        long remCutoff = Math.max(0L, Math.round((p.cutoffAt() - now) / 60_000.0));
        var risk = evaluateRisk(p, anyEligible, remCutoff, now);

        var m = new LinkedHashMap<String, Object>();
        m.put("id", p.id());
        m.put("category", p.category());
        m.put("itemName", p.itemName());
        m.put("quantity", p.quantity());
        m.put("unit", p.unit());
        m.put("neededBy", p.neededBy() != null && !p.neededBy().isBlank() ? p.neededBy() : null);
        m.put("pickupAddress", p.pickupAddress());
        m.put("areaHint", p.areaHint());
        m.put("handoffInstructions", p.handoffInstructions());
        Coordinates.putView(m, p.latitude(), p.longitude(), true);
        m.put("status", p.status().name());
        m.put("assignedVolunteerId", p.assignedVolunteerId());
        m.put("assignedVolunteerLabel", volLabel(vols, p.assignedVolunteerId()));
        m.put("offerVolunteerId", p.offerVolunteerId());
        m.put("offerVolunteerLabel", volLabel(vols, p.offerVolunteerId()));
        m.put("offerMinutes", p.offerMinutes());
        m.put("checkInMinutes", p.checkInMinutes());
        m.put("cutoffAt", p.cutoffAt());
        m.put("cutoffRemainingMinutes", remCutoff);
        m.put("deadline", p.deadline());
        m.put("offerExpiresAt", p.offerExpiresAt());
        m.put("offerOutcome", p.offerOutcome());
        m.put("offerOutcomeReason", p.offerOutcomeReason());
        m.put("completionCount", p.status() == Status.COMPLETED ? 1 : 0);
        m.put("completedAt", p.completedAt());
        m.put("hasEligibleBackup", anyEligible);
        m.put("backupOptions", options);
        m.putAll(risk);
        m.put("serverTime", now);
        m.put("events", eventList(p.events()));
        return m;
    }

    private Map<String, Object> volunteerPickupView(PilotPickup p, String volId, long now) {
        boolean isHolder = volId.equals(p.assignedVolunteerId())
            && (p.status() == Status.CLAIMED || p.status() == Status.CHECKED_IN);
        long remCutoff = Math.max(0L, Math.round((p.cutoffAt() - now) / 60_000.0));
        var risk = evaluateRisk(p, false, remCutoff, now);

        var m = new LinkedHashMap<String, Object>();
        m.put("id", p.id());
        m.put("category", p.category());
        m.put("itemName", p.itemName());
        m.put("quantity", p.quantity());
        m.put("unit", p.unit());
        m.put("neededBy", p.neededBy() != null && !p.neededBy().isBlank() ? p.neededBy() : null);
        m.put("areaHint", p.areaHint());
        m.put("addressVisible", isHolder);
        // Strict need-to-know: exact street address and handoff instructions only revealed while actively assigned.
        m.put("pickupAddress", isHolder ? p.pickupAddress() : null);
        m.put("handoffInstructions", isHolder ? p.handoffInstructions() : null);
        // Same need-to-know gate as the address: exact pin only while assigned,
        // otherwise an approximate grid point for the map's area circle.
        Coordinates.putView(m, p.latitude(), p.longitude(), isHolder);
        m.put("status", p.status().name());
        m.put("cutoffAt", p.cutoffAt());
        m.put("cutoffRemainingMinutes", remCutoff);
        m.put("deadline", p.deadline());
        m.put("offerExpiresAt", p.offerExpiresAt());
        m.put("riskLevel", risk.get("riskLevel"));
        m.put("riskLabel", risk.get("riskLabel"));
        m.put("riskReason", risk.get("riskReason"));
        m.put("serverTime", now);
        return m;
    }

    private static List<Map<String, Object>> eventList(List<PilotEvent> events) {
        var list = new ArrayList<Map<String, Object>>(events.size());
        for (var e : events) {
            var ev = new LinkedHashMap<String, Object>();
            ev.put("type", e.type());
            ev.put("actorLabel", e.actorLabel());
            ev.put("at", e.at());
            if (e.detail() != null) ev.put("detail", e.detail());
            list.add(ev);
        }
        return list;
    }

    private Map<String, Object> shiftView(PilotShift s) {
        var m = new LinkedHashMap<String, Object>();
        m.put("shiftId", s.id());
        m.put("category", s.category());
        m.put("title", s.title());
        m.put("scheduledTime", s.scheduledTime());
        m.put("location", s.location());
        m.put("status", s.status().name());
        m.put("volunteerId", s.volunteerId());
        m.put("volunteerLabel", s.volunteerName() != null ? s.volunteerName() : "Open shift");
        m.put("events", eventList(s.events()));
        return m;
    }

    Reply coordinatorDashboard(String token) {
        requireSession(token, "COORDINATOR");
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        long now = clock.millis();
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var pickups = loadAndMaterializePickups(vols, now);
        var index = readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());

        var pickupViews = new ArrayList<Map<String, Object>>(pickups.size());
        for (var p : pickups) {
            if (p != null) pickupViews.add(coordinatorPickupView(p, vols, pickups, now));
        }

        var volViews = new ArrayList<Map<String, Object>>(vols.volunteers().size());
        for (var v : vols.volunteers()) {
            var vm = new LinkedHashMap<String, Object>();
            vm.put("id", v.id());
            vm.put("name", v.name());
            vm.put("area", v.area());
            vm.put("travelMinutes", v.travelMinutes());
            vm.put("available", v.available());
            volViews.add(vm);
        }

        var shiftViews = new ArrayList<Map<String, Object>>(index.shiftIds().size());
        for (String sid : index.shiftIds()) {
            var sh = readDoc(SHIFT_PREFIX + sid, PilotShift.class, null);
            if (sh != null) shiftViews.add(shiftView(sh));
        }

        var out = new LinkedHashMap<String, Object>();
        out.put("outcome", "PILOT_DASHBOARD");
        out.put("serverTime", now);
        out.put("workspaceName", meta.workspaceName());
        out.put("categories", Workflow.CATEGORIES);
        out.put("shiftCategories", SHIFT_CATEGORIES);
        out.put("volunteers", volViews);
        out.put("pickups", pickupViews);
        out.put("shifts", shiftViews);
        return Reply.json(200, out);
    }

    Reply createVolunteer(String token, String name, String area, Integer travelMinutes) {
        requireSession(token, "COORDINATOR");
        String normName = cleanText(name, 60);
        if (normName.length() < 2) return Reply.err(400, "INVALID_VOLUNTEER_NAME", "Enter a volunteer display name (2+ chars).");
        String normArea = cleanText(area, 40);
        if (travelMinutes == null || travelMinutes < 1 || travelMinutes > 180) {
            return Reply.err(400, "INVALID_TRAVEL_MINUTES", "Travel estimate must be between 1 and 180 minutes.");
        }

        for (int retry = 0; retry < 8; retry++) {
            var row = store.readRaw(VOLS_KEY);
            var doc = row.payload() == null ? VolunteersDoc.empty() : readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
            String id = String.format("VOL-%03d", doc.nextSeq());
            String pin = randomPin();
            String salt = randomHex(6);
            var vol = new PilotVolunteer(id, normName, normArea, travelMinutes, true, salt, sha256(salt + ":" + pin));
            var list = new ArrayList<>(doc.volunteers());
            list.add(vol);
            var nextDoc = new VolunteersDoc(doc.nextSeq() + 1, list);
            if (store.replaceRaw(VOLS_KEY, row.revision(), toJson(nextDoc))) {
                return Reply.json(201, Map.of(
                    "outcome", "VOLUNTEER_CREATED",
                    "volunteerId", id,
                    "volunteerPin", pin,
                    "volunteer", Map.of("id", id, "name", normName, "area", normArea, "travelMinutes", travelMinutes, "available", true)
                ));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply setCoordinatorVolunteerAvailability(String token, String volunteerId, boolean available) {
        requireSession(token, "COORDINATOR");
        return updateVolunteerAvailability(volunteerId, available);
    }

    Reply setSelfVolunteerAvailability(String token, boolean available) {
        var session = requireSession(token, "VOLUNTEER");
        return updateVolunteerAvailability(session.volunteerId(), available);
    }

    private Reply updateVolunteerAvailability(String volunteerId, boolean available) {
        for (int retry = 0; retry < 8; retry++) {
            var row = store.readRaw(VOLS_KEY);
            if (row.payload() == null) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer not found.");
            var doc = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
            boolean found = false;
            var nextList = new ArrayList<PilotVolunteer>(doc.volunteers().size());
            for (var v : doc.volunteers()) {
                if (v.id().equals(volunteerId)) {
                    found = true;
                    nextList.add(new PilotVolunteer(v.id(), v.name(), v.area(), v.travelMinutes(), available, v.pinSalt(), v.pinHash()));
                } else {
                    nextList.add(v);
                }
            }
            if (!found) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer not found.");
            var nextDoc = new VolunteersDoc(doc.nextSeq(), nextList);
            if (store.replaceRaw(VOLS_KEY, row.revision(), toJson(nextDoc))) {
                return Reply.json(200, Map.of("outcome", "AVAILABILITY_UPDATED", "volunteerId", volunteerId, "available", available));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply createPickup(String token, String category, String itemName, Integer quantity, String unit,
                       String neededBy, String pickupAddress, String areaHint, String handoffInstructions,
                       Integer offerMinutes, Integer checkInMinutes, Integer cutoffMinutes) {
        return createPickup(token, category, itemName, quantity, unit, neededBy, pickupAddress, areaHint,
            handoffInstructions, offerMinutes, checkInMinutes, cutoffMinutes, null, null);
    }

    Reply createPickup(String token, String category, String itemName, Integer quantity, String unit,
                       String neededBy, String pickupAddress, String areaHint, String handoffInstructions,
                       Integer offerMinutes, Integer checkInMinutes, Integer cutoffMinutes,
                       Double latitude, Double longitude) {
        requireSession(token, "COORDINATOR");
        String cat = cleanText(category, 40);
        if (!Workflow.CATEGORIES.contains(cat)) return Reply.err(400, "INVALID_CATEGORY", "Select one of the 8 aid categories.");
        String item = cleanText(itemName, 80);
        if (item.isEmpty()) return Reply.err(400, "INVALID_ITEM_NAME", "Enter an item name.");
        if (quantity == null || quantity < 1 || quantity > 10000) return Reply.err(400, "INVALID_QUANTITY", "Quantity must be 1-10,000.");
        String normUnit = cleanText(unit, 40);
        if (normUnit.isEmpty()) return Reply.err(400, "INVALID_UNIT", "Enter a unit.");
        String address = cleanText(pickupAddress, 120);
        if (address.isEmpty()) return Reply.err(400, "INVALID_PICKUP_LOCATION", "Enter the pickup address.");
        String instructions = cleanText(handoffInstructions, 200);
        if (instructions.isEmpty()) return Reply.err(400, "INVALID_HANDOFF_INSTRUCTIONS", "Enter handoff instructions.");
        String area = cleanText(areaHint, 60);
        if (area.isEmpty()) area = "Local pickup area";
        String recipient = cleanText(neededBy, 80);
        int offerMin = offerMinutes == null ? 15 : offerMinutes;
        int checkInMin = checkInMinutes == null ? 15 : checkInMinutes;
        int cutoffMin = cutoffMinutes == null ? 60 : cutoffMinutes;
        if (offerMin < 1 || offerMin > 240) return Reply.err(400, "INVALID_OFFER_MINUTES", "Offer window must be 1-240 min.");
        if (checkInMin < 1 || checkInMin > 240) return Reply.err(400, "INVALID_CHECKIN_MINUTES", "Check-in window must be 1-240 min.");
        if (cutoffMin < 1 || cutoffMin > 720) return Reply.err(400, "INVALID_CUTOFF_MINUTES", "Pickup cutoff must be 1-720 min.");
        if (!Coordinates.isValidPair(latitude, longitude)) {
            return Reply.err(400, "INVALID_COORDINATES", "Latitude must be -90..90 and longitude -180..180 (send both or neither).");
        }

        long now = clock.millis();
        for (int retry = 0; retry < 8; retry++) {
            var idxRow = store.readRaw(INDEX_KEY);
            var idx = idxRow.payload() == null ? IndexDoc.empty() : readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
            String id = String.format("PICKUP-%03d", idx.nextPickupSeq() + retry);
            String key = PICKUP_PREFIX + id;
            if (store.readRaw(key).payload() != null) continue;

            var pickup = new PilotPickup(
                id, cat, item, quantity, normUnit, recipient.isEmpty() ? null : recipient,
                address, area, instructions, latitude, longitude, Status.OPEN, null, null,
                offerMin, checkInMin, now + cutoffMin * 60_000L, 0L, 0L, "-", "-", null, null, 0L,
                List.of(new PilotEvent("PICKUP_CREATED", "Coordinator", now, "Window: " + cutoffMin + "m cutoff · " + checkInMin + "m check-in"))
            );
            if (!store.replaceRaw(key, 0L, toJson(pickup))) continue;
            var ids = new ArrayList<>(idx.pickupIds());
            ids.add(id);
            var nextIdx = new IndexDoc(idx.nextPickupSeq() + 1 + retry, idx.nextShiftSeq(), ids, idx.shiftIds());
            if (store.replaceRaw(INDEX_KEY, idxRow.revision(), toJson(nextIdx))) {
                var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
                return Reply.json(201, Map.of("outcome", "PICKUP_CREATED", "pickup", coordinatorPickupView(pickup, vols, List.of(pickup), now)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorOffer(String token, String pickupId, String volunteerId) {
        requireSession(token, "COORDINATOR");
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var targetVol = findVol(vols, cleanText(volunteerId, 24).toUpperCase(Locale.ROOT));
        if (targetVol == null) return Reply.err(400, "INVALID_VOLUNTEER", "Select a registered volunteer.");

        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            var pickup = readAndMaterializePickup(pickupId, vols, now);
            if (pickup == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");
            var row = store.readRaw(PICKUP_PREFIX + pickupId);

            if (pickup.status() != Status.OPEN && pickup.status() != Status.NO_SHOW) {
                return Reply.err(409, "OFFER_NOT_ALLOWED", "Pickup cannot be offered in state " + pickup.status());
            }
            if (!targetVol.available()) {
                return auditPickupRejection(pickup, row.revision(), now, volLabel(vols, targetVol.id()), 409, "VOLUNTEER_UNAVAILABLE", "Volunteer marked unavailable", false, pickup.offerOutcome(), pickup.offerOutcomeReason());
            }
            var all = loadAndMaterializePickups(vols, now);
            String conflict = conflictingPickup(all, pickupId, targetVol.id(), now);
            if (conflict != null) {
                return auditPickupRejection(pickup, row.revision(), now, volLabel(vols, targetVol.id()), 409, "BACKUP_CONFLICT", "Volunteer already holds active pickup " + conflict, false, pickup.offerOutcome(), pickup.offerOutcomeReason());
            }
            if (now >= pickup.cutoffAt()) {
                return auditPickupRejection(pickup, row.revision(), now, volLabel(vols, targetVol.id()), 409, "PICKUP_CUTOFF_PASSED", "Pickup cutoff already passed", false, pickup.offerOutcome(), pickup.offerOutcomeReason());
            }
            if (now + targetVol.travelMinutes() * 60_000L > pickup.cutoffAt()) {
                return auditPickupRejection(pickup, row.revision(), now, volLabel(vols, targetVol.id()), 409, "CANNOT_MAKE_CUTOFF", targetVol.name() + " cannot reach before cutoff", false, pickup.offerOutcome(), pickup.offerOutcomeReason());
            }

            String revoked = !"-".equals(pickup.activeHash()) ? pickup.activeHash() : pickup.revokedHash();
            long expiresAt = now + pickup.offerMinutes() * 60_000L;
            var next = pickup.withUpdate(
                Status.AWAITING_ACCEPTANCE, targetVol.id(), null,
                pickup.cutoffAt(), 0L, expiresAt, "-", revoked, null, null, 0L,
                new PilotEvent("OFFER_CREATED", volLabel(vols, targetVol.id()), now,
                    "Offered pickup (" + pickup.offerMinutes() + "m expiry)" + (!"-".equals(revoked) ? "; prior code revoked" : ""))
            );
            if (store.replaceRaw(PICKUP_PREFIX + pickupId, row.revision(), toJson(next))) {
                return Reply.json(200, Map.of("outcome", "OFFER_CREATED", "pickup", coordinatorPickupView(next, vols, all, now)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorExtendWindow(String token, String pickupId, Integer minutes) {
        requireSession(token, "COORDINATOR");
        int ext = (minutes == null || minutes < 1 || minutes > 240) ? 15 : minutes;
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            var pickup = readAndMaterializePickup(pickupId, vols, now);
            if (pickup == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");
            if (pickup.status() == Status.COMPLETED) return Reply.err(409, "ALREADY_COMPLETED", "Completed pickup cannot be extended.");
            var row = store.readRaw(PICKUP_PREFIX + pickupId);
            long nextCutoff = Math.max(now, pickup.cutoffAt()) + ext * 60_000L;
            var next = pickup.withUpdate(
                pickup.status(), pickup.offerVolunteerId(), pickup.assignedVolunteerId(),
                nextCutoff, pickup.deadline(), pickup.offerExpiresAt(),
                pickup.activeHash(), pickup.revokedHash(), pickup.offerOutcome(), pickup.offerOutcomeReason(), 0L,
                new PilotEvent("WINDOW_EXTENDED", "Coordinator", now, "Extended cutoff by +" + ext + " min")
            );
            if (store.replaceRaw(PICKUP_PREFIX + pickupId, row.revision(), toJson(next))) {
                var all = loadAndMaterializePickups(vols, now);
                return Reply.json(200, Map.of("outcome", "WINDOW_EXTENDED", "pickup", coordinatorPickupView(next, vols, all, now)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorVerifyHandoff(String token, String pickupId, String code) {
        requireSession(token, "COORDINATOR");
        if (code == null || code.trim().isEmpty()) return Reply.err(400, "INVALID_CODE_FORMAT", "Enter the volunteer's pickup code.");
        String normCode = code.trim().toUpperCase(Locale.ROOT);
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());

        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            var pickup = readAndMaterializePickup(pickupId, vols, now);
            if (pickup == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");
            var row = store.readRaw(PICKUP_PREFIX + pickupId);

            if (!"-".equals(pickup.revokedHash()) && secureEqualsHex(pickup.revokedHash(), sha256(normCode))) {
                return auditPickupRejection(pickup, row.revision(), now, "Coordinator", 409, "STALE_CODE", "Attempted handoff with revoked code", false, pickup.offerOutcome(), pickup.offerOutcomeReason());
            }
            if (pickup.status() == Status.COMPLETED) {
                return Reply.err(409, "ALREADY_COMPLETED", "Pickup has already been completed.");
            }
            if (pickup.status() != Status.CHECKED_IN) {
                return Reply.err(409, "VOLUNTEER_NOT_CHECKED_IN", "Volunteer must check in before final handoff.");
            }
            if (!secureEqualsHex(pickup.activeHash(), sha256(normCode))) {
                return Reply.err(403, "WRONG_CODE", "Code does not match active volunteer.");
            }
            String holderLabel = volLabel(vols, pickup.assignedVolunteerId());
            var next = pickup.withUpdate(
                Status.COMPLETED, null, pickup.assignedVolunteerId(),
                pickup.cutoffAt(), 0L, 0L, "-", pickup.revokedHash(), null, null, now,
                new PilotEvent("COMPLETED", holderLabel, now, "Handoff verified once by coordinator")
            );
            if (store.replaceRaw(PICKUP_PREFIX + pickupId, row.revision(), toJson(next))) {
                var all = loadAndMaterializePickups(vols, now);
                return Reply.json(200, Map.of("outcome", "COMPLETED", "pickup", coordinatorPickupView(next, vols, all, now)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply volunteerMe(String token) {
        var session = requireSession(token, "VOLUNTEER");
        long now = clock.millis();
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var me = findVol(vols, session.volunteerId());
        if (me == null) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer account not found.");

        var all = loadAndMaterializePickups(vols, now);
        var myPickups = new ArrayList<Map<String, Object>>();
        for (var p : all) {
            if (p == null) continue;
            if (me.id().equals(p.offerVolunteerId()) || me.id().equals(p.assignedVolunteerId())) {
                myPickups.add(volunteerPickupView(p, me.id(), now));
            }
        }

        var index = readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
        var myShifts = new ArrayList<Map<String, Object>>();
        for (String sid : index.shiftIds()) {
            var sh = readDoc(SHIFT_PREFIX + sid, PilotShift.class, null);
            if (sh == null) continue;
            if ((sh.status() == Workflow.Status.OPEN && sh.volunteerId() == null) || me.id().equals(sh.volunteerId())) {
                myShifts.add(shiftView(sh));
            }
        }

        return Reply.json(200, Map.of(
            "outcome", "VOLUNTEER_VIEW",
            "serverTime", now,
            "volunteer", Map.of("id", me.id(), "name", me.name(), "area", me.area(), "travelMinutes", me.travelMinutes(), "available", me.available()),
            "pickups", myPickups,
            "shifts", myShifts
        ));
    }

    Reply volunteerRespondOffer(String token, String pickupId, boolean accept) {
        var session = requireSession(token, "VOLUNTEER");
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var me = findVol(vols, session.volunteerId());
        if (me == null) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer not found.");

        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            String key = PICKUP_PREFIX + pickupId;
            var raw = store.readRaw(key);
            if (raw.payload() == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");
            var pickup = readDoc(key, PilotPickup.class, null);
            if (pickup == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");

            if (pickup.status() == Status.COMPLETED) return Reply.err(409, "ALREADY_COMPLETED", "Pickup already completed.");
            if (pickup.status() == Status.CLAIMED && me.id().equals(pickup.assignedVolunteerId()) && now < pickup.deadline()) {
                return Reply.err(409, "OFFER_ALREADY_ACCEPTED", "Already accepted.");
            }
            if (pickup.offerExpired(now)) {
                readAndMaterializePickup(pickupId, vols, now);
                return Reply.err(409, "OFFER_EXPIRED", "Offer expired before response.");
            }
            if (pickup.status() == Status.NO_SHOW && "EXPIRED".equals(pickup.offerOutcome())) {
                return Reply.err(409, "OFFER_EXPIRED", "Offer expired before response.");
            }
            if (pickup.status() != Status.AWAITING_ACCEPTANCE || !me.id().equals(pickup.offerVolunteerId())) {
                return Reply.err(403, "FORBIDDEN", "This offer is not assigned to you.");
            }

            if (!accept) {
                String reason = volLabel(vols, me.id()) + " declined the offer";
                var declined = pickup.withUpdate(
                    Status.NO_SHOW, me.id(), null, pickup.cutoffAt(), 0L, 0L, "-", pickup.revokedHash(),
                    "DECLINED", reason, 0L, new PilotEvent("OFFER_DECLINED", volLabel(vols, me.id()), now, reason)
                );
                if (store.replaceRaw(key, raw.revision(), toJson(declined))) {
                    return Reply.json(200, Map.of("outcome", "OFFER_DECLINED", "pickup", volunteerPickupView(declined, me.id(), now)));
                }
                continue;
            }

            if (!me.available()) {
                String reason = me.name() + " is marked unavailable";
                return auditPickupRejection(pickup, raw.revision(), now, me.name(), 409, "VOLUNTEER_UNAVAILABLE", reason, true, "REJECTED", reason);
            }
            var all = loadAndMaterializePickups(vols, now);
            String conflict = conflictingPickup(all, pickupId, me.id(), now);
            if (conflict != null) {
                String reason = me.name() + " holds active pickup " + conflict;
                return auditPickupRejection(pickup, raw.revision(), now, me.name(), 409, "BACKUP_CONFLICT", reason, true, "REJECTED", reason);
            }
            if (now >= pickup.cutoffAt()) {
                String reason = "Pickup cutoff passed before acceptance";
                return auditPickupRejection(pickup, raw.revision(), now, me.name(), 409, "PICKUP_CUTOFF_PASSED", reason, true, "REJECTED", reason);
            }
            if (now + me.travelMinutes() * 60_000L > pickup.cutoffAt()) {
                String reason = me.name() + " can no longer make the pickup cutoff";
                return auditPickupRejection(pickup, raw.revision(), now, me.name(), 409, "CANNOT_MAKE_CUTOFF", reason, true, "REJECTED", reason);
            }

            String issued = "P-" + randomHex(4);
            long deadline = now + pickup.checkInMinutes() * 60_000L;
            var accepted = pickup.withUpdate(
                Status.CLAIMED, null, me.id(), pickup.cutoffAt(), deadline, 0L,
                sha256(issued), pickup.revokedHash(), null, null, 0L,
                new PilotEvent("OFFER_ACCEPTED", volLabel(vols, me.id()), now, "Volunteer accepted; check-in due in " + pickup.checkInMinutes() + "m")
            ).appendEvent(new PilotEvent(
                "ADDRESS_REVEALED", volLabel(vols, me.id()), now, "Exact address, coordinates & handoff instructions unlocked for assigned volunteer"
            ));
            if (store.replaceRaw(key, raw.revision(), toJson(accepted))) {
                return Reply.json(200, Map.of(
                    "outcome", "OFFER_ACCEPTED",
                    "pickupCode", issued,
                    "pickup", volunteerPickupView(accepted, me.id(), now)
                ));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply volunteerCheckIn(String token, String pickupId) {
        var session = requireSession(token, "VOLUNTEER");
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            var pickup = readAndMaterializePickup(pickupId, vols, now);
            if (pickup == null) return Reply.err(404, "UNKNOWN_PICKUP", "Pickup not found.");
            if (!session.volunteerId().equals(pickup.assignedVolunteerId())) {
                if ("CHECKIN_MISSED".equals(pickup.offerOutcome())) {
                    return Reply.err(409, "CHECK_IN_DEADLINE_PASSED", "Your check-in deadline passed.");
                }
                return Reply.err(403, "FORBIDDEN", "Pickup is not assigned to you.");
            }
            if (pickup.status() == Status.CHECKED_IN) {
                return Reply.json(200, Map.of("outcome", "CHECKED_IN", "pickup", volunteerPickupView(pickup, session.volunteerId(), now)));
            }
            if (pickup.status() != Status.CLAIMED) {
                return Reply.err(409, "CHECK_IN_NOT_AVAILABLE", "Cannot check in for pickup in state " + pickup.status());
            }
            var row = store.readRaw(PICKUP_PREFIX + pickupId);
            var next = pickup.withUpdate(
                Status.CHECKED_IN, null, pickup.assignedVolunteerId(),
                pickup.cutoffAt(), 0L, 0L, pickup.activeHash(), pickup.revokedHash(), null, null, 0L,
                new PilotEvent("CHECKED_IN", volLabel(vols, session.volunteerId()), now, "Volunteer checked in from phone")
            );
            if (store.replaceRaw(PICKUP_PREFIX + pickupId, row.revision(), toJson(next))) {
                return Reply.json(200, Map.of("outcome", "CHECKED_IN", "pickup", volunteerPickupView(next, session.volunteerId(), now)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorCreateShift(String token, String category, String title, String scheduledTime, String location, String volunteerId) {
        requireSession(token, "COORDINATOR");
        String cat = cleanText(category, 40);
        if (!SHIFT_CATEGORIES.contains(cat)) return Reply.err(400, "INVALID_SHIFT_CATEGORY", "Choose Tutoring, Elderly Visits, or Community Clean-up.");
        String normTitle = cleanText(title, 80);
        String normTime = cleanText(scheduledTime, 60);
        String normLoc = cleanText(location, 80);
        if (normTitle.isEmpty() || normTime.isEmpty() || normLoc.isEmpty()) {
            return Reply.err(400, "INVALID_SHIFT_FIELDS", "Enter title, scheduled time, and location.");
        }
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        String normVol = cleanText(volunteerId, 24).toUpperCase(Locale.ROOT);
        PilotVolunteer vol = normVol.isEmpty() ? null : findVol(vols, normVol);
        if (!normVol.isEmpty() && vol == null) return Reply.err(400, "INVALID_VOLUNTEER", "Volunteer not found.");

        long now = clock.millis();
        for (int retry = 0; retry < 8; retry++) {
            var idxRow = store.readRaw(INDEX_KEY);
            var idx = idxRow.payload() == null ? IndexDoc.empty() : readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
            String sid = String.format("PSHIFT-%03d", idx.nextShiftSeq() + retry);
            if (store.readRaw(SHIFT_PREFIX + sid).payload() != null) continue;
            var shift = new PilotShift(
                sid, cat, normTitle, normTime, normLoc, Workflow.Status.OPEN,
                vol != null ? vol.id() : null,
                vol != null ? volLabel(vols, vol.id()) : null,
                List.of(new PilotEvent("SHIFT_CREATED", "Coordinator", now, "Scheduled " + normTime))
            );
            if (!store.replaceRaw(SHIFT_PREFIX + sid, 0L, toJson(shift))) continue;
            var sIds = new ArrayList<>(idx.shiftIds());
            sIds.add(sid);
            var nextIdx = new IndexDoc(idx.nextPickupSeq(), idx.nextShiftSeq() + 1 + retry, idx.pickupIds(), sIds);
            if (store.replaceRaw(INDEX_KEY, idxRow.revision(), toJson(nextIdx))) {
                return Reply.json(201, Map.of("outcome", "SHIFT_CREATED", "shift", shiftView(shift)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply volunteerShiftAction(String token, String shiftId, String action) {
        var session = requireSession(token, "VOLUNTEER");
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        String myId = session.volunteerId();
        String myLabel = volLabel(vols, myId);
        String key = SHIFT_PREFIX + shiftId;

        for (int retry = 0; retry < 8; retry++) {
            long now = clock.millis();
            var row = store.readRaw(key);
            if (row.payload() == null) return Reply.err(404, "UNKNOWN_SHIFT", "Shift not found.");
            var s = readDoc(key, PilotShift.class, null);
            if (s == null) return Reply.err(404, "UNKNOWN_SHIFT", "Shift not found.");

            PilotShift next;
            String outcome;
            switch (action) {
                case "claim":
                    if (s.status() != Workflow.Status.OPEN) return Reply.err(409, "SHIFT_ALREADY_CLAIMED", "Shift already claimed.");
                    if (s.volunteerId() != null && !s.volunteerId().equals(myId)) return Reply.err(403, "FORBIDDEN", "Shift is assigned to another volunteer.");
                    next = s.withUpdate(Workflow.Status.CLAIMED, myId, myLabel, new PilotEvent("CLAIMED", myLabel, now, "Accepted shift on phone"));
                    outcome = "CLAIMED";
                    break;
                case "check-in":
                    if (!myId.equals(s.volunteerId())) return Reply.err(403, "FORBIDDEN", "Only the assigned volunteer can check in.");
                    if (s.status() != Workflow.Status.CLAIMED) return Reply.err(409, "SHIFT_NOT_CLAIMED", "Claim shift first.");
                    next = s.withUpdate(Workflow.Status.CHECKED_IN, myId, myLabel, new PilotEvent("CHECKED_IN", myLabel, now, "Checked in at shift location"));
                    outcome = "CHECKED_IN";
                    break;
                case "finish":
                    if (!myId.equals(s.volunteerId())) return Reply.err(403, "FORBIDDEN", "Only the assigned volunteer can finish.");
                    if (s.status() != Workflow.Status.CHECKED_IN) return Reply.err(409, "SHIFT_NOT_CHECKED_IN", "Check in before finishing shift.");
                    next = s.withUpdate(Workflow.Status.COMPLETED, myId, myLabel, new PilotEvent("FINISHED", myLabel, now, "Shift finished"));
                    outcome = "FINISHED";
                    break;
                default:
                    return Reply.err(404, "UNKNOWN_ROUTE", "Unknown shift action.");
            }
            if (store.replaceRaw(key, row.revision(), toJson(next))) {
                return Reply.json(200, Map.of("outcome", outcome, "shift", shiftView(next)));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorHistoryCsv(String token, String dateFilter) {
        requireSession(token, "COORDINATOR");
        String normalizedDate = null;
        if (dateFilter != null && !dateFilter.isBlank() && !"all".equalsIgnoreCase(dateFilter.trim())) {
            String trimmed = dateFilter.trim();
            if (!trimmed.matches("\\d{4}-\\d{2}-\\d{2}")) return Reply.err(400, "INVALID_DATE", "Use YYYY-MM-DD.");
            try { LocalDate.parse(trimmed); } catch (DateTimeParseException e) { return Reply.err(400, "INVALID_DATE", "Invalid calendar date."); }
            normalizedDate = trimmed;
        }
        long now = clock.millis();
        var vols = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
        var pickups = loadAndMaterializePickups(vols, now);
        var sb = new StringBuilder();
        // Coordinator-only export. Exact coordinates are deliberately never
        // written to CSV/share/receipt paths; the map pin stays in-app.
        sb.append("pickup_id,category,item_name,quantity,unit,pickup_address,needed_by,cutoff_utc,status,assigned_volunteer,last_recorded_utc\n");
        for (var p : pickups) {
            if (p == null) continue;
            var evs = p.events();
            String lastUtc = evs.isEmpty() ? "" : Instant.ofEpochMilli(evs.get(evs.size() - 1).at()).toString();
            if (normalizedDate != null && (lastUtc.isEmpty() || !lastUtc.startsWith(normalizedDate))) continue;
            String holder = volLabel(vols, p.assignedVolunteerId());
            sb.append(Workflow.csvEscape(p.id())).append(',')
              .append(Workflow.csvEscape(p.category())).append(',')
              .append(Workflow.csvEscape(p.itemName())).append(',')
              .append(p.quantity()).append(',')
              .append(Workflow.csvEscape(p.unit())).append(',')
              .append(Workflow.csvEscape(p.pickupAddress())).append(',')
              .append(Workflow.csvEscape(p.neededBy() != null ? p.neededBy() : "Not specified")).append(',')
              .append(Workflow.csvEscape(Instant.ofEpochMilli(p.cutoffAt()).toString())).append(',')
              .append(Workflow.csvEscape(p.status().name())).append(',')
              .append(Workflow.csvEscape(holder)).append(',')
              .append(Workflow.csvEscape(lastUtc)).append('\n');
        }
        return new Reply(200, null, sb.toString());
    }

    Reply coordinatorRemoveVolunteer(String token, String volunteerId) {
        requireSession(token, "COORDINATOR");
        String normId = cleanText(volunteerId, 24).toUpperCase(Locale.ROOT);
        long now = clock.millis();
        for (int retry = 0; retry < 8; retry++) {
            var row = store.readRaw(VOLS_KEY);
            if (row.payload() == null) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer not found.");
            var doc = readDoc(VOLS_KEY, VolunteersDoc.class, VolunteersDoc.empty());
            var target = findVol(doc, normId);
            if (target == null) return Reply.err(404, "UNKNOWN_VOLUNTEER", "Volunteer not found.");

            var pickups = loadAndMaterializePickups(doc, now);
            String conflict = conflictingPickup(pickups, null, normId, now);
            if (conflict != null) {
                return Reply.err(409, "VOLUNTEER_HAS_ACTIVE_PICKUP", target.name() + " has an active pickup (" + conflict + ").");
            }
            var index = readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
            for (String sid : index.shiftIds()) {
                var sh = readDoc(SHIFT_PREFIX + sid, PilotShift.class, null);
                if (sh != null && normId.equals(sh.volunteerId())
                    && (sh.status() == Workflow.Status.CLAIMED || sh.status() == Workflow.Status.CHECKED_IN)) {
                    return Reply.err(409, "VOLUNTEER_HAS_ACTIVE_SHIFT", target.name() + " has an active shift (" + sid + ").");
                }
            }

            var nextList = doc.volunteers().stream().filter(v -> !v.id().equals(normId)).toList();
            if (store.replaceRaw(VOLS_KEY, row.revision(), toJson(new VolunteersDoc(doc.nextSeq(), nextList)))) {
                return Reply.json(200, Map.of("outcome", "VOLUNTEER_REMOVED", "volunteerId", normId));
            }
        }
        return Reply.err(409, "BUSY_RETRY", "Please retry.");
    }

    Reply coordinatorExport(String token) {
        var dash = coordinatorDashboard(token);
        if (dash.code() != 200) return dash;
        var out = new LinkedHashMap<String, Object>(dash.body());
        out.put("outcome", "WORKSPACE_EXPORT");
        out.put("exportedAtUtc", Instant.ofEpochMilli(clock.millis()).toString());
        return Reply.json(200, out);
    }

    Reply coordinatorDeleteWorkspace(String token, String confirmPasscode) {
        requireSession(token, "COORDINATOR");
        var meta = readDoc(META_KEY, WorkspaceMeta.class, WorkspaceMeta.empty());
        if (!meta.initialized()) return Reply.err(404, "NOT_INITIALIZED", "Workspace not initialized.");
        String pass = confirmPasscode == null ? "" : confirmPasscode.trim();
        if (!secureEqualsHex(meta.coordHash(), sha256(meta.coordSalt() + ":" + pass))) {
            return Reply.err(403, "INVALID_PASSCODE", "Enter your coordinator passcode to delete the workspace.");
        }
        var idx = readDoc(INDEX_KEY, IndexDoc.class, IndexDoc.empty());
        for (String pid : idx.pickupIds()) store.deleteRaw(PICKUP_PREFIX + pid);
        for (String sid : idx.shiftIds()) store.deleteRaw(SHIFT_PREFIX + sid);
        store.deleteRaw(INDEX_KEY);
        store.deleteRaw(VOLS_KEY);
        store.deleteRaw(SESSION_PREFIX + sha256(token.trim()));
        store.deleteRaw(META_KEY);
        return Reply.json(200, Map.of("outcome", "WORKSPACE_DELETED", "initialized", false));
    }

    private Reply auditPickupRejection(PilotPickup p, long expectedRev, long now, String actorLabel,
                                       int httpStatus, String outcome, String reason,
                                       boolean moveToNoShow, String nextOutcome, String nextReason) {
        var next = p.withUpdate(
            moveToNoShow ? Status.NO_SHOW : p.status(),
            moveToNoShow ? p.offerVolunteerId() : p.offerVolunteerId(),
            moveToNoShow ? null : p.assignedVolunteerId(),
            p.cutoffAt(),
            moveToNoShow ? 0L : p.deadline(),
            moveToNoShow ? 0L : p.offerExpiresAt(),
            moveToNoShow ? "-" : p.activeHash(),
            p.revokedHash(),
            nextOutcome, nextReason, 0L,
            new PilotEvent("OFFER_REJECTED", actorLabel, now, reason)
        );
        store.replaceRaw(PICKUP_PREFIX + p.id(), expectedRev, toJson(next));
        return Reply.err(httpStatus, outcome, reason);
    }
}
