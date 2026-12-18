package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;

/**
 * Records/audit sync contract tests: validation, append-only dedupe,
 * whitelist stripping of sensitive fields, and role filtering.
 * No AWS needed: in-memory raw store, same style as PilotServiceTest.
 */
class RecordsSyncTest {
    private static final long NOW = 1_765_000_000_000L; // fixed "now" for at-validation

    private static WorkspaceSync sync(PilotServiceTest.MemoryRawStore store) {
        return new WorkspaceSync(store);
    }

    private static com.fasterxml.jackson.databind.JsonNode json(String raw) throws Exception {
        return DynamoStore.JSON.readTree(raw);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(WorkspaceSync.Reply reply) {
        return (List<Map<String, Object>>) reply.body().get("records");
    }

    @Test void validatesIdsTypeAtSampleAndSize() throws Exception {
        var store = new PilotServiceTest.MemoryRawStore();
        var sync = sync(store);

        // Not an array / wrapper without records.
        assertEquals("INVALID_WORKSPACE_RECORDS",
            sync.syncRecords(json("{\"id\":\"r1\"}"), NOW).body().get("outcome"));
        assertEquals("INVALID_WORKSPACE_RECORDS",
            sync.syncRecords(json("\"nope\""), NOW).body().get("outcome"));

        // Bad / missing id.
        assertEquals("INVALID_RECORD_ID", sync.syncRecords(json(
            "[{\"type\":\"COMPLETED\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_ID", sync.syncRecords(json(
            "[{\"id\":\"bad id!\",\"type\":\"COMPLETED\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_ID", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"COMPLETED\",\"pickupId\":\"bad id\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_ID", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"COMPLETED\",\"volunteerId\":42,\"at\":" + NOW + "}]"), NOW).body().get("outcome"));

        // Unknown / missing type; SHIFT_* and listed types are accepted (below).
        assertEquals("INVALID_RECORD_TYPE", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"HACKED\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_TYPE", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_TYPE", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"SHIFT_\",\"at\":" + NOW + "}]"), NOW).body().get("outcome"));

        // at: missing, zero, pre-2000, far future, non-numeric, fractional.
        for (String at : List.of("", ",\"at\":0", ",\"at\":123", ",\"at\":" + (NOW + 30L * 24 * 3600_000L),
                ",\"at\":\"soon\"", ",\"at\":1.5")) {
            var reply = sync.syncRecords(json(
                "[{\"id\":\"r1\",\"type\":\"COMPLETED\"" + at + "}]"), NOW);
            assertEquals(400, reply.code(), "at fragment: " + at);
            assertEquals("INVALID_RECORD_AT", reply.body().get("outcome"), "at fragment: " + at);
        }

        // sample must be a boolean when present; status must be a token.
        assertEquals("INVALID_RECORD_SAMPLE", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"COMPLETED\",\"at\":" + NOW + ",\"sample\":\"yes\"}]"), NOW).body().get("outcome"));
        assertEquals("INVALID_RECORD_STATUS", sync.syncRecords(json(
            "[{\"id\":\"r1\",\"type\":\"COMPLETED\",\"at\":" + NOW + ",\"status\":\"done!\"}]"), NOW).body().get("outcome"));

        // Nothing was written by any rejected sync.
        assertEquals(0, sync.listRecords().body().get("total"));
        assertNull(store.readRaw(WorkspaceSync.RECORDS_KEY).payload());

        // Over the per-sync cap.
        var big = new StringBuilder("[");
        for (int i = 0; i <= WorkspaceSync.MAX_RECORDS_PER_SYNC; i++) {
            if (i > 0) big.append(',');
            big.append("{\"id\":\"r").append(i).append("\",\"type\":\"COMPLETED\",\"at\":").append(NOW).append('}');
        }
        big.append(']');
        var tooBig = sync.syncRecords(json(big.toString()), NOW);
        assertEquals(400, tooBig.code());
        assertEquals("INVALID_WORKSPACE_RECORDS", tooBig.body().get("outcome"));
        assertEquals(0, sync.listRecords().body().get("total"));

