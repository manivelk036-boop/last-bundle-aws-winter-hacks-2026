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
    static final int DEFAULT_CUTOFF_MINUTES = 14;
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

    record BundleMeta(String id, String category, String itemName, int quantity, String unit, String pickup, int defaultCutoffMinutes) {}
    record BackupVolunteer(String id, String label, int demoEtaMinutes, boolean available) {}

    static final List<BundleMeta> BUNDLES = List.of(
        new BundleMeta("BLANKET-001", "Winter Essentials", "Blanket Bundle", 12, "blankets", "Winter Drive Desk", 14),
        new BundleMeta("BLANKET-002", "Food Kits", "Sealed Food Kit", 8, "sealed shelf-stable boxes", "East Warming Center", 14),
        new BundleMeta("BLANKET-003", "Hygiene Kits", "Hygiene Kit", 15, "kits", "South Transit Hub", 14)
    );

    static final List<BackupVolunteer> BACKUPS = List.of(
        new BackupVolunteer("B", "Backup B · Maya (North)", 6, true),
        new BackupVolunteer("C", "Backup C · Omar (South)", 10, true)
    );

    enum Status { OPEN, CLAIMED, CHECKED_IN, COMPLETED }
    record Event(String type, String volunteer, long at) {}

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
        Integer defaultCutoffMinutes,
        List<String> catalogIds
    ) {
        State {
            events = events == null ? List.of() : List.copyOf(events);
            catalogIds = catalogIds == null ? List.of() : List.copyOf(catalogIds);
        }
        State(long revision, Status status, String volunteer, long deadline,
              String activeHash, String revokedHash, List<Event> events) {
            this(revision, status, volunteer, deadline, activeHash, revokedHash, events, 0L, null, null, null, null, null, null, null);
        }
        State(long revision, Status status, String volunteer, long deadline,
              String activeHash, String revokedHash, List<Event> events, long cutoffAt) {
            this(revision, status, volunteer, deadline, activeHash, revokedHash, events, cutoffAt, null, null, null, null, null, null, null);
        }
        static State empty() {
            return new State(0, Status.OPEN, "-", 0, "-", "-", List.of(), 0L, null, null, null, null, null, null, null);
        }
        State step(Status next, String holder, long expires, String codeHash, String oldHash, String event, long now, long nextCutoffAt) {
            var log = new ArrayList<>(events);
            log.add(new Event(event, holder, now));
            return new State(
                revision + 1, next, holder, expires, codeHash, oldHash, log, nextCutoffAt,
                category, itemName, quantity, unit, pickup, defaultCutoffMinutes, catalogIds
            );
        }
        State resetMetaPreserved() {
            return new State(
                revision + 1, Status.OPEN, "-", 0, "-", "-", List.of(), 0L,
                category, itemName, quantity, unit, pickup, defaultCutoffMinutes, catalogIds
            );
        }
        boolean missed(long now) { return status == Status.CLAIMED && now >= deadline; }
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
        if (s == null) {
            return new BundleMeta(bundleId, defaultCategory, defaultItem, defaultQty, defaultUnit, defaultPickup, defaultCutoff);
        }
        return new BundleMeta(
            bundleId,
            s.category() != null && !s.category().isBlank() ? s.category() : defaultCategory,
            s.itemName() != null && !s.itemName().isBlank() ? s.itemName() : defaultItem,
            s.quantity() != null && s.quantity() > 0 ? s.quantity() : defaultQty,
            s.unit() != null && !s.unit().isBlank() ? s.unit() : defaultUnit,
            s.pickup() != null && !s.pickup().isBlank() ? s.pickup() : defaultPickup,
            s.defaultCutoffMinutes() != null && s.defaultCutoffMinutes() > 0 ? s.defaultCutoffMinutes() : defaultCutoff
        );
    }

    static boolean isKnownOrCreated(String bundleId, State s) {
        if (CATALOG_KEY.equals(bundleId)) return false;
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

    private String conflictingBundleId(String targetBundleId, String volunteerId, long now, Map<String, State> snapshot) {
        List<String> ids = snapshot != null ? List.copyOf(snapshot.keySet()) : allBundleIds();
        for (var id : ids) {
            if (id.equals(targetBundleId)) continue;
            var other = snapshot != null ? snapshot.get(id) : store.read(id);
            if (other == null || !volunteerId.equals(other.volunteer())) continue;
            boolean isActive = (other.status() == Status.CLAIMED && !other.missed(now))
                || other.status() == Status.CHECKED_IN;
            if (isActive) return id;
        }
        return null;
    }

    List<BackupOption> evaluateBackups(String targetBundleId, State targetState, long now, Map<String, State> snapshot) {
        long cutoff = effectiveCutoff(targetState, now);
        var eligibleTemp = new ArrayList<BackupOption>();
        var excludedTemp = new ArrayList<BackupOption>();

        for (var b : BACKUPS) {
            String etaPrefix = "Demo ETA: " + b.demoEtaMinutes() + " min";
            if (!b.available()) {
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

    Map<String, Object> stateView(String bundleId, State state, long now, Map<String, State> snapshot) {
        var meta = resolveMeta(bundleId, state);
        long cutoff = effectiveCutoff(state, now);
        long remainingMinutes = Math.max(0L, Math.round((cutoff - now) / 60_000.0));
        var options = evaluateBackups(bundleId, state, now, snapshot);
        var optionMaps = new ArrayList<Map<String, Object>>(options.size());
        for (var opt : options) optionMaps.add(opt.toMap());
        boolean anyEligible = options.stream().anyMatch(BackupOption::eligible);

        var s = new LinkedHashMap<String, Object>();
        s.put("bundle", bundleId);
        s.put("category", meta.category());
        s.put("itemName", meta.itemName());
        s.put("quantity", meta.quantity());
        s.put("blankets", meta.quantity());
        s.put("unit", meta.unit());
        s.put("pickup", meta.pickup());
        s.put("defaultCutoffMinutes", meta.defaultCutoffMinutes());
        s.put("status", state.missed(now) ? "NO_SHOW" : state.status().name());
        s.put("volunteer", state.volunteer());
        s.put("volunteerLabel", volunteerLabel(state.volunteer()));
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
    private final SecureRandom random = new SecureRandom();

    Workflow(Store store, Clock clock, long checkInSeconds) {
        this.store = store;
        this.clock = clock;
        this.ttl = Math.multiplyExact(checkInSeconds, 1000);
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

    private Map<String, State> readAllStates() {
        var ids = allBundleIds();
        var map = new LinkedHashMap<String, State>();
        for (var id : ids) {
            var st = store.read(id);
            if (isKnownOrCreated(id, st)) map.put(id, st);
        }
        return map;
    }

    Map<String, Object> listBundles() {
        long now = clock.millis();
        var snapshot = readAllStates();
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
                "available", b.available()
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
                cat, item, quantity, normUnit, normPickup, cutoff, List.of()
            );
            if (!store.replace(bundleId, 0L, initial)) continue;

            var nextCatalogIds = new ArrayList<String>(existingIds);
            nextCatalogIds.add(bundleId);
            var nextCatalog = new State(
                catalogState.revision() + 1, Status.OPEN, "-", 0L, "-", "-", List.of(), 0L,
                null, null, null, null, null, null, nextCatalogIds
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
        sb.append("bundle_id,category,item_name,quantity,unit,pickup_location,cutoff_min,status,assigned_volunteer,last_recorded_utc\n");
        for (var id : allBundleIds()) {
            var s = store.read(id);
            if (!isKnownOrCreated(id, s)) continue;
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
            sb.append(csvEscape(meta.id())).append(',')
              .append(csvEscape(meta.category())).append(',')
              .append(csvEscape(meta.itemName())).append(',')
              .append(meta.quantity()).append(',')
              .append(csvEscape(meta.unit())).append(',')
              .append(csvEscape(meta.pickup())).append(',')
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
                    next = s.step(
                        Status.CLAIMED, "A", now + ttl, digest(issued), "-", "CLAIMED", now,
                        now + cutoffMins * 60_000L
                    );
                    accepted = "CLAIMED";
                    break;
                }
                case "check-in":
                    if (s.status() != Status.CLAIMED || !s.volunteer().equals(volunteer) || s.missed(now))
                        return rejected(409, "CHECK_IN_NOT_AVAILABLE", bundleId, s, now);
                    next = s.step(Status.CHECKED_IN, volunteer, 0, s.activeHash(), s.revokedHash(), "CHECKED_IN", now, effectiveCutoff(s, now));
                    accepted = "CHECKED_IN";
                    break;
                case "reassign": {
                    var backup = backupFor(volunteer);
                    if (backup == null) return rejected(400, "INVALID_BACKUP_VOLUNTEER", bundleId, s, now);
                    if (!backup.available()) return rejected(409, "BACKUP_UNAVAILABLE", bundleId, s, now);
                    if (!"A".equals(s.volunteer()) || !s.missed(now))
                        return rejected(409, "NO_REASSIGNABLE_NO_SHOW", bundleId, s, now);
                    // Re-check conflicting active pickups and cutoff eligibility on assignment.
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
                    if (minutes < 1 || minutes > 120) return rejected(400, "INVALID_CUTOFF_MINUTES", bundleId, s, now);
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

    private Result rejected(int status, String outcome, String bundleId, State state, long now) {
        return new Result(status, outcome, bundleId, state, null, now, stateView(bundleId, state, now, null));
    }
}
