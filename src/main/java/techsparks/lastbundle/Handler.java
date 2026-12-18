package techsparks.lastbundle;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestStreamHandler;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.time.Clock;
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

    private static final class Lazy {
        static final DynamoStore STORE = new DynamoStore();
        static final long CHECK_IN_SEC = Math.max(2, Math.min(120, Long.parseLong(System.getenv().getOrDefault("CHECK_IN_SECONDS", "12"))));
        static final long OFFER_SEC = Math.max(2, Math.min(120, Long.parseLong(System.getenv().getOrDefault("OFFER_SECONDS", Long.toString(CHECK_IN_SEC)))));
        static final Workflow APP = new Workflow(STORE, Clock.systemUTC(), CHECK_IN_SEC, OFFER_SEC);
        static final Shifts SHIFTS = new Shifts(STORE, Clock.systemUTC());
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
        var reply = dispatch(
            event.path("httpMethod").asText(),
            event.path("path").asText(),
            event.path("body").asText("{}"),
            query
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
        return dispatch(method, path, body, Map.of());
    }

    static Reply dispatch(String method, String path, String body, Map<String, String> query) throws IOException {
        // Zero upstream credentials; this surface is deliberately a trusted mock for localhost only.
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
                        args.path("neededBy").asText(null)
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
