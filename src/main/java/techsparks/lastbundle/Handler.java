package techsparks.lastbundle;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestStreamHandler;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

public final class Handler implements RequestStreamHandler {
    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = DynamoStore.JSON;
    private static final Pattern BUNDLE_ACTION_PATH =
        Pattern.compile("^/api/bundles/([A-Za-z0-9-]+)/(state|reset|claim|check-in|offer|offer-accept|offer-decline|reassign|pickup|extend-window|set-cutoff)$");
    private static final Pattern BACKUP_AVAIL_PATH =
        Pattern.compile("^/api/backups/([A-Za-z0-9-]+)/availability$");
    private static final Pattern SHIFT_ACTION_PATH =
        Pattern.compile("^/api/shifts/([A-Za-z0-9-]+)/(state|reset|claim|check-in|finish)$");
    private static final Pattern PILOT_VOL_AVAIL_PATH =
        Pattern.compile("^/api/pilot/volunteers/([A-Za-z0-9-]+)/availability$");
    private static final Pattern PILOT_VOL_REMOVE_PATH =
        Pattern.compile("^/api/pilot/volunteers/([A-Za-z0-9-]+)/remove$");
    private static final Pattern PILOT_PICKUP_ACTION_PATH =
        Pattern.compile("^/api/pilot/pickups/([A-Za-z0-9-]+)/(offer|extend-window|verify-handoff)$");
    private static final Pattern PILOT_VOL_PICKUP_PATH =
        Pattern.compile("^/api/pilot/volunteer/pickups/([A-Za-z0-9-]+)/(accept|decline|check-in)$");
    private static final Pattern PILOT_VOL_SHIFT_PATH =
        Pattern.compile("^/api/pilot/volunteer/shifts/([A-Za-z0-9-]+)/(claim|check-in|finish)$");

    private static final class Lazy {
        static final DynamoStore STORE = new DynamoStore();
        static final long CHECK_IN_SEC = Math.max(2, Math.min(120, Long.parseLong(System.getenv().getOrDefault("CHECK_IN_SECONDS", "12"))));
        static final long OFFER_SEC = Math.max(2, Math.min(120, Long.parseLong(System.getenv().getOrDefault("OFFER_SECONDS", Long.toString(CHECK_IN_SEC)))));
        static final Workflow APP = new Workflow(STORE, Clock.systemUTC(), CHECK_IN_SEC, OFFER_SEC);
        static final Shifts SHIFTS = new Shifts(STORE, Clock.systemUTC());
        static final PilotService PILOT = new PilotService(STORE, Clock.systemUTC());
        static final WorkspaceSync WORKSPACE = new WorkspaceSync(STORE);
    }

    @Override public void handleRequest(InputStream input, OutputStream output, Context context) throws IOException {
        var event = JSON.readTree(input);
        var query = new HashMap<String, String>();
        var qNode = event.path("queryStringParameters");
        if (qNode.isObject()) {
            qNode.fields().forEachRemaining(e -> {
                if (e.getValue().isTextual()) query.put(e.getKey(), e.getValue().asText());
            });
        }
        var reqHeaders = new HashMap<String, String>();
        var hNode = event.path("headers");
        if (hNode.isObject()) {
            hNode.fields().forEachRemaining(e -> {
                if (e.getValue().isTextual()) reqHeaders.put(e.getKey().toLowerCase(), e.getValue().asText());
            });
        }
        var reply = dispatch(
            event.path("httpMethod").asText(),
            event.path("path").asText(),
            event.path("body").asText("{}"),
            query,
            reqHeaders
        );
        var headers = new LinkedHashMap<String, String>();
        headers.put("Content-Type", reply.contentType());
        headers.put("Cache-Control", "no-store");
        headers.putAll(reply.extraHeaders());
        JSON.writeValue(output, Map.of(
            "statusCode", reply.status(),
            "isBase64Encoded", false,
            "headers", headers,
            "body", reply.body()
        ));
    }

    record Reply(int status, String body, String contentType, Map<String, String> extraHeaders) {
        Reply(int status, String body) {
            this(status, body, "application/json", Map.of());
        }
    }

    static Reply dispatch(String method, String path, String body) throws IOException {
        return dispatch(method, path, body, Map.of(), Map.of());
    }

    static Reply dispatch(String method, String path, String body, Map<String, String> query) throws IOException {
        return dispatch(method, path, body, query, Map.of());
    }

