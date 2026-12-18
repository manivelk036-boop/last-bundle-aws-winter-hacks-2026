package techsparks.lastbundle;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class Shifts {
    record ShiftMeta(String id, String category, String title, String scheduledTime, String location, String summary) {}

    static final List<ShiftMeta> SHIFTS = List.of(
        new ShiftMeta(
            "SHIFT-001",
            "Tutoring",
            "After-School Reading Tutoring",
            "Sat · 10:00 AM – 12:00 PM",
            "Maple Branch Library · Room 2B",
            "Synthetic grade-school reading table support (no student PII)"
        ),
        new ShiftMeta(
            "SHIFT-002",
            "Elderly Visits",
            "Senior Courtyard Check-in",
            "Sat · 1:30 PM – 3:00 PM",
            "Cedar Commons Courtyard",
            "Friendly porch wellness visit & winter comfort check (fictional site)"
        ),
        new ShiftMeta(
            "SHIFT-003",
            "Community Clean-up",
            "Park Walkway Clean-up",
            "Sun · 9:00 AM – 11:30 AM",
            "Riverside Trailhead Shelter",
            "Shared path sweep and winter salt bin restock (fictional location)"
        )
    );

    private static final Map<String, String> ROSTER_LABELS = Map.of(
        "A", "Volunteer A",
        "B", "Maya (North)",
        "C", "Omar (South)"
    );

    private final Workflow.Store store;
    private final Clock clock;

    Shifts(Workflow.Store store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    static ShiftMeta metaFor(String shiftId) {
        if (shiftId == null) return null;
        for (var meta : SHIFTS) {
            if (meta.id().equals(shiftId)) return meta;
        }
        return null;
    }

    static String volunteerLabel(String id) {
        if (id == null || id.isBlank() || "-".equals(id)) return "Unassigned";
        return ROSTER_LABELS.getOrDefault(id, "Volunteer " + id);
    }

    Map<String, Object> listShifts() {
        long now = clock.millis();
        var items = new ArrayList<Map<String, Object>>(SHIFTS.size());
        for (var meta : SHIFTS) {
            items.add(shiftView(meta, store.read(meta.id()), now));
        }
        var roster = List.of(
            Map.of("id", "A", "label", "Volunteer A"),
            Map.of("id", "B", "label", "Maya (North)"),
            Map.of("id", "C", "label", "Omar (South)")
        );
        var out = new LinkedHashMap<String, Object>();
        out.put("outcome", "SHIFTS");
        out.put("serverTime", now);
        out.put("shifts", items);
        out.put("volunteers", roster);
        return out;
    }

    Map<String, Object> shiftView(ShiftMeta meta, Workflow.State s, long now) {
        var view = new LinkedHashMap<String, Object>();
        view.put("shiftId", meta.id());
        view.put("category", meta.category());
        view.put("title", meta.title());
        view.put("scheduledTime", meta.scheduledTime());
        view.put("location", meta.location());
        view.put("summary", meta.summary());
        view.put("status", s.status().name());
        view.put("volunteer", s.volunteer());
        view.put("volunteerLabel", volunteerLabel(s.volunteer()));
        view.put("revision", s.revision());
        view.put("serverTime", now);
        var eventViews = new ArrayList<Map<String, Object>>(s.events().size());
        for (var ev : s.events()) {
            var evMap = new LinkedHashMap<String, Object>();
            evMap.put("type", ev.type());
            evMap.put("volunteer", ev.volunteer());
            evMap.put("volunteerLabel", volunteerLabel(ev.volunteer()));
            evMap.put("at", ev.at());
            eventViews.add(evMap);
        }
        view.put("events", eventViews);
        return view;
    }

    Workflow.Result run(String action, String shiftId, String volunteer) {
        var meta = metaFor(shiftId);
        long now = clock.millis();
        if (meta == null) {
            return new Workflow.Result(404, "UNKNOWN_SHIFT", shiftId, null, null, now, null);
        }

        for (int retry = 0; retry < 8; retry++) {
            var s = store.read(shiftId);
            now = clock.millis();
            Workflow.State next;
            String accepted;
            switch (action) {
                case "state":
                    return new Workflow.Result(200, "STATE", shiftId, s, null, now, shiftView(meta, s, now));
                case "reset":
                    next = s.resetMetaPreserved();
                    accepted = "RESET";
                    break;
                case "claim": {
                    if (s.status() != Workflow.Status.OPEN) {
                        return rejected(409, "SHIFT_ALREADY_CLAIMED", meta, s, now);
                    }
                    String holder = (volunteer == null || volunteer.isBlank()) ? "A" : volunteer.trim();
                    if (!ROSTER_LABELS.containsKey(holder)) {
                        return rejected(400, "INVALID_SHIFT_VOLUNTEER", meta, s, now);
                    }
                    // Shifts never issue pickup codes or hashes.
                    next = s.step(Workflow.Status.CLAIMED, holder, 0L, "-", "-", "CLAIMED", now, 0L);
                    accepted = "CLAIMED";
                    break;
                }
                case "check-in": {
                    if (s.status() != Workflow.Status.CLAIMED) {
                        return rejected(409, "SHIFT_NOT_CLAIMED", meta, s, now);
                    }
                    String holder = (volunteer == null || volunteer.isBlank()) ? s.volunteer() : volunteer.trim();
                    if (!s.volunteer().equals(holder)) {
                        return rejected(409, "SHIFT_VOLUNTEER_MISMATCH", meta, s, now);
                    }
                    next = s.step(Workflow.Status.CHECKED_IN, holder, 0L, "-", "-", "CHECKED_IN", now, 0L);
                    accepted = "CHECKED_IN";
                    break;
                }
                case "finish": {
                    if (s.status() == Workflow.Status.COMPLETED) {
                        return rejected(409, "SHIFT_ALREADY_FINISHED", meta, s, now);
                    }
                    if (s.status() != Workflow.Status.CHECKED_IN) {
                        return rejected(409, "SHIFT_NOT_CHECKED_IN", meta, s, now);
                    }
                    next = s.step(Workflow.Status.COMPLETED, s.volunteer(), 0L, "-", "-", "FINISHED", now, 0L);
                    accepted = "FINISHED";
                    break;
                }
                default:
                    return rejected(404, "UNKNOWN_ROUTE", meta, s, now);
            }
            if (store.replace(shiftId, s.revision(), next)) {
                return new Workflow.Result(200, accepted, shiftId, next, null, now, shiftView(meta, next, now));
            }
        }
        var latest = store.read(shiftId);
        return rejected(409, "BUSY_RETRY", meta, latest, clock.millis());
    }

    private Workflow.Result rejected(int status, String outcome, ShiftMeta meta, Workflow.State s, long now) {
        return new Workflow.Result(status, outcome, meta.id(), s, null, now, shiftView(meta, s, now));
    }
}
