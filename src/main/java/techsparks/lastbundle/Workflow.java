package techsparks.lastbundle;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

final class Workflow {
    static final String ID = "BLANKET-001";
    static final String CATALOG_KEY = "__CATALOG__";
    static final String ROSTER_KEY = "__ROSTER__";
    static final int DEFAULT_CUTOFF_MINUTES = 14;
    static final long APPROACHING_CUTOFF_MINUTES = 10L;
    static final long EXTEND_WINDOW_MINUTES = 15L;

    static final List<String> CATEGORIES = List.of(
        "Winter Essentials",
        "Food Kits",
        "Hygiene Kits",
        "School Supplies",
        "Clothing Kits",
        "Household Essentials",
        "Baby Essentials",
        "Disaster Relief Kits"
    );

    record BundleMeta(String id, String category, String itemName, int quantity, String unit, String pickup, int defaultCutoffMinutes, String neededBy, Double latitude, Double longitude) {}
    record BackupVolunteer(String id, String label, int demoEtaMinutes, boolean available) {}

    static final List<BundleMeta> BUNDLES = List.of(
        new BundleMeta("BLANKET-001", "Winter Essentials", "Blanket Bundle", 12, "blankets", "Winter Drive Desk", 14, null, 13.0827, 80.2707),
        new BundleMeta("BLANKET-002", "Clothing Kits", "Insulated Winter Jackets", 10, "winter jackets", "East Warming Center", 14, "Maple Night Shelter", 13.0878, 80.2785),
        new BundleMeta("BLANKET-003", "Disaster Relief Kits", "Cold-Weather Winter Kit", 15, "winter kits", "South Transit Hub", 14, "Harbor Shelter", 13.0674, 80.2376)
    );

    static final List<BackupVolunteer> BACKUPS = List.of(
        new BackupVolunteer("B", "Backup B · Maya (North)", 6, true),
        new BackupVolunteer("C", "Backup C · Omar (South)", 10, true)
    );

