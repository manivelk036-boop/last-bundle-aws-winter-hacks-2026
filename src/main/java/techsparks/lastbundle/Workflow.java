package techsparks.lastbundle;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.*;

final class Workflow {
    static final String ID = "BLANKET-001";
    enum Status { OPEN, CLAIMED, CHECKED_IN, COMPLETED }
    record Event(String type, String volunteer, long at) {}
    record State(long revision, Status status, String volunteer, long deadline,
                 String activeHash, String revokedHash, List<Event> events) {
        State {
            events = List.copyOf(events);
        }
        static State empty() {
            return new State(0, Status.OPEN, "-", 0, "-", "-", List.of());
        }
        State step(Status next, String holder, long expires, String codeHash, String oldHash, String event, long now) {
            var log = new ArrayList<>(events);
            log.add(new Event(event, holder, now));
            return new State(revision + 1, next, holder, expires, codeHash, oldHash, log);
        }
        boolean missed(long now) { return status == Status.CLAIMED && now >= deadline; }
    }
    interface Store {
        State read();
        boolean replace(long revision, State value);
    }
    record Result(int code, String outcome, State state, String pickupCode, long now) {
        Map<String,Object> body() {
            var x = new LinkedHashMap<String,Object>();
            x.put("outcome", outcome);
            if (pickupCode != null) x.put("pickupCode", pickupCode);
            if (state != null) {
                var s = new LinkedHashMap<String,Object>();
                s.put("bundle", ID); s.put("blankets", 12); s.put("pickup", "Winter Drive Desk");
                s.put("status", state.missed(now) ? "NO_SHOW" : state.status().name());
                s.put("volunteer", state.volunteer());
                s.put("deadline", state.deadline()); s.put("serverTime", now);
                s.put("revision", state.revision());
                s.put("completionCount", state.events().stream().filter(e -> e.type().equals("COMPLETED")).count());
                s.put("events", state.events());
                x.put("state", s);
            }
            return x;
        }
    }
    private final Store store;
    private final Clock clock;
    private final long ttl;
    private final SecureRandom random = new SecureRandom();
    Workflow(Store store, Clock clock, long checkInSeconds) {
        this.store = store; this.clock = clock; this.ttl = Math.multiplyExact(checkInSeconds, 1000);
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
        var data = new byte[5]; random.nextBytes(data);
        return volunteer + "-" + HexFormat.of().withUpperCase().formatHex(data);
    }
    Result run(String path, String volunteer, String code) {
        // Read-modify-write with a revision condition in the store, never a JVM-local lock.
        for (int retry = 0; retry < 8; retry++) {
            var s = store.read();
            long now = clock.millis();
            State next;
            String accepted;
            String issued = null;
            switch (path) {
                case "state":
                    return new Result(200, "STATE", s, null, now);
                case "reset":
                    next = new State(s.revision() + 1, Status.OPEN, "-", 0, "-", "-", List.of());
                    accepted = "RESET";
                    break;
                case "claim":
                    if (!"A".equals(volunteer)) return rejected(400, "DEMO_VOLUNTEER_A_REQUIRED", s, now);
                    if (s.status() != Status.OPEN) return rejected(409, "ALREADY_ASSIGNED", s, now);
                    issued = token("A");
                    next = s.step(Status.CLAIMED, "A", now + ttl, digest(issued), "-", "CLAIMED", now);
                    accepted = "CLAIMED";
                    break;
                case "check-in":
                    if (s.status() != Status.CLAIMED || !s.volunteer().equals(volunteer) || s.missed(now))
                        return rejected(409, "CHECK_IN_NOT_AVAILABLE", s, now);
                    next = s.step(Status.CHECKED_IN, volunteer, 0, s.activeHash(), s.revokedHash(), "CHECKED_IN", now);
                    accepted = "CHECKED_IN";
                    break;
                case "reassign":
                    if (!"B".equals(volunteer)) return rejected(400, "DEMO_VOLUNTEER_B_REQUIRED", s, now);
                    if (!"A".equals(s.volunteer()) || !s.missed(now)) return rejected(409, "NO_REASSIGNABLE_NO_SHOW", s, now);
                    issued = token("B");
                    next = s.step(Status.CLAIMED, "B", now + ttl, digest(issued), s.activeHash(), "REASSIGNED", now);
                    accepted = "REASSIGNED";
                    break;
                case "pickup":
                    if (code == null || !code.matches("[AB]-[0-9A-F]{10}"))
                        return rejected(400, "INVALID_CODE_FORMAT", s, now);
                    if (matches(s.revokedHash(), code)) return rejected(409, "STALE_CODE", s, now);
                    if (s.status() == Status.COMPLETED) return rejected(409, "ALREADY_COMPLETED", s, now);
                    if (!matches(s.activeHash(), code)) return rejected(403, "WRONG_CODE", s, now);
                    if (s.missed(now)) return rejected(409, "CHECK_IN_DEADLINE_PASSED", s, now);
                    next = s.step(Status.COMPLETED, s.volunteer(), 0, "-", s.revokedHash(), "COMPLETED", now);
                    accepted = "COMPLETED";
                    break;
                default: return rejected(404, "UNKNOWN_ROUTE", s, now);
            }
            if (store.replace(s.revision(), next)) return new Result(200, accepted, next, issued, now);
        }
        return rejected(409, "BUSY_RETRY", store.read(), clock.millis());
    }
    private Result rejected(int status, String outcome, State state, long now) {
        return new Result(status, outcome, state, null, now);
    }
}
