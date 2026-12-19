package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;

/**
 * Map/coordinate privacy + health/workspace-sync contract tests.
 * No AWS needed: in-memory raw store, same style as PilotServiceTest.
 */
class MapPrivacyTest {

    @Test void coordinateValidationAcceptsBoundsAndRejectsBadPairs() {
        assertTrue(Coordinates.isValidPair(null, null));
        assertTrue(Coordinates.isValidPair(13.0827, 80.2707));
        assertTrue(Coordinates.isValidPair(-90.0, -180.0));
        assertTrue(Coordinates.isValidPair(90.0, 180.0));
        assertFalse(Coordinates.isValidPair(90.0001, 80.0));
        assertFalse(Coordinates.isValidPair(-90.0001, 80.0));
        assertFalse(Coordinates.isValidPair(13.0, 180.0001));
        assertFalse(Coordinates.isValidPair(13.0, -180.0001));
        assertFalse(Coordinates.isValidPair(13.0, null));
        assertFalse(Coordinates.isValidPair(null, 80.0));
        assertFalse(Coordinates.isValidPair(Double.NaN, 80.0));
        assertFalse(Coordinates.isValidPair(13.0, Double.POSITIVE_INFINITY));
    }

    @Test void approximatePointIsNearButNeverTheExactPin() {
        double[][] points = {
            {13.0827, 80.2707},
            {13.085, 80.27},       // exactly on the 0.005 grid
            {13.0851, 80.2701},    // just off the grid centre
            {-33.8688, 151.2093},
            {89.999, 179.999},
            {-89.999, -179.999},
        };
        for (double[] point : points) {
            double[] approx = Coordinates.approximatePoint(point[0], point[1]);
            assertTrue(Coordinates.isValidPair(approx[0], approx[1]), Arrays.toString(approx));
            assertTrue(Math.abs(approx[0] - point[0]) <= 0.005, "lat drift " + Arrays.toString(approx));
            assertTrue(Math.abs(approx[1] - point[1]) <= 0.005, "lng drift " + Arrays.toString(approx));
            boolean coincides = Math.abs(approx[0] - point[0]) < 0.001
                && Math.abs(approx[1] - point[1]) < 0.001;
            assertFalse(coincides, "approx must not coincide with exact " + Arrays.toString(point));
        }
    }

    @Test void viewGatesExactPinBehindVisibilityFlag() {
        var hidden = Coordinates.view(13.0827, 80.2707, false);
        assertNull(hidden.get("latitude"));
        assertNull(hidden.get("longitude"));
        assertEquals(true, hidden.get("coordinatesApproximate"));
        @SuppressWarnings("unchecked")
        var approximate = (Map<String, Object>) hidden.get("approximate");
        assertNotNull(approximate);
        assertNotEquals(13.0827, approximate.get("latitude"));
        assertEquals(Coordinates.APPROX_RADIUS_METERS, approximate.get("radiusMeters"));
        assertFalse(hidden.toString().contains("13.0827"));
        assertFalse(hidden.toString().contains("80.2707"));

        var visible = Coordinates.view(13.0827, 80.2707, true);
        assertEquals(13.0827, visible.get("latitude"));
        assertEquals(80.2707, visible.get("longitude"));
        assertEquals(false, visible.get("coordinatesApproximate"));

        var noPin = Coordinates.view(null, null, false);
        assertNull(noPin.get("latitude"));
        assertNull(noPin.get("approximate"));
    }