    enum Status { OPEN, CLAIMED, AWAITING_ACCEPTANCE, NO_SHOW, CHECKED_IN, COMPLETED }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Event(String type, String volunteer, long at, String detail) {
        Event(String type, String volunteer, long at) {
            this(type, volunteer, at, null);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record State(
        long revision,
        Status status,
        String volunteer,
        long deadline,
        String activeHash,
        String revokedHash,
        List<Event> events,
        long cutoffAt,
        String category,
        String itemName,
        Integer quantity,
        String unit,
        String pickup,
        Double latitude,
        Double longitude,
        Integer defaultCutoffMinutes,
        List<String> catalogIds,
        String neededBy,
        String offerVolunteer,
        long offerExpiresAt,
        String offerOutcome,
        String offerOutcomeReason,
        List<String> unavailableBackups
    ) {
        State {
            events = events == null ? List.of() : List.copyOf(events);
            catalogIds = catalogIds == null ? List.of() : List.copyOf(catalogIds);
            unavailableBackups = unavailableBackups == null ? List.of() : List.copyOf(unavailableBackups);
        }
        State(long revision, Status status, String volunteer, long deadline,
              String activeHash, String revokedHash, List<Event> events) {
            this(revision, status, volunteer, deadline, activeHash, revokedHash, events, 0L,
                null, null, null, null, null, null, null, null, null, null, null, 0L, null, null, null);
        }
        State(long revision, Status status, String volunteer, long deadline,
              String activeHash, String revokedHash, List<Event> events, long cutoffAt) {
            this(revision, status, volunteer, deadline, activeHash, revokedHash, events, cutoffAt,
                null, null, null, null, null, null, null, null, null, null, null, 0L, null, null, null);
        }
        static State empty() {
            return new State(0, Status.OPEN, "-", 0, "-", "-", List.of(), 0L,
                null, null, null, null, null, null, null, null, null, null, null, 0L, null, null, null);
        }
        State transition(Status next, String holder, long expires, String codeHash, String oldHash,
                         Event newEvent, long nextCutoffAt, String nextOfferVol, long nextOfferExpires,
                         String nextOfferOutcome, String nextOfferReason) {
            var log = new ArrayList<>(events);
            if (newEvent != null) log.add(newEvent);
            return new State(
                revision + 1, next, holder, expires, codeHash, oldHash, log, nextCutoffAt,
                category, itemName, quantity, unit, pickup, latitude, longitude, defaultCutoffMinutes, catalogIds,
                neededBy, nextOfferVol, nextOfferExpires, nextOfferOutcome, nextOfferReason, unavailableBackups
            );
        }
        State step(Status next, String holder, long expires, String codeHash, String oldHash, String event, long now, long nextCutoffAt) {
            return transition(
                next, holder, expires, codeHash, oldHash,
                new Event(event, holder, now, null), nextCutoffAt,
                offerVolunteer, offerExpiresAt, offerOutcome, offerOutcomeReason
            );
        }
        State resetMetaPreserved() {
            return new State(
                revision + 1, Status.OPEN, "-", 0, "-", "-", List.of(), 0L,
                category, itemName, quantity, unit, pickup, latitude, longitude, defaultCutoffMinutes, catalogIds,
                neededBy, null, 0L, null, null, unavailableBackups
            );
        }
        boolean missed(long now) {
            return status == Status.NO_SHOW || (status == Status.CLAIMED && now >= deadline);
        }
        boolean hasActiveOffer(long now) {
            return status == Status.AWAITING_ACCEPTANCE && now < offerExpiresAt;
        }
        boolean offerExpired(long now) {
            return status == Status.AWAITING_ACCEPTANCE && now >= offerExpiresAt;
        }
    }

    interface Store {
        State read(String bundleId);
        boolean replace(String bundleId, long revision, State value);
    }

    record BackupOption(
        String id,
        String label,
        int demoEtaMinutes,
        boolean eligible,
        boolean recommended,
        Integer rank,
        Integer slackMinutes,
        String etaLabel,
        String exclusionReason
    ) {
        Map<String, Object> toMap() {
            var m = new LinkedHashMap<String, Object>();
            m.put("id", id);
            m.put("label", label);
            m.put("demoEtaMinutes", demoEtaMinutes);
            m.put("eligible", eligible);
            m.put("recommended", recommended);
            if (rank != null) m.put("rank", rank);
            if (slackMinutes != null) m.put("slackMinutes", slackMinutes);
            m.put("etaLabel", etaLabel);
            if (exclusionReason != null) m.put("exclusionReason", exclusionReason);
            return m;
        }
    }

    static BundleMeta metaFor(String bundleId) {
        for (var meta : BUNDLES) {
            if (meta.id().equals(bundleId)) return meta;
        }
        return null;
    }

    static BundleMeta resolveMeta(String bundleId, State s) {
        var builtin = metaFor(bundleId);
        String defaultCategory = builtin != null ? builtin.category() : "Winter Essentials";
        String defaultItem = builtin != null ? builtin.itemName() : "Blanket Bundle";
        int defaultQty = builtin != null ? builtin.quantity() : 12;
        String defaultUnit = builtin != null ? builtin.unit() : "blankets";
        String defaultPickup = builtin != null ? builtin.pickup() : "Winter Drive Desk";
        int defaultCutoff = builtin != null ? builtin.defaultCutoffMinutes() : DEFAULT_CUTOFF_MINUTES;
        String defaultNeededBy = builtin != null ? builtin.neededBy() : null;
        Double defaultLatitude = builtin != null ? builtin.latitude() : null;
        Double defaultLongitude = builtin != null ? builtin.longitude() : null;
        if (s == null) {
            return new BundleMeta(bundleId, defaultCategory, defaultItem, defaultQty, defaultUnit, defaultPickup, defaultCutoff, defaultNeededBy, defaultLatitude, defaultLongitude);
        }
        String resolvedNeededBy = (s.neededBy() != null && !s.neededBy().isBlank()) ? s.neededBy() : defaultNeededBy;
        return new BundleMeta(
            bundleId,
            s.category() != null && !s.category().isBlank() ? s.category() : defaultCategory,
            s.itemName() != null && !s.itemName().isBlank() ? s.itemName() : defaultItem,
            s.quantity() != null && s.quantity() > 0 ? s.quantity() : defaultQty,
            s.unit() != null && !s.unit().isBlank() ? s.unit() : defaultUnit,
            s.pickup() != null && !s.pickup().isBlank() ? s.pickup() : defaultPickup,
            s.defaultCutoffMinutes() != null && s.defaultCutoffMinutes() > 0 ? s.defaultCutoffMinutes() : defaultCutoff,
            resolvedNeededBy,
            s.latitude() != null ? s.latitude() : defaultLatitude,
            s.longitude() != null ? s.longitude() : defaultLongitude
        );
    }

    static boolean isKnownOrCreated(String bundleId, State s) {
        if (CATALOG_KEY.equals(bundleId) || ROSTER_KEY.equals(bundleId)) return false;
        if (bundleId != null && bundleId.startsWith("SHIFT-")) return false;
        if (metaFor(bundleId) != null) return true;
        return s != null && s.revision() > 0 && s.itemName() != null && !s.itemName().isBlank();
    }

    static BackupVolunteer backupFor(String volunteerId) {
        if (volunteerId == null) return null;
        for (var backup : BACKUPS) {
            if (backup.id().equals(volunteerId)) return backup;
        }
        return null;
    }

    static String volunteerLabel(String volunteer) {
        if (volunteer == null || volunteer.isBlank() || "-".equals(volunteer)) return "Unassigned";
        if ("A".equals(volunteer)) return "Volunteer A";
        var backup = backupFor(volunteer);
        return backup != null ? backup.label() : "Volunteer " + volunteer;
    }

    static long effectiveCutoff(State state, long now) {
        if (state != null && state.cutoffAt() > 0) return state.cutoffAt();
        int mins = (state != null && state.defaultCutoffMinutes() != null && state.defaultCutoffMinutes() > 0)
            ? state.defaultCutoffMinutes()
            : DEFAULT_CUTOFF_MINUTES;
        return now + mins * 60_000L;
    }

    private List<String> allBundleIds() {
        var ids = new LinkedHashSet<String>();
        for (var meta : BUNDLES) ids.add(meta.id());
        var catalog = store.read(CATALOG_KEY);
        if (catalog != null && catalog.catalogIds() != null) {
            for (String extra : catalog.catalogIds()) {
                if (extra != null && extra.matches("[A-Za-z0-9-]+")) ids.add(extra);
            }
        }
        return List.copyOf(ids);
    }

    private Set<String> unavailableBackupIds() {
        var roster = store.read(ROSTER_KEY);
        if (roster == null || roster.unavailableBackups() == null || roster.unavailableBackups().isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(roster.unavailableBackups());
    }

    private boolean isBackupAvailable(BackupVolunteer backup, Set<String> unavailableIds) {
        return backup != null && backup.available() && !unavailableIds.contains(backup.id());
    }

    Result setBackupAvailability(String backupId, boolean available) {
        long now = clock.millis();
        var backup = backupFor(backupId);
        if (backup == null) {
            return new Result(400, "INVALID_BACKUP_VOLUNTEER", null, null, null, now, null);
        }
        for (int retry = 0; retry < 8; retry++) {
            var roster = store.read(ROSTER_KEY);
            var set = new LinkedHashSet<>(roster.unavailableBackups());
            if (available) set.remove(backup.id());
            else set.add(backup.id());
            var updated = new State(
                roster.revision() + 1, Status.OPEN, "-", 0L, "-", "-", List.of(), 0L,
                null, null, null, null, null, null, null, null, List.of(),
                null, null, 0L, null, null, List.copyOf(set)
            );
            if (store.replace(ROSTER_KEY, roster.revision(), updated)) {
                return new Result(200, "ROSTER_UPDATED", null, updated, null, now, Map.of(
                    "id", backup.id(),
                    "label", backup.label(),
                    "available", available
                ));
            }
        }
        return new Result(409, "BUSY_RETRY", null, null, null, clock.millis(), null);
    }

    private String conflictingBundleId(String targetBundleId, String volunteerId, long now, Map<String, State> snapshot) {
        List<String> ids = snapshot != null ? List.copyOf(snapshot.keySet()) : allBundleIds();
        for (var id : ids) {
            if (id.equals(targetBundleId)) continue;
            var other = snapshot != null ? snapshot.get(id) : store.read(id);
            if (other == null) continue;
            boolean activeAssignment = volunteerId.equals(other.volunteer())
                && ((other.status() == Status.CLAIMED && now < other.deadline()) || other.status() == Status.CHECKED_IN);
            boolean activeOffer = other.hasActiveOffer(now) && volunteerId.equals(other.offerVolunteer());
            if (activeAssignment || activeOffer) return id;
        }
        return null;
    }

    List<BackupOption> evaluateBackups(String targetBundleId, State targetState, long now, Map<String, State> snapshot) {
        long cutoff = effectiveCutoff(targetState, now);
        var unavailableIds = unavailableBackupIds();
        var eligibleTemp = new ArrayList<BackupOption>();
        var excludedTemp = new ArrayList<BackupOption>();

        for (var b : BACKUPS) {
            String etaPrefix = "Demo ETA: " + b.demoEtaMinutes() + " min";
            if (!isBackupAvailable(b, unavailableIds)) {
                excludedTemp.add(new BackupOption(
                    b.id(), b.label(), b.demoEtaMinutes(), false, false, null, null,
                    etaPrefix, "Marked unavailable on roster"
                ));
                continue;
            }
            String conflictId = conflictingBundleId(targetBundleId, b.id(), now, snapshot);
            if (conflictId != null) {
                excludedTemp.add(new BackupOption(
                    b.id(), b.label(), b.demoEtaMinutes(), false, false, null, null,
                    etaPrefix, "Conflicting active pickup on " + conflictId
                ));
                continue;
            }
            if (now >= cutoff) {
                excludedTemp.add(new BackupOption(
                    b.id(), b.label(), b.demoEtaMinutes(), false, false, null, null,
                    etaPrefix, "Pickup cutoff already passed"
                ));
                continue;
            }
            long etaMs = b.demoEtaMinutes() * 60_000L;
            long arrivalAt = now + etaMs;
            if (arrivalAt > cutoff) {
                long remainingMin = Math.max(0L, Math.round((cutoff - now) / 60_000.0));
                excludedTemp.add(new BackupOption(
                    b.id(), b.label(), b.demoEtaMinutes(), false, false, null, null,
                    etaPrefix, "Misses pickup cutoff (" + remainingMin + " min left)"
                ));
                continue;
            }
            int slackMin = (int) Math.max(0L, Math.round((cutoff - arrivalAt) / 60_000.0));
            eligibleTemp.add(new BackupOption(
                b.id(), b.label(), b.demoEtaMinutes(), true, false, null, slackMin,
                etaPrefix + " · " + slackMin + " min before closing", null
            ));
        }

        eligibleTemp.sort(Comparator.comparingInt(BackupOption::demoEtaMinutes).thenComparing(BackupOption::id));
        var ranked = new ArrayList<BackupOption>(eligibleTemp.size() + excludedTemp.size());
        for (int i = 0; i < eligibleTemp.size(); i++) {
            var item = eligibleTemp.get(i);
            ranked.add(new BackupOption(
                item.id(), item.label(), item.demoEtaMinutes(), true, i == 0, i + 1,
                item.slackMinutes(), item.etaLabel(), null
            ));
        }
        ranked.addAll(excludedTemp);
        return ranked;
    }

    private Map<String, String> evaluateRisk(String effectiveStatus, State state, long now, long cutoff, long remainingMinutes, boolean anyEligible) {
        var r = new LinkedHashMap<String, String>();
        if ("COMPLETED".equals(effectiveStatus)) {
            r.put("riskLevel", "COMPLETED");
            r.put("riskLabel", "Completed");
            r.put("riskReason", "Pickup handoff completed once with verified audit record.");
            r.put("riskNextAction", "Download code-free receipt");
            return r;
        }
        boolean cutoffPassed = now >= cutoff;
        boolean unresolvedOfferIssue = "NO_SHOW".equals(effectiveStatus)
            && state.offerOutcome() != null
            && List.of("DECLINED", "EXPIRED", "REJECTED").contains(state.offerOutcome());
        if (cutoffPassed) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            r.put("riskReason", "Pickup cutoff has passed (" + effectiveStatus.toLowerCase().replace('_', ' ') + ").");
            r.put("riskNextAction", "Confirm a new pickup window (+15 min) or reset.");
            return r;
        }
        if (unresolvedOfferIssue) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            String reason = state.offerOutcomeReason() != null && !state.offerOutcomeReason().isBlank()
                ? state.offerOutcomeReason()
                : "Backup offer was declined or expired.";
            r.put("riskReason", reason);
            r.put("riskNextAction", anyEligible
                ? "Select an eligible backup and send a new offer."
                : "Confirm a new pickup window (+15 min).");
            return r;
        }
        if ("NO_SHOW".equals(effectiveStatus) && !anyEligible) {
            r.put("riskLevel", "HIGH");
            r.put("riskLabel", "High risk");
            r.put("riskReason", "No eligible backup can arrive before the " + remainingMinutes + "-min cutoff.");
            r.put("riskNextAction", "Confirm a new pickup window (+15 min).");
            return r;
        }
        if ("AWAITING_ACCEPTANCE".equals(effectiveStatus)) {
            r.put("riskLevel", "MEDIUM");
            r.put("riskLabel", "Medium risk");
            r.put("riskReason", "Awaiting backup response before offer timer expires.");
            r.put("riskNextAction", volunteerLabel(state.offerVolunteer()) + " must accept or decline before expiry.");
            return r;
        }
        if (remainingMinutes <= APPROACHING_CUTOFF_MINUTES) {
            r.put("riskLevel", "MEDIUM");
            r.put("riskLabel", "Medium risk");
            r.put("riskReason", "Pickup cutoff approaching (within " + APPROACHING_CUTOFF_MINUTES + "-min threshold, " + remainingMinutes + " min left).");
            r.put("riskNextAction", "NO_SHOW".equals(effectiveStatus)
                ? (anyEligible ? "Offer pickup to an eligible backup now." : "Confirm a new pickup window (+15 min).")
                : "Complete check-in and handoff before cutoff.");
            return r;
        }
        r.put("riskLevel", "LOW");
        r.put("riskLabel", "Low risk");
        r.put("riskReason", "NO_SHOW".equals(effectiveStatus)
            ? "On track: eligible backup available within " + remainingMinutes + "-min cutoff."
            : "Pickup is on track (" + remainingMinutes + " min before cutoff).");
        r.put("riskNextAction", "NO_SHOW".equals(effectiveStatus)
            ? "Offer pickup to recommended backup."
            : ("OPEN".equals(effectiveStatus) ? "Start pickup claim." : "Continue active pickup flow."));
        return r;
    }

