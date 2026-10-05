package com.orchestration.platform.engine.connectors;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.flowable.common.engine.api.variable.VariableContainer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ApplicationContext;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClient.RequestBodySpec;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Runs HTTP connectors defined in application.yml ({@code platform.connectors}) or saved from the UI: fills
 * the templates from case data, calls the API, maps the reply into case data. {@link #preview} does the same
 * with sample data for the "Try it" button and returns the raw reply too, so the mapping can be built from it.
 */
@Service
@EnableConfigurationProperties(HttpConnectorService.Properties.class)
public class HttpConnectorService {

    private static final Logger log = LoggerFactory.getLogger(HttpConnectorService.class);
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z_][\\w.]*)}");
    private static final Pattern ENV = Pattern.compile("\\{env:([A-Za-z_][\\w]*)}");

    @ConfigurationProperties(prefix = "platform")
    public record Properties(List<HttpConnectorDefinition> connectors) {
        public Properties {
            connectors = connectors == null ? List.of() : connectors;
        }
    }

    /** What a call produced: the variables to write, the raw reply, and the error when the call failed */
    public record Outcome(Map<String, Object> variables, String url, Object reply, String error) {
    }

    private final RestClient rest;
    private final ObjectMapper mapper;
    private final HttpConnectorStore store;
    private final List<HttpConnectorDefinition> configured;
    private final ApplicationContext context;

    public HttpConnectorService(RestClient connectorRestClient, ObjectMapper mapper, HttpConnectorStore store, Properties properties, ApplicationContext context) {
        this.rest = connectorRestClient;
        this.mapper = mapper;
        this.store = store;
        this.configured = properties.connectors().stream().map(c -> c.withSource("config")).toList();
        this.context = context;
    }

    /** Configured and saved definitions; a saved one with the same name replaces the configured one */
    public List<HttpConnectorDefinition> list() {
        Map<String, HttpConnectorDefinition> byName = new LinkedHashMap<>();
        configured.forEach(c -> byName.put(c.name(), c));
        store.all().forEach(c -> byName.put(c.name(), c));
        return new ArrayList<>(byName.values());
    }

    public Optional<HttpConnectorDefinition> find(String name) {
        return list().stream().filter(c -> c.name().equals(name)).findFirst();
    }

    public void save(HttpConnectorDefinition definition) {
        store.save(definition);
    }

    public boolean delete(String name) {
        return store.delete(name);
    }

    /** Calls the API with the case data and returns what to write (or the error) */
    public Outcome run(HttpConnectorDefinition definition, VariableContainer variables) {
        return execute(definition, name -> resolve(variables, name));
    }

    /** The same with a map of sample values (the Try it button) */
    public Outcome preview(HttpConnectorDefinition definition, Map<String, Object> sample) {
        Map<String, Object> values = sample == null ? Map.of() : sample;
        return execute(definition, name -> {
            String[] parts = name.split("\\.");
            Object v = values.get(parts[0]);
            for (int i = 1; i < parts.length && v != null; i++) {
                v = v instanceof Map<?, ?> m ? m.get(parts[i]) : null;
            }
            return v;
        });
    }

    private interface Resolver {
        Object value(String name);
    }

    private Outcome execute(HttpConnectorDefinition definition, Resolver values) {
        String url = fill(self(definition.url()), values, true);
        try {
            RequestBodySpec request = rest.method(HttpMethod.valueOf(definition.method())).uri(url).accept(MediaType.APPLICATION_JSON);
            definition.headers().forEach((name, value) -> request.header(name, env(fill(value, values, false))));
            if (definition.body() != null && !definition.body().isBlank() && !definition.method().equals("GET")) {
                request.contentType(MediaType.APPLICATION_JSON).body(fillJson(definition.body(), values));
            }
            String text = request.retrieve().body(String.class);
            JsonNode root = text == null || text.isBlank() ? mapper.nullNode() : mapper.readTree(text);
            Map<String, Object> out = new LinkedHashMap<>();
            definition.writes().forEach((variable, path) -> out.put(variable, toValue(at(root, path))));
            return new Outcome(out, url, mapper.treeToValue(root, Object.class), null);
        } catch (RestClientException e) {
            log.warn("Connector {} failed for {}: {}", definition.name(), url, e.getMessage());
            return new Outcome(Map.of(), url, null, e.getMessage());
        } catch (RuntimeException e) {
            log.warn("Connector {} could not read the reply from {}: {}", definition.name(), url, e.getMessage());
            return new Outcome(Map.of(), url, null, "The reply could not be read: " + e.getMessage());
        }
    }

    private static Object resolve(VariableContainer variables, String path) {
        String[] parts = path.split("\\.");
        Object value = variables.hasVariable(parts[0]) ? variables.getVariable(parts[0]) : null;
        for (int i = 1; i < parts.length && value != null; i++) {
            value = value instanceof Map<?, ?> m ? m.get(parts[i]) : null;
        }
        return value;
    }

    /** {field} replaced by its value: URL-encoded in the URL, as is elsewhere; {self} is this service */
    private static String fill(String template, Resolver values, boolean urlEncode) {
        if (template == null) {
            return "";
        }
        Matcher m = PLACEHOLDER.matcher(template);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String name = m.group(1);
            if (name.equals("self") || name.startsWith("env:")) {
                m.appendReplacement(out, Matcher.quoteReplacement(m.group(0)));
                continue;
            }
            Object v = values.value(name);
            String text = v == null ? "" : String.valueOf(v);
            m.appendReplacement(out, Matcher.quoteReplacement(urlEncode ? URLEncoder.encode(text, StandardCharsets.UTF_8) : text));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** In a JSON body a {field} standing alone as a value becomes the JSON of the value; inside a string it becomes text */
    private String fillJson(String template, Resolver values) {
        Matcher m = PLACEHOLDER.matcher(template);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String name = m.group(1);
            if (name.equals("self") || name.startsWith("env:")) {
                m.appendReplacement(out, Matcher.quoteReplacement(m.group(0)));
                continue;
            }
            Object v = values.value(name);
            boolean quoted = m.start() > 0 && template.charAt(m.start() - 1) == '"' && m.end() < template.length() && template.charAt(m.end()) == '"';
            String text;
            if (quoted) {
                String s = v == null ? "" : String.valueOf(v);
                text = mapper.writeValueAsString(s);
                text = text.substring(1, text.length() - 1);
            } else {
                text = mapper.writeValueAsString(v);
            }
            m.appendReplacement(out, Matcher.quoteReplacement(text));
        }
        m.appendTail(out);
        return out.toString();
    }

    static String env(String value) {
        Matcher m = ENV.matcher(value == null ? "" : value);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String resolved = System.getenv(m.group(1));
            m.appendReplacement(out, Matcher.quoteReplacement(resolved == null ? "" : resolved));
        }
        m.appendTail(out);
        return out.toString();
    }

    private String self(String url) {
        if (url == null || !url.contains("{self}")) {
            return url;
        }
        int port = context instanceof WebServerApplicationContext web && web.getWebServer() != null ? web.getWebServer().getPort() : 8080;
        return url.replace("{self}", "http://localhost:" + port);
    }

    /** A dotted path into the reply; "" or "." is the whole reply; "items[0].name" indexes arrays */
    static JsonNode at(JsonNode root, String path) {
        if (root == null || path == null || path.isBlank() || path.equals(".")) {
            return root;
        }
        JsonNode node = root;
        for (String part : path.split("\\.")) {
            if (node == null) {
                return null;
            }
            Matcher idx = Pattern.compile("^(\\w*)\\[(\\d+)]$").matcher(part.trim());
            if (idx.matches()) {
                node = idx.group(1).isEmpty() ? node : node.get(idx.group(1));
                node = node == null ? null : node.get(Integer.parseInt(idx.group(2)));
            } else {
                node = node.get(part.trim());
            }
        }
        return node;
    }

    private Object toValue(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) {
            return null;
        }
        if (node.isTextual()) {
            return node.asText();
        }
        if (node.isBoolean()) {
            return node.asBoolean();
        }
        if (node.isIntegralNumber()) {
            return node.asLong();
        }
        if (node.isNumber()) {
            return node.asDouble();
        }
        // Objects and lists stay JSON nodes: the engine stores them as JSON variables (readable in the monitor and by
        // forms, iterable by a repeated step), not as Java-serialised blobs
        return node;
    }
}