    @Test void pilotPickupRedactsPinUntilAcceptThenReveals() {
        var store = new PilotServiceTest.MemoryRawStore();
        var clock = new WorkflowTest.AdjustableClock();
        var pilot = new PilotService(store, clock);
        String coordToken = (String) pilot.setup("Map Aid", "pass-1234").body().get("token");
        var v1 = pilot.createVolunteer(coordToken, "Samira K.", "North", 6);
        String v1Id = (String) v1.body().get("volunteerId");
        String v1Token = (String) pilot.authVolunteer(v1Id, (String) v1.body().get("volunteerPin")).body().get("token");

        // Invalid coordinates rejected with the existing error style.
        var invalid = pilot.createPickup(coordToken, "Food Kits", "Box", 1, "box", null,
            "742 Oak Desk B", "North District", "Ring bell", 5, 10, 45, 91.0, 80.0);
        assertEquals(400, invalid.code());
        assertEquals("INVALID_COORDINATES", invalid.body().get("outcome"));
        var halfPair = pilot.createPickup(coordToken, "Food Kits", "Box", 1, "box", null,
            "742 Oak Desk B", "North District", "Ring bell", 5, 10, 45, 13.0827, null);
        assertEquals("INVALID_COORDINATES", halfPair.body().get("outcome"));

        var created = pilot.createPickup(coordToken, "Food Kits", "Sealed Box", 10, "boxes",
            "Maple Pantry", "742 Oak Desk B", "North District", "Ring bell",
            5, 10, 45, 13.0827, 80.2707);
        assertEquals(201, created.code());
        @SuppressWarnings("unchecked")
        var coordView = (Map<String, Object>) created.body().get("pickup");
        String pickupId = (String) coordView.get("id");
        // Coordinator entered the pin, so the coordinator sees it exactly.
        assertEquals(13.0827, coordView.get("latitude"));
        assertEquals(false, coordView.get("coordinatesApproximate"));

        assertEquals(200, pilot.coordinatorOffer(coordToken, pickupId, v1Id).code());
        @SuppressWarnings("unchecked")
        var offerList = (List<Map<String, Object>>) pilot.volunteerMe(v1Token).body().get("pickups");
        var offer = offerList.get(0);
        assertEquals(false, offer.get("addressVisible"));
        assertNull(offer.get("pickupAddress"));
        assertNull(offer.get("latitude"));
        assertNull(offer.get("longitude"));
        assertEquals(true, offer.get("coordinatesApproximate"));
        assertNotNull(offer.get("approximate"));
        assertFalse(offer.toString().contains("13.0827"));
        assertFalse(offer.toString().contains("80.2707"));
        assertFalse(offer.toString().contains("742 Oak"));

        var accepted = pilot.volunteerRespondOffer(v1Token, pickupId, true);
        assertEquals(200, accepted.code());
        @SuppressWarnings("unchecked")
        var acceptedView = (Map<String, Object>) accepted.body().get("pickup");
        assertEquals("742 Oak Desk B", acceptedView.get("pickupAddress"));
        assertEquals(13.0827, acceptedView.get("latitude"));
        assertEquals(80.2707, acceptedView.get("longitude"));
        assertEquals(false, acceptedView.get("coordinatesApproximate"));

        // CSV export never carries coordinates.
        String csv = pilot.coordinatorHistoryCsv(coordToken, "all").csvBody();
        assertFalse(csv.contains("13.0827"));
        assertFalse(csv.contains("80.2707"));
        assertFalse(csv.toLowerCase().contains("latitude"));
    }

    @Test void demoWorkflowRedactsPinUntilClaimed() {
        var clock = new WorkflowTest.AdjustableClock();
        var workflow = new Workflow(new WorkflowTest.TestStore(), clock, 12, 12);

        var invalid = workflow.createPickup("Food Kits", "Box", 1, "box", "North Desk", 15, null, 13.0, 181.0);
        assertEquals(400, invalid.code());
        assertEquals("INVALID_COORDINATES", invalid.outcome());

        var created = workflow.createPickup("Food Kits", "Sealed Box", 4, "boxes",
            "North Desk", 15, null, 13.0827, 80.2707);
        assertEquals(201, created.code());
        assertNull(created.view().get("latitude"));
        assertEquals(true, created.view().get("coordinatesApproximate"));
        assertNotNull(created.view().get("approximate"));
        assertFalse(created.view().toString().contains("13.0827"));

        String bundleId = (String) created.view().get("bundle");
        var claimed = workflow.run("claim", bundleId, "A", null);
        assertEquals(200, claimed.code());
        assertEquals(13.0827, claimed.view().get("latitude"));
        assertEquals(false, claimed.view().get("coordinatesApproximate"));

        // History CSV carries the location name only, never coordinates.
        String csv = workflow.historyCsv("all").csvBody();
        assertFalse(csv.contains("13.0827"));
        assertFalse(csv.contains("80.2707"));
    }