    Map<String, Object> stateView(String bundleId, State state, long now, Map<String, State> snapshot) {
        var meta = resolveMeta(bundleId, state);
        long cutoff = effectiveCutoff(state, now);
        long remainingMinutes = Math.max(0L, Math.round((cutoff - now) / 60_000.0));
        var options = evaluateBackups(bundleId, state, now, snapshot);
        var optionMaps = new ArrayList<Map<String, Object>>(options.size());
        for (var opt : options) optionMaps.add(opt.toMap());
        boolean anyEligible = options.stream().anyMatch(BackupOption::eligible);
        String effectiveStatus = state.offerExpired(now) ? "NO_SHOW"
            : (state.missed(now) ? "NO_SHOW" : state.status().name());
        var risk = evaluateRisk(effectiveStatus, state, now, cutoff, remainingMinutes, anyEligible);

        var s = new LinkedHashMap<String, Object>();
        s.put("bundle", bundleId);
        s.put("category", meta.category());
        s.put("itemName", meta.itemName());
        s.put("quantity", meta.quantity());
        s.put("blankets", meta.quantity());
        s.put("unit", meta.unit());
        s.put("pickup", meta.pickup());
        boolean exactPinVisible = "CLAIMED".equals(effectiveStatus) || "CHECKED_IN".equals(effectiveStatus);
        Coordinates.putView(s, meta.latitude(), meta.longitude(), exactPinVisible);
        s.put("neededBy", meta.neededBy());
        s.put("defaultCutoffMinutes", meta.defaultCutoffMinutes());
        s.put("status", effectiveStatus);
        s.put("volunteer", state.volunteer());
        s.put("volunteerLabel", volunteerLabel(state.volunteer()));
        s.put("offerVolunteer", state.offerVolunteer());
        s.put("offerVolunteerLabel", volunteerLabel(state.offerVolunteer()));
        s.put("offerExpiresAt", state.offerExpiresAt());
        s.put("offerOutcome", state.offerOutcome());
        s.put("offerOutcomeReason", state.offerOutcomeReason());
        s.put("approachingCutoffThresholdMinutes", APPROACHING_CUTOFF_MINUTES);
        s.put("riskLevel", risk.get("riskLevel"));
        s.put("riskLabel", risk.get("riskLabel"));
        s.put("riskReason", risk.get("riskReason"));
        s.put("riskNextAction", risk.get("riskNextAction"));
        s.put("deadline", state.deadline());
        s.put("cutoffAt", cutoff);
        s.put("cutoffRemainingMinutes", remainingMinutes);
        s.put("serverTime", now);
        s.put("revision", state.revision());
        s.put("completionCount", state.events().stream().filter(e -> e.type().equals("COMPLETED")).count());
        s.put("hasEligibleBackup", anyEligible);
        s.put("backupOptions", optionMaps);
        var eventViews = new ArrayList<Map<String, Object>>(state.events().size());
        for (var ev : state.events()) {
            var m = new LinkedHashMap<String, Object>();
            m.put("type", ev.type());
            m.put("volunteer", ev.volunteer());
            m.put("volunteerLabel", volunteerLabel(ev.volunteer()));
            m.put("at", ev.at());
            if (ev.detail() != null && !ev.detail().isBlank()) m.put("detail", ev.detail());
            eventViews.add(m);
        }
        s.put("events", eventViews);
        return s;
    }