    static Reply dispatch(String method, String path, String body, Map<String, String> query, Map<String, String> reqHeaders) throws IOException {
        if ("/api/health".equals(path)) {
            if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            var health = new LinkedHashMap<String, Object>();
            health.put("status", "ok");
            health.put("service", "last-bundle");
            health.put("time", Instant.now().toString());
            health.put("serverTime", System.currentTimeMillis());
            return new Reply(200, JSON.writeValueAsString(health));
        }
        if ("/api/workspace/pickups".equals(path)) {
            return dispatchWorkspacePickups(method, body, reqHeaders);
        }
        if ("/api/workspace/records".equals(path)) {
            return dispatchWorkspaceRecords(method, body, query, reqHeaders);
        }
        if (path != null && path.startsWith("/api/pilot/")) {
            return dispatchPilot(method, path, body, query, extractPilotToken(reqHeaders));
        }
        // Zero upstream credentials; demo routes below remain isolated for localhost demo mode.
        if ("/api/shifts".equals(path)) {
            if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            try {
                return new Reply(200, JSON.writeValueAsString(Lazy.SHIFTS.listShifts()));
            } catch (RuntimeException | LinkageError e) {
                System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                return error(503, "LOCAL_STORAGE_UNAVAILABLE");
            }
        }

        var shiftMatcher = SHIFT_ACTION_PATH.matcher(path);
        if (shiftMatcher.matches()) {
            String shiftId = shiftMatcher.group(1);
            String shiftAction = shiftMatcher.group(2);
            if (!method.equals(shiftAction.equals("state") ? "GET" : "POST")) return error(405, "METHOD_NOT_ALLOWED");
            if (body.length() > 2048) return error(413, "BODY_TOO_LARGE");
            JsonNode args;
            try {
                args = JSON.readTree(body.isBlank() ? "{}" : body);
                if (args == null || !args.isObject()) return error(400, "INVALID_JSON");
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return error(400, "INVALID_JSON");
            }
            try {
                var result = Lazy.SHIFTS.run(shiftAction, shiftId, args.path("volunteer").asText(null));
                return new Reply(result.code(), JSON.writeValueAsString(result.body()));
            } catch (RuntimeException | LinkageError e) {
                System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                return error(503, "LOCAL_STORAGE_UNAVAILABLE");
            }
        }

        var backupMatcher = BACKUP_AVAIL_PATH.matcher(path);
        if (backupMatcher.matches()) {
            if (!"POST".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            if (body.length() > 2048) return error(413, "BODY_TOO_LARGE");
            JsonNode args;
            try {
                args = JSON.readTree(body.isBlank() ? "{}" : body);
                if (args == null || !args.isObject() || !args.has("available") || !args.path("available").isBoolean()) {
                    return error(400, "INVALID_AVAILABILITY");
                }
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return error(400, "INVALID_JSON");
            }
            try {
                var updated = Lazy.APP.setBackupAvailability(backupMatcher.group(1), args.path("available").asBoolean());
                return new Reply(updated.code(), JSON.writeValueAsString(updated.body()));
            } catch (RuntimeException | LinkageError e) {
                System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                return error(503, "LOCAL_STORAGE_UNAVAILABLE");
            }
        }

        if ("/api/bundles".equals(path)) {
            if ("GET".equals(method)) {
                try {
                    return new Reply(200, JSON.writeValueAsString(Lazy.APP.listBundles()));
                } catch (RuntimeException | LinkageError e) {
                    System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                    return error(503, "LOCAL_STORAGE_UNAVAILABLE");
                }
            }
            if ("POST".equals(method)) {
                if (body.length() > 2048) return error(413, "BODY_TOO_LARGE");
                JsonNode args;
                try {
                    args = JSON.readTree(body.isBlank() ? "{}" : body);
                    if (args == null || !args.isObject()) return error(400, "INVALID_JSON");
                } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                    return error(400, "INVALID_JSON");
                }
                Integer qty = args.path("quantity").isNumber() ? args.path("quantity").asInt()
                    : parseOptionalInt(args.path("quantity").asText(null));
                Integer cutoffMins = args.path("cutoffMinutes").isNumber() ? args.path("cutoffMinutes").asInt()
                    : parseOptionalInt(args.path("cutoffMinutes").asText(null));
                try {
                    var created = Lazy.APP.createPickup(
                        args.path("category").asText(null),
                        args.path("itemName").asText(null),
                        qty,
                        args.path("unit").asText(null),
                        args.path("pickup").asText(null),
                        cutoffMins,
                        args.path("neededBy").asText(null),
                        parseDoubleField(args, "latitude"),
                        parseDoubleField(args, "longitude")
                    );
                    return new Reply(created.code(), JSON.writeValueAsString(created.body()));
                } catch (RuntimeException | LinkageError e) {
                    System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                    return error(503, "LOCAL_STORAGE_UNAVAILABLE");
                }
            }
            return error(405, "METHOD_NOT_ALLOWED");
        }

        if ("/api/history.csv".equals(path)) {
            if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            try {
                var csv = Lazy.APP.historyCsv(query.get("date"));
                if (csv.code() != 200) return error(csv.code(), csv.outcome());
                return new Reply(
                    200,
                    csv.csvBody(),
                    "text/csv; charset=utf-8",
                    Map.of("Content-Disposition", "attachment; filename=\"last-bundle-history.csv\"")
                );
            } catch (RuntimeException | LinkageError e) {
                System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
                return error(503, "LOCAL_STORAGE_UNAVAILABLE");
            }
        }

        String action;
        String pathBundleId = null;
        var matcher = BUNDLE_ACTION_PATH.matcher(path);
        if (matcher.matches()) {
            pathBundleId = matcher.group(1);
            action = matcher.group(2);
        } else if (path.matches("^/api/(state|reset|claim|check-in|offer|offer-accept|offer-decline|reassign|pickup|extend-window|set-cutoff)$")) {
            action = path.substring(5);
        } else {
            return error(404, "UNKNOWN_ROUTE");
        }

        if (!method.equals(action.equals("state") ? "GET" : "POST")) return error(405, "METHOD_NOT_ALLOWED");
        if (body.length() > 2048) return error(413, "BODY_TOO_LARGE");
        JsonNode args;
        try {
            args = JSON.readTree(body.isBlank() ? "{}" : body);
            if (args == null || !args.isObject()) return error(400, "INVALID_JSON");
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            return error(400, "INVALID_JSON");
        }

        String bundleId = pathBundleId != null
            ? pathBundleId
            : (args.hasNonNull("bundle") ? args.path("bundle").asText(null) : query.get("bundle"));

        String codeOrMinutes = args.hasNonNull("minutes")
            ? args.path("minutes").asText(null)
            : args.path("code").asText(null);

        try {
            var result = Lazy.APP.run(
                action,
                bundleId,
                args.path("volunteer").asText(null),
                codeOrMinutes
            );
            return new Reply(result.code(), JSON.writeValueAsString(result.body()));
        } catch (RuntimeException | LinkageError e) {
            System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
            return error(503, "LOCAL_STORAGE_UNAVAILABLE");
        }
    }