    @Test void healthEndpointNeedsNoStore() throws Exception {
        var reply = Handler.dispatch("GET", "/api/health", "{}");
        assertEquals(200, reply.status());
        assertTrue(reply.body().contains("\"status\":\"ok\""));
        assertTrue(reply.body().contains("\"service\":\"last-bundle\""));
        assertTrue(reply.body().contains("\"time\""));
        assertEquals(405, Handler.dispatch("POST", "/api/health", "{}").status());
    }

    @Test void workspaceSyncStoresExactButOnlyReturnsRedacted() throws Exception {
        var sync = new WorkspaceSync(new PilotServiceTest.MemoryRawStore());
        var json = DynamoStore.JSON;

        var empty = sync.listPickups();
        assertEquals(200, empty.code());
        assertEquals(0, empty.body().get("count"));

        String payload = """
            [
              {"id":"ws-1","category":"Winter Essentials","items":"Blanket Bundle","quantity":12,
               "unit":"blankets","areaHint":"North District","exactAddress":"742 Oak Desk B",
               "instructions":"Ring bell","latitude":13.0827,"longitude":80.2707,
               "deadline":1893456000000,"status":"AWAITING_ACCEPTANCE"},
              {"id":"ws-2","category":"Food Kits","itemName":"Sealed Box","areaHint":"East Side",
               "pickupAddress":"18 Cedar Way","status":"READY"}
            ]
            """;
        var posted = sync.syncPickups(json.readTree(payload), 1_700_000_000_000L);
        assertEquals(200, posted.code());
        assertEquals("WORKSPACE_PICKUPS_SYNCED", posted.body().get("outcome"));
        assertEquals(2, posted.body().get("count"));
        assertEquals(2, posted.body().get("stored"));
        assertFalse(posted.body().toString().contains("742 Oak"));
        assertFalse(posted.body().toString().contains("13.0827"));
        assertFalse(posted.body().toString().contains("Ring bell"));

        var listed = sync.listPickups();
        assertEquals(2, listed.body().get("count"));
        @SuppressWarnings("unchecked")
        var pickups = (List<Map<String, Object>>) listed.body().get("pickups");
        var first = pickups.get(0);
        assertEquals("Blanket Bundle", first.get("itemName"));
        assertEquals("North District", first.get("areaHint"));
        assertEquals(false, first.get("addressVisible"));
        assertNull(first.get("exactAddress"));
        assertNull(first.get("latitude"));
        assertEquals(true, first.get("coordinatesApproximate"));
        assertNotNull(first.get("approximate"));
        assertEquals(1893456000000L, first.get("deadlineAt"));
        assertFalse(listed.body().toString().contains("18 Cedar"));
        assertFalse(listed.body().toString().contains("80.2707"));

        // Sync replaces the set; invalid entries reject the whole sync.
        var badCoords = sync.syncPickups(json.readTree(
            "[{\"id\":\"ws-3\",\"items\":\"Box\",\"latitude\":-91,\"longitude\":80}]"), 2L);
        assertEquals(400, badCoords.code());
        assertEquals("INVALID_COORDINATES", badCoords.body().get("outcome"));
        assertEquals(2, sync.listPickups().body().get("count"));

        var notArray = sync.syncPickups(json.readTree("{\"id\":\"ws-1\"}"), 3L);
        assertEquals(400, notArray.code());
        assertEquals("INVALID_WORKSPACE_PICKUPS", notArray.body().get("outcome"));

        var duplicate = sync.syncPickups(json.readTree(
            "[{\"id\":\"ws-1\",\"items\":\"A\"},{\"id\":\"ws-1\",\"items\":\"B\"}]"), 4L);
        assertEquals(400, duplicate.code());

        var replaced = sync.syncPickups(json.readTree("[]"), 5L);
        assertEquals(200, replaced.code());
        assertEquals(0, sync.listPickups().body().get("count"));
    }
}