    record Result(int code, String outcome, String bundleId, State state, String pickupCode, long now, Map<String, Object> view) {
        Map<String, Object> body() {
            var x = new LinkedHashMap<String, Object>();
            x.put("outcome", outcome);
            if (pickupCode != null) x.put("pickupCode", pickupCode);
            if (view != null) x.put("state", view);
            return x;
        }
    }

    record CsvResult(int code, String outcome, String csvBody) {}

    private final Store store;
    private final Clock clock;
    private final long ttl;
    private final long offerTtl;
    private final SecureRandom random = new SecureRandom();

    Workflow(Store store, Clock clock, long checkInSeconds) {
        this(store, clock, checkInSeconds, checkInSeconds);
    }

    Workflow(Store store, Clock clock, long checkInSeconds, long offerSeconds) {
        this.store = store;
        this.clock = clock;
        this.ttl = Math.multiplyExact(checkInSeconds, 1000);
        this.offerTtl = Math.multiplyExact(offerSeconds, 1000);
    }

    static String digest(String code) {
        try {
            var h = MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(h);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private boolean matches(String hash, String code) {
        return MessageDigest.isEqual(hash.getBytes(StandardCharsets.US_ASCII), digest(code).getBytes(StandardCharsets.US_ASCII));
    }

    private String token(String volunteer) {
        var data = new byte[5];
        random.nextBytes(data);
        return volunteer + "-" + HexFormat.of().withUpperCase().formatHex(data);
    }

    static String csvEscape(String value) {
        if (value == null) return "";
        boolean needsQuotes = value.indexOf(',') >= 0 || value.indexOf('"') >= 0
            || value.indexOf('\n') >= 0 || value.indexOf('\r') >= 0;
        if (!needsQuotes) return value;
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    private State materializeExpiredOfferIfNeeded(String bundleId, State s, long now) {
        if (s == null || !s.offerExpired(now)) return s;
        String expiredVol = s.offerVolunteer();
        String reason = volunteerLabel(expiredVol) + " offer expired before acceptance";
        var expiredNext = s.transition(
            Status.NO_SHOW, "-", 0L, "-", s.revokedHash(),
            new Event("OFFER_EXPIRED", expiredVol == null ? "-" : expiredVol, now, reason),
            effectiveCutoff(s, now), expiredVol, 0L, "EXPIRED", reason
        );
        if (store.replace(bundleId, s.revision(), expiredNext)) {
            return expiredNext;
        }
        return store.read(bundleId);
    }

    private Map<String, State> readAllStates(long now) {
        var ids = allBundleIds();
        var map = new LinkedHashMap<String, State>();
        for (var id : ids) {
            var st = store.read(id);
            if (isKnownOrCreated(id, st)) {
                map.put(id, materializeExpiredOfferIfNeeded(id, st, now));
            }
        }
        return map;
    }

    Map<String, Object> listBundles() {
        long now = clock.millis();
        var unavailableIds = unavailableBackupIds();
        var snapshot = readAllStates(now);
        var items = new ArrayList<Map<String, Object>>(snapshot.size());
        for (var entry : snapshot.entrySet()) {
            items.add(stateView(entry.getKey(), entry.getValue(), now, snapshot));
        }
        var backupViews = new ArrayList<Map<String, Object>>(BACKUPS.size());
        for (var b : BACKUPS) {
            backupViews.add(Map.of(
                "id", b.id(),
                "label", b.label(),
                "demoEtaMinutes", b.demoEtaMinutes(),
                "available", isBackupAvailable(b, unavailableIds)
            ));
        }
        var out = new LinkedHashMap<String, Object>();
        out.put("outcome", "BUNDLES");
        out.put("serverTime", now);
        out.put("categories", CATEGORIES);
        out.put("bundles", items);
        out.put("backups", backupViews);
        return out;
    }

    Result createPickup(String category, String itemName, Integer quantity, String unit, String pickupLocation, Integer cutoffMinutes) {
        return createPickup(category, itemName, quantity, unit, pickupLocation, cutoffMinutes, null);
    }

    Result createPickup(String category, String itemName, Integer quantity, String unit, String pickupLocation, Integer cutoffMinutes, String neededBy) {
        return createPickup(category, itemName, quantity, unit, pickupLocation, cutoffMinutes, neededBy, null, null);
    }

    Result createPickup(String category, String itemName, Integer quantity, String unit, String pickupLocation, Integer cutoffMinutes, String neededBy, Double latitude, Double longitude) {
        long now = clock.millis();
        String cat = category == null ? "" : category.trim();
        if (!CATEGORIES.contains(cat)) {
            return new Result(400, "INVALID_CATEGORY", null, null, null, now, null);
        }
        String item = itemName == null ? "" : itemName.trim().replaceAll("\\s+", " ");
        if (item.isEmpty() || item.length() > 80) {
            return new Result(400, "INVALID_ITEM_NAME", null, null, null, now, null);
        }
        if (quantity == null || quantity < 1 || quantity > 10000) {
            return new Result(400, "INVALID_QUANTITY", null, null, null, now, null);
        }
        String normUnit = unit == null ? "" : unit.trim().replaceAll("\\s+", " ");
        if (normUnit.isEmpty() || normUnit.length() > 40) {
            return new Result(400, "INVALID_UNIT", null, null, null, now, null);
        }
        String normPickup = pickupLocation == null ? "" : pickupLocation.trim().replaceAll("\\s+", " ");
        if (normPickup.isEmpty() || normPickup.length() > 80) {
            return new Result(400, "INVALID_PICKUP_LOCATION", null, null, null, now, null);
        }
        String normNeededBy = null;
        if (neededBy != null && !neededBy.trim().isEmpty()) {
            normNeededBy = neededBy.trim().replaceAll("\\s+", " ");
            if (normNeededBy.length() > 80) {
                return new Result(400, "INVALID_NEEDED_BY", null, null, null, now, null);
            }
        }
        if (!Coordinates.isValidPair(latitude, longitude)) {
            return new Result(400, "INVALID_COORDINATES", null, null, null, now, null);
        }
        int cutoff = cutoffMinutes == null ? DEFAULT_CUTOFF_MINUTES : cutoffMinutes;
        if (cutoff < 1 || cutoff > 120) {
            return new Result(400, "INVALID_CUTOFF_MINUTES", null, null, null, now, null);
        }

        for (int retry = 0; retry < 8; retry++) {
            var catalogState = store.read(CATALOG_KEY);
            var existingIds = catalogState.catalogIds();
            int nextSeq = 4 + existingIds.size() + retry;
            String bundleId = String.format("AID-%03d", nextSeq);
            if (store.read(bundleId).revision() != 0) continue;

            var initial = new State(
                1L, Status.OPEN, "-", 0L, "-", "-", List.of(), now + cutoff * 60_000L,
                cat, item, quantity, normUnit, normPickup, latitude, longitude, cutoff, List.of(),
                normNeededBy, null, 0L, null, null, List.of()
            );
            if (!store.replace(bundleId, 0L, initial)) continue;

            var nextCatalogIds = new ArrayList<String>(existingIds);
            nextCatalogIds.add(bundleId);
            var nextCatalog = new State(
                catalogState.revision() + 1, Status.OPEN, "-", 0L, "-", "-", List.of(), 0L,
                null, null, null, null, null, null, null, null, nextCatalogIds,
                null, null, 0L, null, null, List.of()
            );
            if (store.replace(CATALOG_KEY, catalogState.revision(), nextCatalog)) {
                return new Result(201, "CREATED", bundleId, initial, null, now, stateView(bundleId, initial, now, null));
            }
        }
        return new Result(409, "BUSY_RETRY", null, null, null, clock.millis(), null);
    }

    CsvResult historyCsv(String dateFilter) {
        String normalizedDate = null;
        if (dateFilter != null && !dateFilter.isBlank() && !"all".equalsIgnoreCase(dateFilter.trim())) {
            String trimmed = dateFilter.trim();
            if (!trimmed.matches("\\d{4}-\\d{2}-\\d{2}")) {
                return new CsvResult(400, "INVALID_DATE", null);
            }
            try {
                LocalDate.parse(trimmed);
            } catch (DateTimeParseException e) {
                return new CsvResult(400, "INVALID_DATE", null);
            }
            normalizedDate = trimmed;
        }
        long now = clock.millis();
        var sb = new StringBuilder();
        sb.append("bundle_id,category,item_name,quantity,unit,pickup_location,needed_by,cutoff_min,status,assigned_volunteer,last_recorded_utc\n");
        for (var id : allBundleIds()) {
            var s = store.read(id);
            if (!isKnownOrCreated(id, s)) continue;
            s = materializeExpiredOfferIfNeeded(id, s, now);
            var meta = resolveMeta(id, s);
            var events = s.events();
            String lastUtc = events.isEmpty()
                ? ""
                : Instant.ofEpochMilli(events.get(events.size() - 1).at()).toString();
            if (normalizedDate != null && (lastUtc.isEmpty() || !lastUtc.startsWith(normalizedDate))) {
                continue;
            }
            long remainingCutoff = Math.max(0L, Math.round((effectiveCutoff(s, now) - now) / 60_000.0));
            String status = s.missed(now) ? "NO_SHOW" : s.status().name();
            String label = volunteerLabel(s.volunteer());
            String neededByText = meta.neededBy() != null && !meta.neededBy().isBlank() ? meta.neededBy() : "Not specified";
            sb.append(csvEscape(meta.id())).append(',')
              .append(csvEscape(meta.category())).append(',')
              .append(csvEscape(meta.itemName())).append(',')
              .append(meta.quantity()).append(',')
              .append(csvEscape(meta.unit())).append(',')
              .append(csvEscape(meta.pickup())).append(',')
              .append(csvEscape(neededByText)).append(',')
              .append(remainingCutoff).append(',')
              .append(csvEscape(status)).append(',')
              .append(csvEscape(label)).append(',')
              .append(csvEscape(lastUtc)).append('\n');
        }
        return new CsvResult(200, "CSV", sb.toString());
    }

    Result run(String path, String volunteer, String code) {
        return run(path, ID, volunteer, code);
    }

    Result run(String path, String requestedBundleId, String volunteer, String code) {
        String bundleId = (requestedBundleId == null || requestedBundleId.isBlank()) ? ID : requestedBundleId;
        var initialRead = store.read(bundleId);
        if (!isKnownOrCreated(bundleId, initialRead)) {
            return new Result(404, "UNKNOWN_BUNDLE", bundleId, null, null, clock.millis(), null);
        }
        // Read-modify-write with a per-bundle revision condition in the store, never a JVM-local lock.
        for (int retry = 0; retry < 8; retry++) {
            var s = retry == 0 ? initialRead : store.read(bundleId);
            if (!isKnownOrCreated(bundleId, s)) {
                return new Result(404, "UNKNOWN_BUNDLE", bundleId, null, null, clock.millis(), null);
            }
            long now = clock.millis();
            if (!"offer-accept".equals(path) && !"offer-decline".equals(path)) {
                s = materializeExpiredOfferIfNeeded(bundleId, s, now);
            }
            State next;
            String accepted;
            String issued = null;
            switch (path) {
                case "state":
                    return new Result(200, "STATE", bundleId, s, null, now, stateView(bundleId, s, now, null));
                case "reset":
                    next = s.resetMetaPreserved();
                    accepted = "RESET";
                    break;
                case "claim": {
                    if (!"A".equals(volunteer)) return rejected(400, "DEMO_VOLUNTEER_A_REQUIRED", bundleId, s, now);
                    if (s.status() != Status.OPEN) return rejected(409, "ALREADY_ASSIGNED", bundleId, s, now);
                    int cutoffMins = s.defaultCutoffMinutes() != null && s.defaultCutoffMinutes() > 0
                        ? s.defaultCutoffMinutes()
                        : resolveMeta(bundleId, s).defaultCutoffMinutes();
                    issued = token("A");
                    next = s.transition(
                        Status.CLAIMED, "A", now + ttl, digest(issued), "-",
                        new Event("CLAIMED", "A", now, "Volunteer A claimed pickup"),
                        now + cutoffMins * 60_000L, null, 0L, null, null
                    );
                    accepted = "CLAIMED";
                    break;
                }
                case "check-in":
                    if (s.status() != Status.CLAIMED || !s.volunteer().equals(volunteer) || now >= s.deadline())
                        return rejected(409, "CHECK_IN_NOT_AVAILABLE", bundleId, s, now);
                    next = s.step(Status.CHECKED_IN, volunteer, 0, s.activeHash(), s.revokedHash(), "CHECKED_IN", now, effectiveCutoff(s, now));
                    accepted = "CHECKED_IN";
                    break;
                case "offer": {
                    var backup = backupFor(volunteer);
                    if (backup == null) return rejected(400, "INVALID_BACKUP_VOLUNTEER", bundleId, s, now);
                    if (s.hasActiveOffer(now)) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "OFFER_ALREADY_PENDING",
                            "An offer is already awaiting response", false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    if (!s.missed(now)) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "NO_REASSIGNABLE_NO_SHOW",
                            "Pickup is not in missed check-in state", false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    var unavailableIds = unavailableBackupIds();
                    if (!isBackupAvailable(backup, unavailableIds)) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "BACKUP_UNAVAILABLE",
                            backup.label() + " is unavailable on roster", false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    String conflictId = conflictingBundleId(bundleId, backup.id(), now, null);
                    if (conflictId != null) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "BACKUP_CONFLICT",
                            backup.label() + " has conflicting active pickup on " + conflictId, false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    long cutoff = effectiveCutoff(s, now);
                    if (now >= cutoff) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "PICKUP_CUTOFF_PASSED",
                            "Pickup cutoff has already passed", false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    long etaMs = backup.demoEtaMinutes() * 60_000L;
                    if (now + etaMs > cutoff) {
                        return auditRejection(bundleId, s, now, backup.id(), 409, "BACKUP_CANNOT_MAKE_CUTOFF",
                            backup.label() + " cannot arrive before pickup cutoff", false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    // Atomically create pending offer AND revoke A's old code; zero replacement code issued yet.
                    String revokedHash = !"-".equals(s.activeHash()) ? s.activeHash() : s.revokedHash();
                    String detail = "Offered to " + backup.label() + "; previous pickup code revoked";
                    next = s.transition(
                        Status.AWAITING_ACCEPTANCE, "-", 0L, "-", revokedHash,
                        new Event("OFFER_CREATED", backup.id(), now, detail),
                        cutoff, backup.id(), now + offerTtl, null, null
                    );
                    accepted = "OFFER_CREATED";
                    break;
                }
                case "offer-accept": {
                    if (s.status() == Status.COMPLETED) return rejected(409, "ALREADY_COMPLETED", bundleId, s, now);
                    if (s.status() == Status.CLAIMED && now < s.deadline()) {
                        return rejected(409, "OFFER_ALREADY_ACCEPTED", bundleId, s, now);
                    }
                    if (s.offerExpired(now)) {
                        var expiredState = materializeExpiredOfferIfNeeded(bundleId, s, now);
                        return rejected(409, "OFFER_EXPIRED", bundleId, expiredState, now);
                    }
                    if (s.status() == Status.NO_SHOW && "EXPIRED".equals(s.offerOutcome())) {
                        return rejected(409, "OFFER_EXPIRED", bundleId, s, now);
                    }
                    if (s.status() != Status.AWAITING_ACCEPTANCE) {
                        return rejected(409, "NO_ACTIVE_OFFER", bundleId, s, now);
                    }
                    if (volunteer == null || !volunteer.equals(s.offerVolunteer())) {
                        String reqVol = volunteer == null || volunteer.isBlank() ? "-" : volunteer.trim();
                        return auditRejection(bundleId, s, now, reqVol, 403, "OFFER_VOLUNTEER_MISMATCH",
                            "Only " + volunteerLabel(s.offerVolunteer()) + " can respond to this offer",
                            false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    var backup = backupFor(volunteer);
                    var unavailableIds = unavailableBackupIds();
                    if (backup == null || !isBackupAvailable(backup, unavailableIds)) {
                        String reason = volunteerLabel(volunteer) + " became unavailable before acceptance";
                        return auditRejection(bundleId, s, now, volunteer, 409, "BACKUP_UNAVAILABLE",
                            reason, true, "REJECTED", reason);
                    }
                    String conflictId = conflictingBundleId(bundleId, backup.id(), now, null);
                    if (conflictId != null) {
                        String reason = backup.label() + " became busy on " + conflictId + " before acceptance";
                        return auditRejection(bundleId, s, now, backup.id(), 409, "BACKUP_CONFLICT",
                            reason, true, "REJECTED", reason);
                    }
                    long cutoff = effectiveCutoff(s, now);
                    if (now >= cutoff) {
                        String reason = "Pickup cutoff passed before acceptance";
                        return auditRejection(bundleId, s, now, backup.id(), 409, "PICKUP_CUTOFF_PASSED",
                            reason, true, "REJECTED", reason);
                    }
                    long etaMs = backup.demoEtaMinutes() * 60_000L;
                    if (now + etaMs > cutoff) {
                        String reason = backup.label() + " can no longer arrive before pickup cutoff";
                        return auditRejection(bundleId, s, now, backup.id(), 409, "BACKUP_CANNOT_MAKE_CUTOFF",
                            reason, true, "REJECTED", reason);
                    }
                    issued = token(backup.id());
                    next = s.transition(
                        Status.CLAIMED, backup.id(), now + ttl, digest(issued), s.revokedHash(),
                        new Event("OFFER_ACCEPTED", backup.id(), now, backup.label() + " accepted; replacement code issued"),
                        cutoff, null, 0L, null, null
                    );
                    accepted = "OFFER_ACCEPTED";
                    break;
                }
                case "offer-decline": {
                    if (s.offerExpired(now)) {
                        var expiredState = materializeExpiredOfferIfNeeded(bundleId, s, now);
                        return rejected(409, "OFFER_EXPIRED", bundleId, expiredState, now);
                    }
                    if (s.status() == Status.NO_SHOW && "EXPIRED".equals(s.offerOutcome())) {
                        return rejected(409, "OFFER_EXPIRED", bundleId, s, now);
                    }
                    if (s.status() != Status.AWAITING_ACCEPTANCE) {
                        return rejected(409, "NO_ACTIVE_OFFER", bundleId, s, now);
                    }
                    if (volunteer == null || !volunteer.equals(s.offerVolunteer())) {
                        String reqVol = volunteer == null || volunteer.isBlank() ? "-" : volunteer.trim();
                        return auditRejection(bundleId, s, now, reqVol, 403, "OFFER_VOLUNTEER_MISMATCH",
                            "Only " + volunteerLabel(s.offerVolunteer()) + " can decline this offer",
                            false, s.offerOutcome(), s.offerOutcomeReason());
                    }
                    String reason = volunteerLabel(volunteer) + " declined the backup offer";
                    next = s.transition(
                        Status.NO_SHOW, "-", 0L, "-", s.revokedHash(),
                        new Event("OFFER_DECLINED", volunteer, now, reason),
                        effectiveCutoff(s, now), volunteer, 0L, "DECLINED", reason
                    );
                    accepted = "OFFER_DECLINED";
                    break;
                }
                case "reassign": {
                    var backup = backupFor(volunteer);
                    if (backup == null) return rejected(400, "INVALID_BACKUP_VOLUNTEER", bundleId, s, now);
                    var unavailableIds = unavailableBackupIds();
                    if (!isBackupAvailable(backup, unavailableIds)) return rejected(409, "BACKUP_UNAVAILABLE", bundleId, s, now);
                    if (!"A".equals(s.volunteer()) || !s.missed(now))
                        return rejected(409, "NO_REASSIGNABLE_NO_SHOW", bundleId, s, now);
                    String conflictId = conflictingBundleId(bundleId, backup.id(), now, null);
                    if (conflictId != null) return rejected(409, "BACKUP_CONFLICT", bundleId, s, now);
                    long cutoff = effectiveCutoff(s, now);
                    long etaMs = backup.demoEtaMinutes() * 60_000L;
                    if (now + etaMs > cutoff) return rejected(409, "BACKUP_CANNOT_MAKE_CUTOFF", bundleId, s, now);
                    issued = token(backup.id());
                    next = s.step(Status.CLAIMED, backup.id(), now + ttl, digest(issued), s.activeHash(), "REASSIGNED", now, cutoff);
                    accepted = "REASSIGNED";
                    break;
                }
                case "extend-window": {
                    if (s.status() == Status.COMPLETED) return rejected(409, "ALREADY_COMPLETED", bundleId, s, now);
                    long nextCutoff = Math.max(now, effectiveCutoff(s, now)) + EXTEND_WINDOW_MINUTES * 60_000L;
                    next = s.step(s.status(), s.volunteer(), s.deadline(), s.activeHash(), s.revokedHash(), "WINDOW_EXTENDED", now, nextCutoff);
                    accepted = "WINDOW_EXTENDED";
                    break;
                }
                case "set-cutoff": {
                    if (s.status() == Status.COMPLETED) return rejected(409, "ALREADY_COMPLETED", bundleId, s, now);
                    long minutes;
                    try {
                        minutes = code == null ? 4L : Long.parseLong(code.trim());
                    } catch (NumberFormatException e) {
                        return rejected(400, "INVALID_CUTOFF_MINUTES", bundleId, s, now);
                    }
                    if (minutes < 0 || minutes > 120) return rejected(400, "INVALID_CUTOFF_MINUTES", bundleId, s, now);
                    long nextCutoff = now + minutes * 60_000L;
                    next = s.step(s.status(), s.volunteer(), s.deadline(), s.activeHash(), s.revokedHash(), "CUTOFF_UPDATED", now, nextCutoff);
                    accepted = "CUTOFF_UPDATED";
                    break;
                }
                case "pickup":
                    if (code == null || !code.matches("[ABC]-[0-9A-F]{10}"))
                        return rejected(400, "INVALID_CODE_FORMAT", bundleId, s, now);
                    if (matches(s.revokedHash(), code)) return rejected(409, "STALE_CODE", bundleId, s, now);
                    if (s.status() == Status.COMPLETED) return rejected(409, "ALREADY_COMPLETED", bundleId, s, now);
                    if (!matches(s.activeHash(), code)) return rejected(403, "WRONG_CODE", bundleId, s, now);
                    if (s.missed(now)) return rejected(409, "CHECK_IN_DEADLINE_PASSED", bundleId, s, now);
                    next = s.step(Status.COMPLETED, s.volunteer(), 0, "-", s.revokedHash(), "COMPLETED", now, effectiveCutoff(s, now));
                    accepted = "COMPLETED";
                    break;
                default:
                    return rejected(404, "UNKNOWN_ROUTE", bundleId, s, now);
            }
            if (store.replace(bundleId, s.revision(), next)) {
                return new Result(200, accepted, bundleId, next, issued, now, stateView(bundleId, next, now, null));
            }
        }
        var latest = store.read(bundleId);
        return rejected(409, "BUSY_RETRY", bundleId, latest, clock.millis());
    }

    private Result auditRejection(String bundleId, State s, long now, String auditVolunteer,
                                  int httpStatus, String outcome, String reason,
                                  boolean moveToNoShow, String nextOfferOutcome, String nextOfferReason) {
        for (int retry = 0; retry < 4; retry++) {
            var curr = retry == 0 ? s : store.read(bundleId);
            Status targetStatus = moveToNoShow ? Status.NO_SHOW : curr.status();
            String targetHolder = moveToNoShow ? "-" : curr.volunteer();
            long targetDeadline = moveToNoShow ? 0L : curr.deadline();
            String targetActiveHash = moveToNoShow ? "-" : curr.activeHash();
            long targetOfferExpires = moveToNoShow ? 0L : curr.offerExpiresAt();
            var next = curr.transition(
                targetStatus, targetHolder, targetDeadline, targetActiveHash, curr.revokedHash(),
                new Event("OFFER_REJECTED", auditVolunteer, now, reason),
                effectiveCutoff(curr, now),
                moveToNoShow ? curr.offerVolunteer() : curr.offerVolunteer(),
                targetOfferExpires, nextOfferOutcome, nextOfferReason
            );
            if (store.replace(bundleId, curr.revision(), next)) {
                return new Result(httpStatus, outcome, bundleId, next, null, now, stateView(bundleId, next, now, null));
            }
        }
        var latest = store.read(bundleId);
        return new Result(httpStatus, outcome, bundleId, latest, null, clock.millis(), stateView(bundleId, latest, clock.millis(), null));
    }

    private Result rejected(int status, String outcome, String bundleId, State state, long now) {
        return new Result(status, outcome, bundleId, state, null, now, stateView(bundleId, state, now, null));
    }
}
