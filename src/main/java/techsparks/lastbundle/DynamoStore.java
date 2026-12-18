package techsparks.lastbundle;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.time.Duration;
import java.util.Map;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.*;

final class DynamoStore implements Workflow.Store, PilotService.RawStore {
    static final ObjectMapper JSON = new ObjectMapper();
    final DynamoDbClient db;
    final String table;

    DynamoStore() {
        String rawEndpoint = System.getenv("DDB_ENDPOINT");
        boolean inAwsLambda = System.getenv("AWS_LAMBDA_FUNCTION_NAME") != null
            && System.getenv("AWS_SAM_LOCAL") == null;
        String regionName = System.getenv().getOrDefault("AWS_REGION", "us-east-1");
        table = System.getenv().getOrDefault("DDB_TABLE", "LastBundleDemo");

        if ((rawEndpoint == null || rawEndpoint.isBlank()) && inAwsLambda) {
            db = DynamoDbClient.builder().region(Region.of(regionName))
                .httpClientBuilder(UrlConnectionHttpClient.builder().connectionTimeout(Duration.ofSeconds(2)).socketTimeout(Duration.ofSeconds(4)))
                .build();
        } else {
            var endpoint = URI.create((rawEndpoint == null || rawEndpoint.isBlank()) ? "http://127.0.0.1:8000" : rawEndpoint.trim());
            if (!"http".equals(endpoint.getScheme()) || endpoint.getHost() == null ||
                !java.util.Set.of("localhost", "127.0.0.1", "last-bundle-ddb").contains(endpoint.getHost()) ||
                endpoint.getPort() < 1 || endpoint.getUserInfo() != null)
                throw new IllegalArgumentException("Local DynamoDB endpoint required; no custom remote endpoint allowed.");
            db = DynamoDbClient.builder().region(Region.of(regionName)).endpointOverride(endpoint)
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("local", "local")))
                .httpClientBuilder(UrlConnectionHttpClient.builder().connectionTimeout(Duration.ofSeconds(2)).socketTimeout(Duration.ofSeconds(4)))
                .build();
            init();
        }
    }

    private void init() {
        try { db.describeTable(r -> r.tableName(table)); }
        catch (ResourceNotFoundException e) {
            try {
                db.createTable(r -> r.tableName(table).billingMode(BillingMode.PAY_PER_REQUEST)
                    .attributeDefinitions(AttributeDefinition.builder().attributeName("id").attributeType(ScalarAttributeType.S).build())
                    .keySchema(KeySchemaElement.builder().attributeName("id").keyType(KeyType.HASH).build()));
            } catch (ResourceInUseException alreadyExists) { /* a second worker initialized it */ }
        }
    }

    private static Map<String, AttributeValue> keyFor(String bundleId) {
        return Map.of("id", AttributeValue.fromS(bundleId));
    }

    @Override public Workflow.State read(String bundleId) {
        var attrs = db.getItem(r -> r.tableName(table).key(keyFor(bundleId)).consistentRead(true)).item();
        if (attrs.isEmpty()) return Workflow.State.empty();
        try { return JSON.readValue(attrs.get("payload").s(), Workflow.State.class); }
        catch (Exception e) { throw new IllegalStateException("Unreadable DynamoDB demo row", e); }
    }

    @Override public boolean replace(String bundleId, long revision, Workflow.State value) {
        try {
            var key = keyFor(bundleId);
            var item = Map.of("id", key.get("id"), "rev", AttributeValue.fromN(Long.toString(value.revision())),
                              "payload", AttributeValue.fromS(JSON.writeValueAsString(value)));
            var req = PutItemRequest.builder().tableName(table).item(item);
            if (revision == 0) req.conditionExpression("attribute_not_exists(id)");
            else req.conditionExpression("rev = :prior")
                   .expressionAttributeValues(Map.of(":prior", AttributeValue.fromN(Long.toString(revision))));
            db.putItem(req.build());
            return true;
        } catch (ConditionalCheckFailedException e) { return false; }
        catch (com.fasterxml.jackson.core.JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    @Override public PilotService.RawRow readRaw(String id) {
        var attrs = db.getItem(r -> r.tableName(table).key(keyFor(id)).consistentRead(true)).item();
        if (attrs.isEmpty()) return new PilotService.RawRow(0L, null);
        long rev = attrs.containsKey("rev") ? Long.parseLong(attrs.get("rev").n()) : 0L;
        String payload = attrs.containsKey("payload") ? attrs.get("payload").s() : null;
        return new PilotService.RawRow(rev, payload);
    }

    @Override public boolean replaceRaw(String id, long expectedRevision, String payloadJson) {
        try {
            long nextRev = expectedRevision + 1;
            var item = Map.of(
                "id", AttributeValue.fromS(id),
                "rev", AttributeValue.fromN(Long.toString(nextRev)),
                "payload", AttributeValue.fromS(payloadJson)
            );
            var req = PutItemRequest.builder().tableName(table).item(item);
            if (expectedRevision == 0) req.conditionExpression("attribute_not_exists(id)");
            else req.conditionExpression("rev = :prior")
                   .expressionAttributeValues(Map.of(":prior", AttributeValue.fromN(Long.toString(expectedRevision))));
            db.putItem(req.build());
            return true;
        } catch (ConditionalCheckFailedException e) { return false; }
    }

    @Override public boolean deleteRaw(String id) {
        try {
            db.deleteItem(r -> r.tableName(table).key(keyFor(id)));
            return true;
        } catch (RuntimeException e) { return false; }
    }
}