    // Optional shared-secret gate for any non-local deployment. Unset
    // (local dev) = open; set WORKSPACE_SYNC_TOKEN before exposing these
    // endpoints publicly, until Cognito per-NGO auth replaces it.
    private static boolean workspaceTokenOk(Map<String, String> reqHeaders) {
        String requiredToken = System.getenv("WORKSPACE_SYNC_TOKEN");
        if (requiredToken == null || requiredToken.isBlank()) return true;
        String provided = reqHeaders == null ? null : reqHeaders.get("x-workspace-token");
        return requiredToken.equals(provided);
    }

    private static Reply dispatchWorkspaceRecords(String method, String body,
                                                  Map<String, String> query,
                                                  Map<String, String> reqHeaders) throws IOException {
        if (!workspaceTokenOk(reqHeaders)) return error(401, "UNAUTHENTICATED");
        // Placeholder role identity (frontend sends X-LastBundle-Role until
        // Cognito); header names arrive lower-cased from handleRequest, but
        // accept the canonical casing for direct dispatch() callers too.
        String role = reqHeaders == null ? null : reqHeaders.get("x-lastbundle-role");
        if (role == null && reqHeaders != null) role = reqHeaders.get("X-LastBundle-Role");
        try {
            if ("GET".equals(method)) {
                var res = Lazy.WORKSPACE.listRecords(role, query);
                return new Reply(res.code(), JSON.writeValueAsString(res.body()));
            }
            if (!"POST".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            // Up to 1000 whitelisted records per sync; 1 MiB body cap.
            if (body != null && body.length() > 1_048_576) return error(413, "BODY_TOO_LARGE");
            JsonNode args;
            try {
                args = JSON.readTree(body == null || body.isBlank() ? "[]" : body);
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return error(400, "INVALID_JSON");
            }
            // Accept {"records": [...]} (contract) or a bare array.
            var res = Lazy.WORKSPACE.syncRecords(args, System.currentTimeMillis(), role, query);
            return new Reply(res.code(), JSON.writeValueAsString(res.body()));
        } catch (RuntimeException | LinkageError e) {
            System.err.println("Workspace records storage unavailable: " + e.getClass().getSimpleName());
            return error(503, "LOCAL_STORAGE_UNAVAILABLE");
        }
    }

    private static Reply dispatchWorkspacePickups(String method, String body, Map<String, String> reqHeaders) throws IOException {
        if (!workspaceTokenOk(reqHeaders)) return error(401, "UNAUTHENTICATED");
        try {
            if ("GET".equals(method)) {
                var res = Lazy.WORKSPACE.listPickups();
                return new Reply(res.code(), JSON.writeValueAsString(res.body()));
            }
            if (!"POST".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            if (body != null && body.length() > 65536) return error(413, "BODY_TOO_LARGE");
            JsonNode args;
            try {
                args = JSON.readTree(body == null || body.isBlank() ? "[]" : body);
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return error(400, "INVALID_JSON");
            }
            // Accept a bare array (contract) or {"pickups": [...]}.
            JsonNode array = args != null && args.isObject() ? args.path("pickups") : args;
            var res = Lazy.WORKSPACE.syncPickups(array, System.currentTimeMillis());
            return new Reply(res.code(), JSON.writeValueAsString(res.body()));
        } catch (RuntimeException | LinkageError e) {
            System.err.println("Workspace storage unavailable: " + e.getClass().getSimpleName());
            return error(503, "LOCAL_STORAGE_UNAVAILABLE");
        }
    }

    private static String extractPilotToken(Map<String, String> reqHeaders) {
        if (reqHeaders == null) return null;
        String direct = reqHeaders.get("x-pilot-token");
        if (direct != null && !direct.isBlank()) return direct.trim();
        String auth = reqHeaders.get("authorization");
        if (auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return auth.substring(7).trim();
        }
        return null;
    }

    private static Reply dispatchPilot(String method, String path, String body, Map<String, String> query, String token) throws IOException {
        try {
            if ("/api/pilot/status".equals(path)) {
                if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
                return pilotReply(Lazy.PILOT.status());
            }
            if ("/api/pilot/dashboard".equals(path)) {
                if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
                return pilotReply(Lazy.PILOT.coordinatorDashboard(token));
            }
            if ("/api/pilot/volunteer/me".equals(path)) {
                if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
                return pilotReply(Lazy.PILOT.volunteerMe(token));
            }
            if ("/api/pilot/export".equals(path)) {
                if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
                return pilotReply(Lazy.PILOT.coordinatorExport(token));
            }
            if ("/api/pilot/history.csv".equals(path)) {
                if (!"GET".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
                var res = Lazy.PILOT.coordinatorHistoryCsv(token, query.get("date"));
                if (res.csvBody() == null) return pilotReply(res);
                return new Reply(
                    200, res.csvBody(), "text/csv; charset=utf-8",
                    Map.of("Content-Disposition", "attachment; filename=\"last-bundle-pilot-history.csv\"")
                );
            }

            if (!"POST".equals(method)) return error(405, "METHOD_NOT_ALLOWED");
            if (body != null && body.length() > 4096) return error(413, "BODY_TOO_LARGE");
            JsonNode args;
            try {
                args = JSON.readTree(body == null || body.isBlank() ? "{}" : body);
                if (args == null || !args.isObject()) return error(400, "INVALID_JSON");
            } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                return error(400, "INVALID_JSON");
            }

            if ("/api/pilot/setup".equals(path)) {
                return pilotReply(Lazy.PILOT.setup(args.path("workspaceName").asText(null), args.path("passcode").asText(null)));
            }
            if ("/api/pilot/auth/coordinator".equals(path)) {
                return pilotReply(Lazy.PILOT.authCoordinator(args.path("passcode").asText(null)));
            }
            if ("/api/pilot/auth/volunteer".equals(path)) {
                return pilotReply(Lazy.PILOT.authVolunteer(args.path("volunteerId").asText(null), args.path("pin").asText(null)));
            }
            if ("/api/pilot/volunteers".equals(path)) {
                Integer travel = parseIntField(args, "travelMinutes");
                return pilotReply(Lazy.PILOT.createVolunteer(token, args.path("name").asText(null), args.path("area").asText(null), travel));
            }
            var volAvail = PILOT_VOL_AVAIL_PATH.matcher(path);
            if (volAvail.matches()) {
                if (!args.has("available") || !args.path("available").isBoolean()) return error(400, "INVALID_AVAILABILITY");
                return pilotReply(Lazy.PILOT.setCoordinatorVolunteerAvailability(token, volAvail.group(1), args.path("available").asBoolean()));
            }
            var volRemove = PILOT_VOL_REMOVE_PATH.matcher(path);
            if (volRemove.matches()) {
                return pilotReply(Lazy.PILOT.coordinatorRemoveVolunteer(token, volRemove.group(1)));
            }
            if ("/api/pilot/workspace/delete".equals(path)) {
                return pilotReply(Lazy.PILOT.coordinatorDeleteWorkspace(token, args.path("confirmPasscode").asText(null)));
            }
            if ("/api/pilot/volunteer/availability".equals(path)) {
                if (!args.has("available") || !args.path("available").isBoolean()) return error(400, "INVALID_AVAILABILITY");
                return pilotReply(Lazy.PILOT.setSelfVolunteerAvailability(token, args.path("available").asBoolean()));
            }
            if ("/api/pilot/pickups".equals(path)) {
                return pilotReply(Lazy.PILOT.createPickup(
                    token,
                    args.path("category").asText(null),
                    args.path("itemName").asText(null),
                    parseIntField(args, "quantity"),
                    args.path("unit").asText(null),
                    args.path("neededBy").asText(null),
                    args.path("pickupAddress").asText(null),
                    args.path("areaHint").asText(null),
                    args.path("handoffInstructions").asText(null),
                    parseIntField(args, "offerMinutes"),
                    parseIntField(args, "checkInMinutes"),
                    parseIntField(args, "cutoffMinutes"),
                    parseDoubleField(args, "latitude"),
                    parseDoubleField(args, "longitude")
                ));
            }
            var pAct = PILOT_PICKUP_ACTION_PATH.matcher(path);
            if (pAct.matches()) {
                String id = pAct.group(1);
                String act = pAct.group(2);
                if ("offer".equals(act)) return pilotReply(Lazy.PILOT.coordinatorOffer(token, id, args.path("volunteerId").asText(null)));
                if ("extend-window".equals(act)) return pilotReply(Lazy.PILOT.coordinatorExtendWindow(token, id, parseIntField(args, "minutes")));
                if ("verify-handoff".equals(act)) return pilotReply(Lazy.PILOT.coordinatorVerifyHandoff(token, id, args.path("code").asText(null)));
            }
            var vpAct = PILOT_VOL_PICKUP_PATH.matcher(path);
            if (vpAct.matches()) {
                String id = vpAct.group(1);
                String act = vpAct.group(2);
                if ("accept".equals(act)) return pilotReply(Lazy.PILOT.volunteerRespondOffer(token, id, true));
                if ("decline".equals(act)) return pilotReply(Lazy.PILOT.volunteerRespondOffer(token, id, false));
                if ("check-in".equals(act)) return pilotReply(Lazy.PILOT.volunteerCheckIn(token, id));
            }
            if ("/api/pilot/shifts".equals(path)) {
                return pilotReply(Lazy.PILOT.coordinatorCreateShift(
                    token,
                    args.path("category").asText(null),
                    args.path("title").asText(null),
                    args.path("scheduledTime").asText(null),
                    args.path("location").asText(null),
                    args.path("volunteerId").asText(null)
                ));
            }
            var vsAct = PILOT_VOL_SHIFT_PATH.matcher(path);
            if (vsAct.matches()) {
                return pilotReply(Lazy.PILOT.volunteerShiftAction(token, vsAct.group(1), vsAct.group(2)));
            }
            return error(404, "UNKNOWN_ROUTE");
        } catch (PilotService.AuthError auth) {
            return pilotReply(PilotService.Reply.err(auth.code, auth.outcome, auth.getMessage()));
        } catch (RuntimeException | LinkageError e) {
            System.err.println("Pilot storage unavailable: " + e.getClass().getSimpleName());
            return error(503, "LOCAL_STORAGE_UNAVAILABLE");
        }
    }

    private static Reply pilotReply(PilotService.Reply r) throws IOException {
        return new Reply(r.code(), JSON.writeValueAsString(r.body()));
    }

    private static Integer parseIntField(JsonNode args, String field) {
        JsonNode n = args.path(field);
        if (n.isMissingNode() || n.isNull()) return null;
        if (n.isNumber()) return n.asInt();
        return parseOptionalInt(n.asText(null));
    }

    private static Double parseDoubleField(JsonNode args, String field) {
        JsonNode n = args.path(field);
        if (n.isMissingNode() || n.isNull()) return null;
        if (n.isNumber()) return n.asDouble();
        String raw = n.asText(null);
        if (raw == null || raw.isBlank()) return null;
        try {
            return Double.valueOf(raw.trim());
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    private static Integer parseOptionalInt(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Integer.valueOf(raw.trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static Reply error(int status, String problem) throws IOException {
        return new Reply(status, JSON.writeValueAsString(Map.of("outcome", problem)));
    }
}