        // Every contract type + a SHIFT_* type is accepted, wrapper form too,
        // type/status are normalised to upper case, sample defaults false.
        var ok = sync.syncRecords(json("""
            {"records":[
              {"id":"t1","type":"ORDER_CREATED","at":%d},
              {"id":"t2","type":"OFFER_CREATED","at":%d},
              {"id":"t3","type":"offer_accepted","at":%d,"status":"claimed"},
              {"id":"t4","type":"OFFER_DECLINED","at":%d},
              {"id":"t5","type":"CHECKIN_MISSED","at":%d},
              {"id":"t6","type":"COMPLETED","at":%d,"sample":true},
              {"id":"t7","type":"ADDRESS_REVEALED","at":%d},
              {"id":"t8","type":"DONATION_REQUESTED","at":%d},
              {"id":"t9","type":"SHIFT_CLAIMED","at":%d},
              {"id":"t10","type":"SHIFT_FINISHED","at":"%d"}
            ]}
            """.formatted(NOW, NOW, NOW, NOW, NOW, NOW, NOW, NOW, NOW, NOW)), NOW);
        assertEquals(200, ok.code());
        assertEquals("WORKSPACE_RECORDS_SYNCED", ok.body().get("outcome"));
        assertEquals(10, ok.body().get("added"));
        assertEquals(10, ok.body().get("total"));
        var byId = new HashMap<String, Map<String, Object>>();
        for (var r : records(ok)) byId.put((String) r.get("id"), r);
        assertEquals("OFFER_ACCEPTED", byId.get("t3").get("type"));
        assertEquals("CLAIMED", byId.get("t3").get("status"));
        assertEquals(true, byId.get("t6").get("sample"));
        assertEquals(false, byId.get("t1").get("sample"));
    }

    @Test void dedupesByIdAppendOnlyAndNeverDeletes() throws Exception {
        var store = new PilotServiceTest.MemoryRawStore();
        var sync = sync(store);

        var first = sync.syncRecords(json("""
            [
              {"id":"r2","type":"OFFER_ACCEPTED","pickupId":"p1","volunteerName":"Samira K.","status":"CLAIMED","at":%d,"by":"Samira K."},
              {"id":"r1","type":"ORDER_CREATED","pickupId":"p1","donorName":"Asha","at":%d,"by":"Coordinator"},
              {"id":"r2","type":"OFFER_ACCEPTED","pickupId":"p1","status":"COMPLETED","at":%d}
            ]
            """.formatted(NOW - 1000, NOW - 2000, NOW - 500)), NOW);
        assertEquals(200, first.code());
        assertEquals(2, first.body().get("added"));
        assertEquals(1, first.body().get("duplicates")); // duplicate inside payload
        assertEquals(2, first.body().get("total"));
        // Sorted by at ascending; first copy of r2 wins inside the payload.
        assertEquals(List.of("r1", "r2"), records(first).stream().map(r -> r.get("id")).toList());
        assertEquals("CLAIMED", records(first).get(1).get("status"));

        // Re-posting a stored id with different fields changes nothing;
        // a genuinely new record is appended.
        var second = sync.syncRecords(json("""
            [
              {"id":"r1","type":"COMPLETED","pickupId":"p1","status":"COMPLETED","at":%d},
              {"id":"r3","type":"COMPLETED","pickupId":"p1","volunteerName":"Samira K.","at":%d}
            ]
            """.formatted(NOW, NOW)), NOW);
        assertEquals(1, second.body().get("added"));
        assertEquals(1, second.body().get("duplicates"));
        assertEquals(3, second.body().get("total"));
        var listed = records(sync.listRecords());
        assertEquals(List.of("r1", "r2", "r3"), listed.stream().map(r -> r.get("id")).toList());
        assertEquals("ORDER_CREATED", listed.get(0).get("type")); // original preserved

        // Empty sync never deletes; idempotent re-sync adds nothing.
        var empty = sync.syncRecords(json("[]"), NOW + 1000);
        assertEquals(0, empty.body().get("added"));
        assertEquals(3, empty.body().get("total"));
        var again = sync.syncRecords(json(
            "[{\"id\":\"r3\",\"type\":\"COMPLETED\",\"at\":" + NOW + "}]"), NOW + 2000);
        assertEquals(0, again.body().get("added"));
        assertEquals(1, again.body().get("duplicates"));
        assertEquals(3, sync.listRecords().body().get("total"));

        // Stored under its own key, separate from the pickups blob.
        assertNotNull(store.readRaw(WorkspaceSync.RECORDS_KEY).payload());
        assertNull(store.readRaw(WorkspaceSync.KEY).payload());
    }

    @Test void whitelistStripsSensitiveFieldsFromStorageAndResponses() throws Exception {
        var store = new PilotServiceTest.MemoryRawStore();
        var sync = sync(store);

        var posted = sync.syncRecords(json("""
            [{"id":"r1","type":"ADDRESS_REVEALED","pickupId":"p1","volunteerId":"VOL-001",
              "volunteerName":"Samira K.","donorName":"Asha","status":"CLAIMED","at":%d,"by":"Samira K.",
              "exactAddress":"742 Oak Desk B","pickupAddress":"742 Oak Desk B","address":"742 Oak Desk B",
              "code":"P-SECRET1","handoffCode":"P-SECRET1","pin":"123456","token":"tok-secret",
              "instructions":"Ring bell twice","latitude":13.0827,"longitude":80.2707,
              "phone":"+91-99999","email":"asha@example.org","note":"free text secret"}]
            """.formatted(NOW)), NOW);
        assertEquals(200, posted.code());

        String storedPayload = store.readRaw(WorkspaceSync.RECORDS_KEY).payload();
        for (String secret : List.of("742 Oak", "P-SECRET1", "123456", "tok-secret",
                "Ring bell", "13.0827", "80.2707", "99999", "asha@example.org", "free text secret",
                "exactAddress", "pickupAddress", "handoffCode", "instructions", "latitude")) {
            assertFalse(posted.body().toString().contains(secret), "POST echo leaked: " + secret);
            assertFalse(sync.listRecords().body().toString().contains(secret), "GET leaked: " + secret);
            assertFalse(storedPayload.contains(secret), "storage retained: " + secret);
        }
        // Exactly the whitelisted keys, nothing else.
        assertEquals(
            Set.of("id", "type", "pickupId", "volunteerId", "volunteerName", "donorName",
                "status", "at", "by", "sample"),
            records(posted).get(0).keySet());

        // Even a tampered/legacy stored row cannot leak unknown fields on GET:
        // deserialisation into the whitelist record drops them.
        var tampered = new PilotServiceTest.MemoryRawStore();
        tampered.replaceRaw(WorkspaceSync.RECORDS_KEY, 0L,
            "{\"records\":[{\"id\":\"x1\",\"type\":\"COMPLETED\",\"at\":" + NOW
                + ",\"exactAddress\":\"742 Oak Desk B\",\"code\":\"P-SECRET1\"}],\"syncedAt\":" + NOW + "}");
        var listed = sync(tampered).listRecords();
        assertEquals(1, listed.body().get("total"));
        assertFalse(listed.body().toString().contains("742 Oak"));
        assertFalse(listed.body().toString().contains("P-SECRET1"));
    }

    @Test void roleFilterCoordinatorFullVolunteerDonorOwnOnly() throws Exception {
        var store = new PilotServiceTest.MemoryRawStore();
        var sync = sync(store);
        sync.syncRecords(json("""
            [
              {"id":"r1","type":"DONATION_REQUESTED","pickupId":"p1","donorName":"Asha","at":%d},
              {"id":"r2","type":"OFFER_ACCEPTED","pickupId":"p1","volunteerId":"VOL-001","volunteerName":"Samira K.","donorName":"Asha","at":%d},
              {"id":"r3","type":"OFFER_ACCEPTED","pickupId":"p2","volunteerId":"VOL-002","volunteerName":"Devon R.","donorName":"Bala","at":%d},
              {"id":"r4","type":"COMPLETED","pickupId":"p2","volunteerId":"VOL-002","volunteerName":"Devon R.","donorName":"Bala","at":%d}
            ]
            """.formatted(NOW - 3000, NOW - 2000, NOW - 1000, NOW)), NOW);

        // Coordinator and no-role (local dev) see everything.
        assertEquals(4, records(sync.listRecords("COORDINATOR", Map.of())).size());
        assertEquals(4, records(sync.listRecords("coordinator", Map.of())).size());
        assertEquals(4, records(sync.listRecords(null, Map.of())).size());

        // Volunteer: by name (case-insensitive) or by id; both must match if both given.
        assertEquals(List.of("r2"), records(sync.listRecords("VOLUNTEER",
            Map.of("volunteerName", "samira k."))).stream().map(r -> r.get("id")).toList());
        assertEquals(List.of("r3", "r4"), records(sync.listRecords("VOLUNTEER",
            Map.of("volunteerId", "VOL-002"))).stream().map(r -> r.get("id")).toList());
        assertEquals(0, records(sync.listRecords("VOLUNTEER",
            Map.of("volunteerId", "VOL-002", "volunteerName", "Samira K."))).size());
        // Fail closed without an identity parameter.
        var noIdentity = sync.listRecords("VOLUNTEER", Map.of());
        assertEquals(0, records(noIdentity).size());
        assertEquals(4, noIdentity.body().get("total"));

        // Donor: own donations only, fail closed without donorName.
        assertEquals(List.of("r1", "r2"), records(sync.listRecords("DONOR",
            Map.of("donorName", "Asha"))).stream().map(r -> r.get("id")).toList());
        assertEquals(0, records(sync.listRecords("DONOR", Map.of())).size());
        assertEquals(0, records(sync.listRecords("DONOR",
            Map.of("volunteerName", "Devon R."))).size());

        // Unknown role is rejected on both GET and POST, and POST writes nothing.
        assertEquals(400, sync.listRecords("ADMIN", Map.of()).code());
        assertEquals("INVALID_ROLE", sync.listRecords("ADMIN", Map.of()).body().get("outcome"));
        var badPost = sync.syncRecords(json(
            "[{\"id\":\"r9\",\"type\":\"COMPLETED\",\"at\":" + NOW + "}]"), NOW, "ADMIN", Map.of());
        assertEquals(400, badPost.code());
        assertEquals(4, sync.listRecords().body().get("total"));

        // A volunteer may still POST (syncing records held locally); the echo
        // is filtered to their own records while storage keeps everything.
        var volPost = sync.syncRecords(json(
            "[{\"id\":\"r5\",\"type\":\"CHECKIN_MISSED\",\"pickupId\":\"p1\",\"volunteerName\":\"Samira K.\",\"at\":"
                + NOW + "}]"),
            NOW, "VOLUNTEER", Map.of("volunteerName", "Samira K."));
        assertEquals(200, volPost.code());
        assertEquals(1, volPost.body().get("added"));
        assertEquals(5, volPost.body().get("total"));
        assertEquals(List.of("r2", "r5"),
            records(volPost).stream().map(r -> r.get("id")).toList());
    }
}
