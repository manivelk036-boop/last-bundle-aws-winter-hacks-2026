package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.*;

class PilotServiceTest {
    static final class MemoryRawStore implements PilotService.RawStore {
        private record Entry(long rev, String payload) {}
        private final ConcurrentHashMap<String, Entry> rows = new ConcurrentHashMap<>();

        @Override public PilotService.RawRow readRaw(String id) {
            var e = rows.get(id);
            return e == null ? new PilotService.RawRow(0L, null) : new PilotService.RawRow(e.rev(), e.payload());
        }

        @Override public boolean replaceRaw(String id, long expectedRevision, String payloadJson) {
            if (expectedRevision == 0) {
                return rows.putIfAbsent(id, new Entry(1L, payloadJson)) == null;
            }
            var next = new Entry(expectedRevision + 1, payloadJson);
            return rows.compute(id, (k, existing) ->
                existing != null && existing.rev() == expectedRevision ? next : existing
            ) == next;
        }

        @Override public boolean deleteRaw(String id) {
            return rows.remove(id) != null;
        }
    }

    @Test void startsEmptyEnforcesPermissionsAndRedactsAddressesAndCodes() throws Exception {
        var store = new MemoryRawStore();
        var clock = new WorkflowTest.AdjustableClock();
        var pilot = new PilotService(store, clock);

        // Unauthenticated status shows uninitialized, zero data
        assertEquals(false, pilot.status().body().get("initialized"));
        assertEquals("UNAUTHENTICATED", assertThrows(PilotService.AuthError.class, () -> pilot.coordinatorDashboard(null)).outcome);
        assertEquals("UNAUTHENTICATED", assertThrows(PilotService.AuthError.class, () -> pilot.volunteerMe("bad-token")).outcome);

        // Coordinator initializes workspace -> starts empty (0 vols, 0 pickups, 0 shifts)
        var setup = pilot.setup("Northside Mutual Aid", "coord-9942");
        assertEquals(201, setup.code());
        String coordToken = (String) setup.body().get("token");

        var dash0 = pilot.coordinatorDashboard(coordToken).body();
        assertEquals(0, ((List<?>) dash0.get("volunteers")).size());
        assertEquals(0, ((List<?>) dash0.get("pickups")).size());
        assertEquals(0, ((List<?>) dash0.get("shifts")).size());
        assertEquals(8, ((List<?>) dash0.get("categories")).size());

        // Onboard 2 synthetic volunteers
        var v1 = pilot.createVolunteer(coordToken, "Samira K.", "North", 6);
        var v2 = pilot.createVolunteer(coordToken, "Devon R.", "East", 12);
        String v1Id = (String) v1.body().get("volunteerId");
        String v1Pin = (String) v1.body().get("volunteerPin");
        String v2Id = (String) v2.body().get("volunteerId");
        String v2Pin = (String) v2.body().get("volunteerPin");

        String v1Token = (String) pilot.authVolunteer(v1Id, v1Pin).body().get("token");
        String v2Token = (String) pilot.authVolunteer(v2Id, v2Pin).body().get("token");

        // Volunteer cannot call coordinator endpoints; Coordinator cannot call volunteer endpoints
        assertEquals("FORBIDDEN", assertThrows(PilotService.AuthError.class, () -> pilot.coordinatorDashboard(v1Token)).outcome);
        assertEquals("FORBIDDEN", assertThrows(PilotService.AuthError.class, () -> pilot.createPickup(v1Token, "Food Kits", "X", 1, "box", null, "Addr", "Area", "Inst", 5, 5, 30)).outcome);
        assertEquals("FORBIDDEN", assertThrows(PilotService.AuthError.class, () -> pilot.volunteerMe(coordToken)).outcome);

        // Coordinator creates pickup with aid type, quantity, pickup window, and handoff instructions
        var created = pilot.createPickup(
            coordToken, "Food Kits", "Sealed Shelf-Stable Box", 10, "sealed boxes",
            "Maple Community Pantry", "742 Oak Desk B", "North District",
            "Ring bell at loading door B", 5, 10, 45
        );
        assertEquals(201, created.code());
        @SuppressWarnings("unchecked")
        String p1 = (String) ((Map<String, Object>) created.body().get("pickup")).get("id");

        // Coordinator offers to VOL-001
        assertEquals(200, pilot.coordinatorOffer(coordToken, p1, v1Id).code());

        // VOL-002 sees zero pickups; VOL-001 sees offer with REDACTED address/instructions until accepted
        assertEquals(0, ((List<?>) pilot.volunteerMe(v2Token).body().get("pickups")).size());
        @SuppressWarnings("unchecked")
        var v1List = (List<Map<String, Object>>) pilot.volunteerMe(v1Token).body().get("pickups");
        assertEquals(1, v1List.size());
        assertEquals(false, v1List.get(0).get("addressVisible"));
        assertNull(v1List.get(0).get("pickupAddress"));
        assertNull(v1List.get(0).get("handoffInstructions"));
        assertEquals("FORBIDDEN", pilot.volunteerRespondOffer(v2Token, p1, true).body().get("outcome"));

        // VOL-001 accepts -> receives single code and reveals exact address + instructions; coordinator NEVER sees code
        var accepted1 = pilot.volunteerRespondOffer(v1Token, p1, true);
        assertEquals(200, accepted1.code());
        String code1 = (String) accepted1.body().get("pickupCode");
        assertNotNull(code1);
        @SuppressWarnings("unchecked")
        var acceptedView = (Map<String, Object>) accepted1.body().get("pickup");
        assertEquals("742 Oak Desk B", acceptedView.get("pickupAddress"));
        assertEquals("Ring bell at loading door B", acceptedView.get("handoffInstructions"));
        assertFalse(pilot.coordinatorDashboard(coordToken).body().toString().contains(code1));

        // Missed check-in: 10 minutes pass -> VOL-001 cannot check in, pickup moves to NO_SHOW & address redacted
        clock.now += 10 * 60_000L;
        assertEquals("CHECK_IN_DEADLINE_PASSED", pilot.volunteerCheckIn(v1Token, p1).body().get("outcome"));

        // Coordinator sees VOL-002 eligible before remaining 35m cutoff -> offers to VOL-002 (revokes code1)
        assertEquals(200, pilot.coordinatorOffer(coordToken, p1, v2Id).code());
        var accepted2 = pilot.volunteerRespondOffer(v2Token, p1, true);
        assertEquals(200, accepted2.code());
        String code2 = (String) accepted2.body().get("pickupCode");
        assertNotEquals(code1, code2);
        assertEquals(200, pilot.volunteerCheckIn(v2Token, p1).code());

        // Old code rejected (409 STALE_CODE); concurrent verification produces exactly 1 completion
        assertEquals("STALE_CODE", pilot.coordinatorVerifyHandoff(coordToken, p1, code1).body().get("outcome"));

        var pool = Executors.newFixedThreadPool(2);
        var gate = new CountDownLatch(1);
        Callable<PilotService.Reply> verifyAttempt = () -> {
            gate.await(5, TimeUnit.SECONDS);
            return pilot.coordinatorVerifyHandoff(coordToken, p1, code2);
        };
        var f1 = pool.submit(verifyAttempt);
        var f2 = pool.submit(verifyAttempt);
        gate.countDown();
        var r1 = f1.get(5, TimeUnit.SECONDS);
        var r2 = f2.get(5, TimeUnit.SECONDS);
        pool.shutdown();
        assertEquals(Set.of("COMPLETED", "ALREADY_COMPLETED"),
            Set.of((String) r1.body().get("outcome"), (String) r2.body().get("outcome")));

        // Verify persistence across simulated server restart (fresh PilotService instance on same RawStore)
        var restarted = new PilotService(store, clock);
        var dashAfterRestart = restarted.coordinatorDashboard(coordToken).body();
        assertEquals("Northside Mutual Aid", dashAfterRestart.get("workspaceName"));
        @SuppressWarnings("unchecked")
        var pickupsAfter = (List<Map<String, Object>>) dashAfterRestart.get("pickups");
        assertEquals("COMPLETED", pickupsAfter.get(0).get("status"));
        assertEquals(1, pickupsAfter.get(0).get("completionCount"));

        // Verify pickup CSV contains address & neededBy, and excludes codes/hashes/shifts
        String csv = restarted.coordinatorHistoryCsv(coordToken, "all").csvBody();
        assertTrue(csv.contains("742 Oak Desk B"));
        assertTrue(csv.contains("Maple Community Pantry"));
        assertFalse(csv.contains(code1));
        assertFalse(csv.contains(code2));
        assertFalse(csv.contains(PilotService.sha256(code2)));
    }

