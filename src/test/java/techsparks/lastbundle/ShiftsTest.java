package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;

class ShiftsTest {
    @Test void shiftLifecyclePersistsWithoutPickupCodesOrCsvLeak() {
        var store = new WorkflowTest.TestStore();
        var clock = new WorkflowTest.AdjustableClock();
        var shifts = new Shifts(store, clock);
        var bundles = new Workflow(store, clock, 12);

        @SuppressWarnings("unchecked")
        var listed = (List<Map<String, Object>>) shifts.listShifts().get("shifts");
        assertEquals(3, listed.size());
        assertEquals(List.of("Tutoring", "Elderly Visits", "Community Clean-up"),
            listed.stream().map(s -> (String) s.get("category")).toList());

        // Cannot check in or finish before claim
        assertEquals("SHIFT_NOT_CLAIMED", shifts.run("check-in", "SHIFT-001", "A").outcome());
        assertEquals("SHIFT_NOT_CHECKED_IN", shifts.run("finish", "SHIFT-001", null).outcome());

        // Claim -> never issues a pickup code or active hash
        var claimed = shifts.run("claim", "SHIFT-001", "B");
        assertEquals(200, claimed.code());
        assertEquals("CLAIMED", claimed.outcome());
        assertNull(claimed.pickupCode());
        assertFalse(claimed.body().containsKey("pickupCode"));
        assertEquals("-", claimed.state().activeHash());

        // Check in -> finish
        clock.now += 5000;
        var checkedIn = shifts.run("check-in", "SHIFT-001", "B");
        assertEquals(200, checkedIn.code());
        assertEquals("CHECKED_IN", checkedIn.outcome());

        clock.now += 5000;
        var finished = shifts.run("finish", "SHIFT-001", null);
        assertEquals(200, finished.code());
        assertEquals("FINISHED", finished.outcome());
        assertEquals("SHIFT_ALREADY_FINISHED", shifts.run("finish", "SHIFT-001", null).outcome());

        // State persists cleanly across reads without contact PII or shift rows in pickup CSV
        var persisted = shifts.run("state", "SHIFT-001", null).view();
        assertEquals("COMPLETED", persisted.get("status"));
        assertEquals("Maya (North)", persisted.get("volunteerLabel"));
        String csv = bundles.historyCsv("all").csvBody();
        assertFalse(csv.contains("SHIFT-001"));
        assertFalse(csv.contains("Tutoring"));
        assertFalse(csv.contains("@"));
    }
}
