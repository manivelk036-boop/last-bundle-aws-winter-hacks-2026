package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

class WorkflowTest {
    static final class AdjustableClock extends Clock {
        long now = 1700000000000L; // 2023-11-14T22:13:20Z
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return this; }
        public Instant instant() { return Instant.ofEpochMilli(now); }
    }

    static final class TestStore implements Workflow.Store {
        private final ConcurrentHashMap<String, Workflow.State> rows = new ConcurrentHashMap<>();

        public Workflow.State read(String bundleId) {
            return rows.getOrDefault(bundleId, Workflow.State.empty());
        }

        public boolean replace(String bundleId, long rev, Workflow.State updated) {
            if (rev == 0) {
                return rows.putIfAbsent(bundleId, updated) == null;
            }
            return rows.compute(bundleId, (k, existing) ->
                existing != null && existing.revision() == rev ? updated : existing
            ) == updated;
        }
    }

    final AdjustableClock clock = new AdjustableClock();
    final Workflow w = new Workflow(new TestStore(), clock, 12);

    @Test void boundaryAndReassignment() {
        String a = w.run("claim", "A", null).pickupCode();
        assertNotNull(a);
        assertEquals("ALREADY_ASSIGNED", w.run("claim", "A", null).outcome());
        clock.now += 11999;
        assertEquals("NO_REASSIGNABLE_NO_SHOW", w.run("reassign", "B", null).outcome());
        clock.now++;
        assertEquals("CHECK_IN_NOT_AVAILABLE", w.run("check-in", "A", null).outcome());
        assertEquals("CHECK_IN_DEADLINE_PASSED", w.run("pickup", null, a).outcome());
        String b = w.run("reassign", "B", null).pickupCode();
        assertNotNull(b);
        assertNotEquals(a, b);
        assertEquals("STALE_CODE", w.run("pickup", null, a).outcome());
        assertEquals("COMPLETED", w.run("pickup", null, b).outcome());
        assertEquals("ALREADY_COMPLETED", w.run("pickup", null, b).outcome());
        assertEquals(1L, w.run("state", null, null).state().events().stream().filter(e -> e.type().equals("COMPLETED")).count());
    }

    @Test void checkInPreventsNoShow() {
        var a = w.run("claim", "A", null).pickupCode();
        assertEquals("CHECK_IN_NOT_AVAILABLE", w.run("check-in", "B", null).outcome());
        assertEquals("CHECKED_IN", w.run("check-in", "A", null).outcome());
        clock.now += 86400000;
        assertEquals("NO_REASSIGNABLE_NO_SHOW", w.run("reassign", "B", null).outcome());
        assertEquals("COMPLETED", w.run("pickup", null, a).outcome());
    }

    @Test void invalidRequestCannotCompleteAndResetClearsRun() {
        assertEquals("DEMO_VOLUNTEER_A_REQUIRED", w.run("claim", "B", null).outcome());
        assertEquals("INVALID_CODE_FORMAT", w.run("pickup", null, "wrong").outcome());
        assertEquals("WRONG_CODE", w.run("pickup", null, "A-0123456789").outcome());
        var a = w.run("claim", "A", null);
        assertNotNull(a.pickupCode());
        String view = w.run("state", null, null).body().toString();
        assertFalse(view.contains(a.pickupCode()));
        assertFalse(view.contains(a.state().activeHash()));
        var reset = w.run("reset", null, null);
        assertTrue(reset.state().revision() > a.state().revision());
        assertTrue(reset.state().events().isEmpty());
        assertEquals("WRONG_CODE", w.run("pickup", null, a.pickupCode()).outcome());
    }

    @Test void bundleIsolationAndResetScope() {
        var c1 = w.run("claim", "BLANKET-001", "A", null);
        var c2 = w.run("claim", "BLANKET-002", "A", null);
        assertEquals(200, c1.code());
        assertEquals(200, c2.code());

        // Resetting BLANKET-001 leaves BLANKET-002 and BLANKET-003 untouched.
        assertEquals("RESET", w.run("reset", "BLANKET-001", null, null).outcome());
        assertEquals(Workflow.Status.OPEN, w.run("state", "BLANKET-001", null, null).state().status());
        assertEquals(Workflow.Status.CLAIMED, w.run("state", "BLANKET-002", null, null).state().status());
        assertEquals(Workflow.Status.OPEN, w.run("state", "BLANKET-003", null, null).state().status());

        // Unknown bundle rejected.
        assertEquals("UNKNOWN_BUNDLE", w.run("state", "BLANKET-999", null, null).outcome());
    }

    @Test void crossBundleCodeRejectionAndBackupChoiceC() {
        String code1 = w.run("claim", "BLANKET-001", "A", null).pickupCode();
        String code2A = w.run("claim", "BLANKET-002", "A", null).pickupCode();

        // Bundle 1's code cannot redeem Bundle 2.
        assertEquals("WRONG_CODE", w.run("pickup", "BLANKET-002", null, code1).outcome());

        // Bundle 2 misses check-in -> invalid backup rejected -> Backup C accepted.
        clock.now += 12000;
        assertEquals("INVALID_BACKUP_VOLUNTEER", w.run("reassign", "BLANKET-002", "Z", null).outcome());
        var reassignedC = w.run("reassign", "BLANKET-002", "C", null);
        assertEquals(200, reassignedC.code());
        String code2C = reassignedC.pickupCode();
        assertTrue(code2C.startsWith("C-"));

        // Old code A revoked in the same conditional update; Bundle 1 code still rejected on Bundle 2.
        assertEquals("STALE_CODE", w.run("pickup", "BLANKET-002", null, code2A).outcome());
        assertEquals("WRONG_CODE", w.run("pickup", "BLANKET-002", null, code1).outcome());

        // Check in C and race replacement code twice -> single completion & single audit event.
        assertEquals("CHECKED_IN", w.run("check-in", "BLANKET-002", "C", null).outcome());
        assertEquals("COMPLETED", w.run("pickup", "BLANKET-002", null, code2C).outcome());
        assertEquals("ALREADY_COMPLETED", w.run("pickup", "BLANKET-002", null, code2C).outcome());

        var b2 = w.run("state", "BLANKET-002", null, null).state();
        assertEquals("C", b2.volunteer());
        assertEquals(1L, b2.events().stream().filter(e -> e.type().equals("COMPLETED")).count());
        assertEquals(1L, b2.events().stream().filter(e -> e.type().equals("REASSIGNED") && e.volunteer().equals("C")).count());
    }

    @Test void concurrentReplacementRedemptionProducesSingleCompletion() throws Exception {
        w.run("claim", "BLANKET-003", "A", null);
        clock.now += 12000;
        String code3B = w.run("reassign", "BLANKET-003", "B", null).pickupCode();
        w.run("check-in", "BLANKET-003", "B", null);

        var pool = Executors.newFixedThreadPool(2);
        var gate = new CountDownLatch(1);
        Callable<Workflow.Result> attempt = () -> {
            gate.await(5, TimeUnit.SECONDS);
            return w.run("pickup", "BLANKET-003", null, code3B);
        };
        var f1 = pool.submit(attempt);
        var f2 = pool.submit(attempt);
        gate.countDown();
        var r1 = f1.get(5, TimeUnit.SECONDS);
        var r2 = f2.get(5, TimeUnit.SECONDS);
        pool.shutdown();

        var outcomes = Set.of(r1.outcome(), r2.outcome());
        assertEquals(Set.of("COMPLETED", "ALREADY_COMPLETED"), outcomes);
        var b3 = w.run("state", "BLANKET-003", null, null).state();
        assertEquals(1L, b3.events().stream().filter(e -> e.type().equals("COMPLETED")).count());
    }

    @Test void historyCsvExcludesSecretsAndEscapesFields() {
        String code1 = w.run("claim", "BLANKET-001", "A", null).pickupCode();
        clock.now += 12000;
        String code1C = w.run("reassign", "BLANKET-001", "C", null).pickupCode();
        w.run("check-in", "BLANKET-001", "C", null);
        w.run("pickup", "BLANKET-001", null, code1C);

        var csvAll = w.historyCsv("all");
        assertEquals(200, csvAll.code());
        String body = csvAll.csvBody();
        assertTrue(body.startsWith("bundle_id,category,item_name,quantity,unit,pickup_location,cutoff_min,status,assigned_volunteer,last_recorded_utc\n"));
        assertTrue(body.contains("BLANKET-001,Winter Essentials,Blanket Bundle,12,blankets,Winter Drive Desk,"));
        assertTrue(body.contains(",COMPLETED,Backup C · Omar (South),2023-11-14T22:13:32Z"));
        assertTrue(body.contains("BLANKET-002,Food Kits,Sealed Food Kit,8,sealed shelf-stable boxes,East Warming Center,"));
        assertTrue(body.contains("BLANKET-003,Hygiene Kits,Hygiene Kit,15,kits,South Transit Hub,"));
        assertFalse(body.contains(code1));
        assertFalse(body.contains(code1C));
        assertFalse(body.contains(Workflow.digest(code1C)));
        assertFalse(body.toLowerCase().contains("@"));

        // Date filter selects only matching UTC date
        var csvMatch = w.historyCsv("2023-11-14");
        assertEquals(200, csvMatch.code());
        assertTrue(csvMatch.csvBody().contains("BLANKET-001"));
        assertFalse(csvMatch.csvBody().contains("BLANKET-002"));

        var csvEmpty = w.historyCsv("2026-12-17");
        assertEquals(200, csvEmpty.code());
        assertEquals("bundle_id,category,item_name,quantity,unit,pickup_location,cutoff_min,status,assigned_volunteer,last_recorded_utc\n", csvEmpty.csvBody());

        assertEquals(400, w.historyCsv("not-a-date").code());
        assertEquals("\"hello, \"\"world\"\"\"", Workflow.csvEscape("hello, \"world\""));
    }

    @Test void deadlineAwareRankingExcludesBusyVolunteerAndRecommendsC() {
        // B holds an active pickup on BLANKET-001
        w.run("claim", "BLANKET-001", "A", null);
        clock.now += 12000;
        var bCode1 = w.run("reassign", "BLANKET-001", "B", null);
        assertEquals(200, bCode1.code());
        assertEquals(200, w.run("check-in", "BLANKET-001", "B", null).code());

        // BLANKET-002 misses check-in -> B must be excluded (busy on BLANKET-001), C recommended (~4m before closing)
        w.run("claim", "BLANKET-002", "A", null);
        clock.now += 12000;
        var state2 = w.run("state", "BLANKET-002", null, null);
        @SuppressWarnings("unchecked")
        var options = (List<Map<String, Object>>) state2.view().get("backupOptions");
        assertEquals(2, options.size());
        var first = options.get(0);
        var second = options.get(1);
        assertEquals("C", first.get("id"));
        assertEquals(true, first.get("eligible"));
        assertEquals(true, first.get("recommended"));
        assertEquals(4, first.get("slackMinutes"));

        assertEquals("B", second.get("id"));
        assertEquals(false, second.get("eligible"));
        assertEquals("Conflicting active pickup on BLANKET-001", second.get("exclusionReason"));

        // Server re-checks eligibility on assignment and rejects busy B with 409 BACKUP_CONFLICT
        var rejectBusy = w.run("reassign", "BLANKET-002", "B", null);
        assertEquals(409, rejectBusy.code());
        assertEquals("BACKUP_CONFLICT", rejectBusy.outcome());

        // Assigning recommended C succeeds and revokes A's old code
        var assignC = w.run("reassign", "BLANKET-002", "C", null);
        assertEquals(200, assignC.code());
    }

    @Test void noEligibleBackupRequiresExplicitWindowExtension() {
        w.run("claim", "BLANKET-003", "A", null);
        clock.now += 12000;
        // Tighten cutoff to 4 min -> neither B (6m) nor C (10m) can arrive in time
        var tight = w.run("set-cutoff", "BLANKET-003", null, "4");
        assertEquals(200, tight.code());
        assertEquals(false, tight.view().get("hasEligibleBackup"));

        // Server blocks assignment until coordinator confirms a new window
        var blockedB = w.run("reassign", "BLANKET-003", "B", null);
        assertEquals(409, blockedB.code());
        assertEquals("BACKUP_CANNOT_MAKE_CUTOFF", blockedB.outcome());

        var blockedC = w.run("reassign", "BLANKET-003", "C", null);
        assertEquals(409, blockedC.code());
        assertEquals("BACKUP_CANNOT_MAKE_CUTOFF", blockedC.outcome());

        // Coordinator explicitly extends window (+15m) -> B and C become eligible
        var extended = w.run("extend-window", "BLANKET-003", null, null);
        assertEquals(200, extended.code());
        assertEquals("WINDOW_EXTENDED", extended.outcome());
        assertEquals(true, extended.view().get("hasEligibleBackup"));

        var assignedB = w.run("reassign", "BLANKET-003", "B", null);
        assertEquals(200, assignedB.code());
    }

    @Test void aidPickupCreationAllCategoriesAndLegacyCompatibility() {
        assertEquals(8, Workflow.CATEGORIES.size());
        assertEquals("INVALID_CATEGORY", w.createPickup("Perishables", "Fresh Milk", 5, "jugs", "North Desk", 15).outcome());
        assertEquals("INVALID_QUANTITY", w.createPickup("School Supplies", "Backpacks", 0, "packs", "North Annex", 18).outcome());

        var created = w.createPickup("School Supplies", "Backpack & Notebook Kit", 20, "packs", "North School Annex", 18);
        assertEquals(201, created.code());
        assertEquals("CREATED", created.outcome());
        String aidId = created.bundleId();
        assertEquals("AID-004", aidId);

        // Listed across queue reads and persists full category/item/unit/pickup metadata
        @SuppressWarnings("unchecked")
        var listed = (List<Map<String, Object>>) w.listBundles().get("bundles");
        var found = listed.stream().filter(b -> aidId.equals(b.get("bundle"))).findFirst().orElseThrow();
        assertEquals("School Supplies", found.get("category"));
        assertEquals("Backpack & Notebook Kit", found.get("itemName"));
        assertEquals(20, found.get("quantity"));
        assertEquals(20, found.get("blankets"));
        assertEquals("packs", found.get("unit"));
        assertEquals("North School Annex", found.get("pickup"));
        assertEquals(18, found.get("defaultCutoffMinutes"));

        // Reset preserves custom pickup metadata, and deadline-aware flow still works end to end
        assertEquals("RESET", w.run("reset", aidId, null, null).outcome());
        String codeA = w.run("claim", aidId, "A", null).pickupCode();
        clock.now += 12000;
        String codeB = w.run("reassign", aidId, "B", null).pickupCode();
        assertEquals("STALE_CODE", w.run("pickup", aidId, null, codeA).outcome());
        assertEquals("CHECKED_IN", w.run("check-in", aidId, "B", null).outcome());
        assertEquals("COMPLETED", w.run("pickup", aidId, null, codeB).outcome());
        assertEquals("ALREADY_COMPLETED", w.run("pickup", aidId, null, codeB).outcome());

        // Legacy row without new metadata fields still resolves default blanket details cleanly
        var legacyStore = new TestStore();
        legacyStore.replace("BLANKET-001", 0L, new Workflow.State(
            1L, Workflow.Status.OPEN, "-", 0L, "-", "-", List.of(), 0L
        ));
        var legacyWorkflow = new Workflow(legacyStore, clock, 12);
        var legacyView = legacyWorkflow.run("state", "BLANKET-001", null, null).view();
        assertEquals("Winter Essentials", legacyView.get("category"));
        assertEquals("Blanket Bundle", legacyView.get("itemName"));
        assertEquals(12, legacyView.get("quantity"));
        assertEquals("blankets", legacyView.get("unit"));
    }
}