    @Test void offerExpiryDeclineAndShiftLifecycleInPilotMode() {
        var store = new MemoryRawStore();
        var clock = new WorkflowTest.AdjustableClock();
        var pilot = new PilotService(store, clock);

        String coordToken = (String) pilot.setup("Oakridge Aid", "pass-1234").body().get("token");
        var v1 = pilot.createVolunteer(coordToken, "Nadia", "West", 8);
        String v1Id = (String) v1.body().get("volunteerId");
        String v1Token = (String) pilot.authVolunteer(v1Id, (String) v1.body().get("volunteerPin")).body().get("token");

        var created = pilot.createPickup(
            coordToken, "Winter Essentials", "Thermal Coat Pack", 6, "packs",
            null, "18 Cedar Way", "West Side", "Side porch tote", 2, 5, 30
        );
        @SuppressWarnings("unchecked")
        String pId = (String) ((Map<String, Object>) created.body().get("pickup")).get("id");

        // Decline resets to NO_SHOW with HIGH risk and zero code
        assertEquals(200, pilot.coordinatorOffer(coordToken, pId, v1Id).code());
        assertEquals("OFFER_DECLINED", pilot.volunteerRespondOffer(v1Token, pId, false).body().get("outcome"));

        // Expiry: advance clock 2m -> accept fails 409 OFFER_EXPIRED
        assertEquals(200, pilot.coordinatorOffer(coordToken, pId, v1Id).code());
        clock.now += 2 * 60_000L;
        assertEquals("OFFER_EXPIRED", pilot.volunteerRespondOffer(v1Token, pId, true).body().get("outcome"));

        // Pilot Volunteer Shifts: create Tutoring shift -> volunteer claims, checks in, finishes -> not in CSV
        var sh = pilot.coordinatorCreateShift(coordToken, "Tutoring", "Reading Table", "Sat 10:00-12:00", "Branch Library", null);
        assertEquals(201, sh.code());
        @SuppressWarnings("unchecked")
        String shiftId = (String) ((Map<String, Object>) sh.body().get("shift")).get("shiftId");
        assertEquals("CLAIMED", pilot.volunteerShiftAction(v1Token, shiftId, "claim").body().get("outcome"));
        assertEquals("CHECKED_IN", pilot.volunteerShiftAction(v1Token, shiftId, "check-in").body().get("outcome"));
        assertEquals("FINISHED", pilot.volunteerShiftAction(v1Token, shiftId, "finish").body().get("outcome"));

        String csv = pilot.coordinatorHistoryCsv(coordToken, "all").csvBody();
        assertFalse(csv.contains(shiftId));
        assertFalse(csv.contains("Tutoring"));

        // Accept another pickup -> verify ADDRESS_REVEALED audit event recorded
        assertEquals(200, pilot.coordinatorOffer(coordToken, pId, v1Id).code());
        assertEquals(200, pilot.volunteerRespondOffer(v1Token, pId, true).code());
        @SuppressWarnings("unchecked")
        var dashPickups = (List<Map<String, Object>>) pilot.coordinatorDashboard(coordToken).body().get("pickups");
        @SuppressWarnings("unchecked")
        var evs = (List<Map<String, Object>>) dashPickups.get(0).get("events");
        assertTrue(evs.stream().anyMatch(e -> "ADDRESS_REVEALED".equals(e.get("type"))));

        // Cannot remove volunteer while holding active pickup
        assertEquals(409, pilot.coordinatorRemoveVolunteer(coordToken, v1Id).code());
        // Add & cleanly remove idle backup volunteer + export JSON + delete workspace with wrong then right passcode
        var v2 = pilot.createVolunteer(coordToken, "Devon", "East", 5);
        String v2Id = (String) v2.body().get("volunteerId");
        assertEquals(200, pilot.coordinatorRemoveVolunteer(coordToken, v2Id).code());

        var export = pilot.coordinatorExport(coordToken);
        assertEquals(200, export.code());
        assertEquals("WORKSPACE_EXPORT", export.body().get("outcome"));

        assertEquals(403, pilot.coordinatorDeleteWorkspace(coordToken, "wrong-pass").code());
        assertEquals(200, pilot.coordinatorDeleteWorkspace(coordToken, "pass-1234").code());
        assertEquals(false, pilot.status().body().get("initialized"));
        assertEquals("UNAUTHENTICATED", assertThrows(PilotService.AuthError.class, () -> pilot.volunteerMe(v1Token)).outcome);
    }
}
