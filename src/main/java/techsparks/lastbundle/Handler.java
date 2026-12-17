package techsparks.lastbundle;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestStreamHandler;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.time.Clock;
import java.util.Map;

public final class Handler implements RequestStreamHandler {
    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = DynamoStore.JSON;
    private static final class Lazy {
        static final Workflow APP = new Workflow(new DynamoStore(), Clock.systemUTC(),
            Math.max(2, Math.min(120, Long.parseLong(System.getenv().getOrDefault("CHECK_IN_SECONDS", "12")))));
    }
    @Override public void handleRequest(InputStream input, OutputStream output, Context context) throws IOException {
        var event = JSON.readTree(input);
        var reply = dispatch(event.path("httpMethod").asText(), event.path("path").asText(), event.path("body").asText("{}"));
        JSON.writeValue(output, Map.of("statusCode", reply.status(), "isBase64Encoded", false,
            "headers", Map.of("Content-Type","application/json", "Cache-Control", "no-store"), "body", reply.body()));
    }
    record Reply(int status, String body) {}
    static Reply dispatch(String method, String path, String body) throws IOException {
        // Zero upstream credentials; this surface is deliberately a trusted mock for localhost only.
        if (!path.matches("/api/(state|reset|claim|check-in|reassign|pickup)")) return error(404, "UNKNOWN_ROUTE");
        String action = path.substring(5);
        if (!method.equals(action.equals("state") ? "GET" : "POST")) return error(405,"METHOD_NOT_ALLOWED");
        if (body.length() > 2048) return error(413,"BODY_TOO_LARGE");
        JsonNode args;
        try {
            args = JSON.readTree(body.isBlank() ? "{}" : body);
            if (args == null || !args.isObject()) return error(400,"INVALID_JSON");
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            return error(400,"INVALID_JSON");
        }
        try {
            var result = Lazy.APP.run(action, args.path("volunteer").asText(null), args.path("code").asText(null));
            return new Reply(result.code(), JSON.writeValueAsString(result.body()));
        } catch (RuntimeException | LinkageError e) {
            System.err.println("Local storage unavailable: " + e.getClass().getSimpleName());
            return error(503,"LOCAL_STORAGE_UNAVAILABLE");
        }
    }
    private static Reply error(int status, String problem) throws IOException {
        return new Reply(status, JSON.writeValueAsString(Map.of("outcome", problem)));
    }
}
