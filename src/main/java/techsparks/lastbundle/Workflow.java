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
    static final long DEFAULT_CUTOFF_MINUTES = 14L;
    static final long EXTEND_WINDOW_MINUTES = 15L;

    record BundleMeta(String id, int blankets, String pickup) {}
    record BackupVolunteer(String id, String label, int demoEtaMinutes, boolean available) {}

    static final List<BundleMeta> BUNDLES = List.of(
        new BundleMeta("BLANKET-001", 12, "Winter Drive Desk"),
        new BundleMeta("BLANKET-002", 8, "East Warming Center"),
        new BundleMeta("BLANKET-003", 15, "South Transit Hub")
    );

    static final List<BackupVolunteer> BACKUPS = List.of(
        new BackupVolunteer("B", "Backup B · Maya (North)", 6, true),
        new BackupVolunteer("C", "Backup C · Omar (South)", 10, true)
    );

    enum Status { OPEN, CLAIMED, CHECKED_IN, COMPLETED }
    record Event(String type, String volunteer, long at) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record State(long revision, Status status, String volunteer, long deadline,
                 String activeHash, String revokedHash, List<Event> events, long cutoffAt) {
        State {
            events = events == null ? List.of() : List.copyOf(events);
        }
        State(long revision, Status status, String volunteer, long deadline,
              String activeHash, String revokedHash, List<Event> events) {
            this(revision, status, volunteer, deadline, activeHash, revokedHash, events, 0L);
        }
        static State empty() {
            return new State(0, Status.OPEN, "-", 0, "-", "-", List.of(), 0L);
        }
        State step(Status next, String holder, long expires, String codeHash, String oldHash, String event, long now, long nextCutoffAt) {
            var log = new ArrayList<>(events);
            log.add(new Event(event, holder, now));
            return new State(revision + 1, next, holder, expires, codeHash, oldHash, log, nextCutoffAt);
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
        return state.cutoffAt() > 0 ? state.cutoffAt() : now + DEFAULT_CUTOFF_MINUTES * 60_000L;
    }

    private String conflictingBundleId(String targetBundleId, String volunteerId, long now, Map<String, State> snapshot) {
        for (var meta : BUNDLES) {
            if (meta.id().equals(targetBundleId)) continue;
            var other = snapshot != null ? snapshot.get(meta.id()) : store.read(meta.id());
            if (other == null || !volunteerId.equals(other.volunteer())) continue;
            boolean isActive = (other.status() == Status.CLAIMED && !other.missed(now))
                || other.status() == Status.CHECKED_IN;
            if (isActive) return meta.id();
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
        var meta = metaFor(bundleId);
        long cutoff = effectiveCutoff(state, now);
        long remainingMinutes = Math.max(0L, Math.round((cutoff - now) / 60_000.0));
        var options = evaluateBackups(bundleId, state, now, snapshot);
        var optionMaps = new ArrayList<Map<String, Object>>(options.size());
        for (var opt : options) optionMaps.add(opt.toMap());
        boolean anyEligible = options.stream().anyMatch(BackupOption::eligible);

        var s = new LinkedHashMap<String, Object>();
        s.put("bundle", bundleId);
        s.put("blankets", meta != null ? meta.blankets() : 12);
        s.put("pickup", meta != null ? meta.pickup() : "Winter Drive Desk");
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
        var map = new LinkedHashMap<String, State>();
        for (var meta : BUNDLES) {
            map.put(meta.id(), store.read(meta.id()));
        }
        return map;
    }

    Map<String, Object> listBundles() {
        long now = clock.millis();
        var snapshot = readAllStates();
        var items = new ArrayList<Map<String, Object>>(BUNDLES.size());
        for (var meta : BUNDLES) {
            items.add(stateView(meta.id(), snapshot.get(meta.id()), now, snapshot));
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
        out.put("bundles", items);
        out.put("backups", backupViews);
        return out;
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
        sb.append("bundle_id,blanket_count,status,assigned_volunteer,last_recorded_utc\n");
        for (var meta : BUNDLES) {
            var s = store.read(meta.id());
            var events = s.events();
            String lastUtc = events.isEmpty()
                ? ""
                : Instant.ofEpochMilli(events.get(events.size() - 1).at()).toString();
            if (normalizedDate != null && (lastUtc.isEmpty() || !lastUtc.startsWith(normalizedDate))) {
                continue;
            }
            String status = s.missed(now) ? "NO_SHOW" : s.status().name();
            String label = volunteerLabel(s.volunteer());
            sb.append(csvEscape(meta.id())).append(',')
              .append(meta.blankets()).append(',')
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
        if (metaFor(bundleId) == null) {
            return new Result(404, "UNKNOWN_BUNDLE", bundleId, null, null, clock.millis(), null);
        }
        // Read-modify-write with a per-bundle revision condition in the store, never a JVM-local lock.
        for (int retry = 0; retry < 8; retry++) {
            var s = store.read(bundleId);
            long now = clock.millis();
            State next;
            String accepted;
            String issued = null;
            switch (path) {
                case "state":
                    return new Result(200, "STATE", bundleId, s, null, now, stateView(bundleId, s, now, null));
                case "reset":
                    next = new State(s.revision() + 1, Status.OPEN, "-", 0, "-", "-", List.of(), 0L);
                    accepted = "RESET";
                    break;
                case "claim":
                    if (!"A".equals(volunteer)) return rejected(400, "DEMO_VOLUNTEER_A_REQUIRED", bundleId, s, now);
                    if (s.status() != Status.OPEN) return rejected(409, "ALREADY_ASSIGNED", bundleId, s, now);
                    issued = token("A");
                    next = s.step(
                        Status.CLAIMED, "A", now + ttl, digest(issued), "-", "CLAIMED", now,
                        now + DEFAULT_CUTOFF_MINUTES * 60_000L
                    );
                    accepted = "CLAIMED";
                    break;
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
