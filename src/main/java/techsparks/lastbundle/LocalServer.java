package techsparks.lastbundle;

import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;

/** Optional JDK-only HTTP adapter. Exercises the same Lambda entrypoint and DynamoDB Local, not SAM. */
public final class LocalServer {
    public static void main(String[] args) throws Exception {
        int port = args.length == 0 ? 3000 : Integer.parseInt(args[0]);
        var http = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        http.setExecutor(Executors.newFixedThreadPool(8));
        var handler = new Handler();
        var json = DynamoStore.JSON;
        http.createContext("/api/", exchange -> {
            try (exchange) {
                byte[] body = exchange.getRequestBody().readNBytes(1_048_577); // workspace sync: pickup array / up to 1000 records
                var query = parseQuery(exchange.getRequestURI().getRawQuery());
                var inHeaders = new LinkedHashMap<String, String>();
                exchange.getRequestHeaders().forEach((k, vals) -> {
                    if (k != null && vals != null && !vals.isEmpty()) inHeaders.put(k, vals.get(0));
                });
                var event = json.writeValueAsBytes(Map.of(
                    "httpMethod", exchange.getRequestMethod(),
                    "path", exchange.getRequestURI().getPath(),
                    "headers", inHeaders,
                    "queryStringParameters", query,
                    "body", new String(body, StandardCharsets.UTF_8)
                ));
                var out = new ByteArrayOutputStream();
                handler.handleRequest(new ByteArrayInputStream(event), out, null);
                var reply = json.readTree(out.toByteArray());
                byte[] result = reply.path("body").asText().getBytes(StandardCharsets.UTF_8);
                var headersNode = reply.path("headers");
                if (headersNode.isObject()) {
                    headersNode.fields().forEachRemaining(e ->
                        exchange.getResponseHeaders().set(e.getKey(), e.getValue().asText())
                    );
                } else {
                    exchange.getResponseHeaders().set("Content-Type", "application/json");
                    exchange.getResponseHeaders().set("Cache-Control", "no-store");
                }
                exchange.sendResponseHeaders(reply.path("statusCode").asInt(), result.length);
                exchange.getResponseBody().write(result);
            }
        });
        http.start();
        System.out.println("Last Bundle JDK adapter: http://127.0.0.1:" + port + "/api/state");
    }

    private static Map<String, String> parseQuery(String rawQuery) {
        var map = new LinkedHashMap<String, String>();
        if (rawQuery == null || rawQuery.isBlank()) return map;
        for (String pair : rawQuery.split("&")) {
            int eq = pair.indexOf('=');
            String key = URLDecoder.decode(eq >= 0 ? pair.substring(0, eq) : pair, StandardCharsets.UTF_8);
            String val = eq >= 0 ? URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8) : "";
            map.put(key, val);
        }
        return map;
    }
}
