package com.orchestration.platform.engine.camunda;

import com.orchestration.platform.engine.port.EngineException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The one place that talks HTTP to Camunda 8: its Orchestration Cluster REST API ({@code /v2}). JSON in,
 * JSON out, failures as {@link EngineException}s. No Camunda library is involved, so the adapter moves to
 * another code base with this class and nothing else.
 *
 * <p>Configuration: {@code platform.camunda.url} (default http://localhost:8088), and either
 * {@code platform.camunda.token} (a bearer token) or {@code platform.camunda.username} / {@code password}
 * (basic); none of them for a local Camunda 8 Run, whose API is open.
 */
@Component
public class CamundaClient {

    /** Searches are read from Camunda's secondary storage, which trails the engine by a moment */
    private static final Duration SETTLE = Duration.ofSeconds(6);
    private static final int PAGE = 500;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final ObjectMapper mapper;
    private final String base;
    private final String authorization;

    public CamundaClient(ObjectMapper mapper,
                         @Value("${platform.camunda.url:http://localhost:8088}") String url,
                         @Value("${platform.camunda.username:}") String username,
                         @Value("${platform.camunda.password:}") String password,
                         @Value("${platform.camunda.token:}") String token) {
        this.mapper = mapper;
        this.base = url.replaceAll("/+$", "") + "/v2";
        this.authorization = !token.isBlank() ? "Bearer " + token
                : !username.isBlank() ? "Basic " + Base64.getEncoder().encodeToString((username + ":" + password).getBytes(StandardCharsets.UTF_8))
                : null;
    }

    public JsonNode get(String path) {
        return json(send(request(path).GET().build(), path));
    }

    /** The body as text (a BPMN or DMN file) */
    public String text(String path) {
        return send(request(path).header("Accept", "text/xml, application/xml, text/plain, */*").GET().build(), path).body();
    }

    public JsonNode post(String path, Object body) {
        return json(send(withJson(request(path), "POST", body), path));
    }

    public JsonNode patch(String path, Object body) {
        return json(send(withJson(request(path), "PATCH", body), path));
    }

    public JsonNode put(String path, Object body) {
        return json(send(withJson(request(path), "PUT", body), path));
    }

    public void delete(String path) {
        send(request(path).DELETE().build(), path);
    }

    /** Every item of a search, page by page, up to {@code max} */
    public List<JsonNode> search(String path, Map<String, Object> filter, List<Map<String, String>> sort, int max) {
        List<JsonNode> items = new ArrayList<>();
        while (items.size() < max) {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("filter", filter);
            if (sort != null && !sort.isEmpty()) {
                body.put("sort", sort);
            }
            body.put("page", Map.of("from", items.size(), "limit", Math.min(PAGE, max - items.size())));
            JsonNode page = post(path, body).path("items");
            page.forEach(items::add);
            if (page.size() < PAGE) {
                break;
            }
        }
        return items;
    }

    /** Uploads files as one deployment; all of them are deployed or none */
    public JsonNode deploy(Map<String, String> files) {
        String boundary = "----platform" + UUID.randomUUID().toString().replace("-", "");
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        files.forEach((name, content) -> {
            String head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"resources\"; filename=\"" + name.replace("\"", "") + "\"\r\n"
                    + "Content-Type: application/octet-stream\r\n\r\n";
            body.writeBytes(head.getBytes(StandardCharsets.UTF_8));
            body.writeBytes(content.getBytes(StandardCharsets.UTF_8));
            body.writeBytes("\r\n".getBytes(StandardCharsets.UTF_8));
        });
        body.writeBytes(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        HttpRequest request = request("/deployments").header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray())).build();
        return json(send(request, "/deployments"));
    }

    /**
     * Waits until a search shows what a command just did, so the screen that reloads right after a click
     * sees its own change. Gives up quietly after a few seconds: the change is made either way.
     */
    public void settle(BooleanSupplier visible) {
        long deadline = System.nanoTime() + SETTLE.toNanos();
        while (System.nanoTime() < deadline) {
            try {
                if (visible.getAsBoolean()) {
                    return;
                }
            } catch (EngineException.NotFound notYet) {
                // not in the secondary storage yet
            }
            try {
                Thread.sleep(150);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    public ObjectMapper mapper() {
        return mapper;
    }

    private HttpRequest.Builder request(String path) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(30)).header("Accept", "application/json");
        if (authorization != null) {
            builder.header("Authorization", authorization);
        }
        return builder;
    }

    private HttpRequest withJson(HttpRequest.Builder builder, String method, Object body) {
        String json = mapper.writeValueAsString(body == null ? Map.of() : body);
        return builder.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8)).build();
    }

    private HttpResponse<String> send(HttpRequest request, String path) {
        HttpResponse<String> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new EngineException("Camunda does not answer at " + base + " (" + e.getClass().getSimpleName() + "). Is it running?", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EngineException("Interrupted while calling Camunda", e);
        }
        if (response.statusCode() < 300) {
            return response;
        }
        String detail = detail(response.body());
        String message = detail.isBlank() ? "Camunda answered " + response.statusCode() + " for " + path : detail;
        switch (response.statusCode()) {
            case 404 -> throw new EngineException.NotFound(message);
            case 409 -> throw new EngineException.Conflict(message);
            case 400 -> throw new IllegalArgumentException(message);
            default -> throw new EngineException(message);
        }
    }

    /** Camunda answers failures as a problem document: its {@code detail} says what was wrong */
    private String detail(String body) {
        try {
            JsonNode problem = mapper.readTree(body);
            return problem.path("detail").asString(problem.path("title").asString(""));
        } catch (RuntimeException e) {
            return "";
        }
    }

    private JsonNode json(HttpResponse<String> response) {
        String body = response.body();
        return body == null || body.isBlank() ? mapper.createObjectNode() : mapper.readTree(body);
    }
}
