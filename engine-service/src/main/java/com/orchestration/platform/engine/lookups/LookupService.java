package com.orchestration.platform.engine.lookups;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClient.RequestBodySpec;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Reference data a form control can search: drop-downs, autocompletes, choice columns of a table and tree
 * views pick from a lookup by name, so forms never call arbitrary URLs and credentials stay on the server.
 * Three kinds of definition live side by side: built-in lists for the demos, {@code platform.lookups} in
 * application.yml, and definitions saved from the UI (the Data sources screen), which can be tried against
 * the real API before they are used.
 */
@Service
public class LookupService {

    private static final Logger log = LoggerFactory.getLogger(LookupService.class);
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z_][\\w]*)}");
    private static final Pattern ENV = Pattern.compile("\\{env:([A-Za-z_][\\w]*)}");

    /** One entry: the stored value, what people see, the parent entry of a hierarchy, and the whole record. */
    public record Entry(String value, String label, String parent, Map<String, Object> data) {
        static Entry of(String value, String label) {
            return new Entry(value, label, null, Map.of());
        }

        static Entry of(String value, String label, String parent) {
            return new Entry(value, label, parent, Map.of());
        }

        static Entry of(String value, String label, String parent, Map<String, Object> data) {
            return new Entry(value, label, parent, data);
        }
    }

    /**
     * What a control asks for: free text, an optional parent of a hierarchy, specific values to resolve, every
     * entry of a hierarchy at once, and the parameters the URL template needs.
     */
    public record Query(String text, String parent, int limit, List<String> values, boolean all, Map<String, String> params) {
        public Query(String text, String parent, int limit, List<String> values) {
            this(text, parent, limit, values, false, Map.of());
        }

        public Query(String text, String parent, int limit, List<String> values, boolean all) {
            this(text, parent, limit, values, all, Map.of());
        }

        public Query {
            params = params == null ? Map.of() : params;
        }
    }

    /** What the Data sources screen shows when a definition is tried: the mapped entries and the reply itself */
    public record Preview(List<Entry> entries, int count, String raw, List<String> keys, String requestUrl, String error) {
    }

    private final LookupStore store;
    private final RestClient rest;
    private final ObjectMapper mapper;
    private final ObjectProvider<WebServerApplicationContext> webServer;
    private final List<LookupDefinition> builtIn = new ArrayList<>();
    /** Built-in entries keep their extra record data (country, lei, ...), which a static Value cannot hold */
    private final Map<String, List<Entry>> builtInEntries = new LinkedHashMap<>();
    private final List<LookupDefinition> configured;
    private volatile Map<String, LookupDefinition> definitions = new LinkedHashMap<>();
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    private record Cached(Instant until, List<Entry> entries) {
    }

    public LookupService(LookupProperties properties, LookupStore store, RestClient rest, ObjectMapper mapper, ObjectProvider<WebServerApplicationContext> webServer) {
        this.store = store;
        this.rest = rest;
        this.mapper = mapper;
        this.webServer = webServer;
        builtIn.add(statics("countries", "Countries", "ISO 3166 country codes", false, StaticData.COUNTRIES));
        builtIn.add(statics("currencies", "Currencies", "ISO 4217 currency codes", false, StaticData.CURRENCIES));
        builtIn.add(statics("entityTypes", "Legal entity types", "Corporate, fund, bank, ...", false, StaticData.ENTITY_TYPES));
        builtIn.add(statics("counterparties", "Counterparties", "Synthetic counterparty master (demo): the record carries country, entityType and lei", false, StaticData.COUNTERPARTIES));
        builtIn.add(statics("instruments", "Instruments", "Synthetic security master: ISIN and name (demo); the record carries assetClass and currency", false, StaticData.INSTRUMENTS));
        builtIn.add(statics("books", "Books and desks", "Trading desks and their books (demo hierarchy)", true, StaticData.BOOKS));
        builtIn.add(statics("legalEntities", "Legal entity hierarchy", "Group, holding companies and subsidiaries (demo hierarchy)", true, StaticData.LEGAL_ENTITIES));
        builtIn.add(statics("documentTypes", "KYC document types", "Documents a client can provide", false, StaticData.DOCUMENT_TYPES));
        this.configured = properties.lookups().stream().map(d -> d.withSource("config")).toList();
        refresh();
    }

    private LookupDefinition statics(String name, String label, String description, boolean hierarchical, List<Entry> entries) {
        builtInEntries.put(name, entries);
        return new LookupDefinition(name, label, description, "static", hierarchical,
                entries.stream().map(e -> new LookupDefinition.Value(e.value(), e.label(), e.parent())).toList(),
                null, null, null, null, null, null, null, null, 0, "built-in");
    }

    /** Rebuilds the registry: built-in, then application.yml, then what the UI saved (later ones win by name) */
    public final synchronized void refresh() {
        Map<String, LookupDefinition> next = new LinkedHashMap<>();
        builtIn.forEach(d -> next.put(d.name(), d));
        configured.forEach(d -> next.put(d.name(), d));
        try {
            store.all().forEach(d -> next.put(d.name(), d));
        } catch (RuntimeException e) {
            log.warn("Saved lookups could not be read: {}", e.getMessage());
        }
        definitions = next;
        cache.clear();
    }

    public List<LookupDefinition.LookupInfo> list() {
        return definitions.values().stream().map(LookupDefinition::info).toList();
    }

    public Optional<LookupDefinition> definition(String name) {
        return Optional.ofNullable(definitions.get(name));
    }

    /** Saves a definition from the UI; built-in names cannot be redefined */
    public LookupDefinition save(LookupDefinition definition) {
        if (definition.name() == null || !definition.name().matches("[A-Za-z][\\w-]{0,127}")) {
            throw new IllegalArgumentException("The name must start with a letter and contain only letters, digits, _ or -");
        }
        if (builtIn.stream().anyMatch(b -> b.name().equals(definition.name()))) {
            throw new IllegalArgumentException("\"" + definition.name() + "\" is a built-in lookup and cannot be changed; choose another name");
        }
        if (definition.isRest() && (definition.url() == null || definition.url().isBlank())) {
            throw new IllegalArgumentException("A REST data source needs a URL");
        }
        store.save(definition);
        refresh();
        return definitions.get(definition.name());
    }

    public boolean delete(String name) {
        boolean removed = store.delete(name);
        refresh();
        return removed;
    }

    public Optional<List<Entry>> search(String name, Query query) {
        LookupDefinition definition = definitions.get(name);
        if (definition == null) {
            return Optional.empty();
        }
        return Optional.of(definition.isRest() ? searchRest(definition, query) : filter(entriesOf(definition), query));
    }

    /** Tries a definition (saved or not) and shows what comes back, so the mapping can be chosen from the real reply */
    public Preview preview(LookupDefinition definition, Query query) {
        if (!definition.isRest()) {
            List<Entry> entries = filter(entriesOf(definition), query);
            return new Preview(entries, entries.size(), null, List.of("value", "label", "parent"), null, null);
        }
        String url = fill(self(definition.url()), query);
        try {
            String reply = call(definition, url, query);
            JsonNode root = mapper.readTree(reply);
            JsonNode items = itemsOf(root, definition.itemsPath());
            List<String> keys = new ArrayList<>();
            if (items != null && items.isArray() && !items.isEmpty() && items.get(0).isObject()) {
                keys.addAll(items.get(0).propertyNames());
            }
            List<Entry> entries = items == null ? List.of() : mapItems(items, definition, Integer.MAX_VALUE);
            String raw = reply.length() > 6000 ? reply.substring(0, 6000) + "\n… (" + reply.length() + " characters)" : reply;
            String error = items == null ? "No array found at \"" + (definition.itemsPath() == null ? "" : definition.itemsPath()) + "\" in the reply" : null;
            return new Preview(entries.size() > 50 ? entries.subList(0, 50) : entries, entries.size(), raw, keys, url, error);
        } catch (RuntimeException e) {
            return new Preview(List.of(), 0, null, List.of(), url, e.getMessage());
        }
    }

    // ---- static lists -----------------------------------------------------------------------------------

    private List<Entry> entriesOf(LookupDefinition definition) {
        List<Entry> builtInList = "built-in".equals(definition.source()) ? builtInEntries.get(definition.name()) : null;
        if (builtInList != null) {
            return builtInList;
        }
        return definition.values().stream().map(v -> Entry.of(v.value(), v.label() == null ? v.value() : v.label(), v.parent())).toList();
    }

    /** {self} in a URL is this engine service (the demo data sources call its mock systems) */
    private String self(String template) {
        if (template == null || !template.contains("{self}")) {
            return template;
        }
        WebServerApplicationContext context = webServer.getIfAvailable();
        int port = context != null && context.getWebServer() != null ? context.getWebServer().getPort() : 8080;
        return template.replace("{self}", "http://localhost:" + port);
    }

    /** Text matches the label or the value, prefix matches first; a parent restricts a hierarchy to its children. */
    static List<Entry> filter(List<Entry> entries, Query q) {
        String text = q.text() == null ? "" : q.text().trim().toLowerCase(Locale.ROOT);
        boolean hierarchy = entries.stream().anyMatch(e -> e.parent() != null) && entries.stream().anyMatch(x -> x.parent() == null);
        List<Entry> out = new ArrayList<>();
        for (Entry e : entries) {
            if (q.values() != null && !q.values().isEmpty()) {
                if (q.values().contains(e.value())) {
                    out.add(e);
                }
                continue;
            }
            if (q.parent() != null && !q.parent().equals(e.parent())) {
                continue;
            }
            if (!q.all() && q.parent() == null && q.text() == null && e.parent() != null && hierarchy) {
                continue; // no text, no parent: the roots of a hierarchy
            }
            String label = e.label().toLowerCase(Locale.ROOT);
            String value = e.value().toLowerCase(Locale.ROOT);
            if (text.isEmpty() || label.contains(text) || value.contains(text)) {
                out.add(e);
            }
        }
        if (!text.isEmpty()) {
            out.sort(Comparator.comparing((Entry e) -> !(e.label().toLowerCase(Locale.ROOT).startsWith(text) || e.value().toLowerCase(Locale.ROOT).startsWith(text)))
                    .thenComparing(Entry::label, String.CASE_INSENSITIVE_ORDER));
        }
        return out.size() > q.limit() ? out.subList(0, q.limit()) : out;
    }

    // ---- REST ---------------------------------------------------------------------------------------------

    private List<Entry> searchRest(LookupDefinition definition, Query q) {
        // Resolving stored values (to show their labels): look in the unfiltered reply first, then ask the
        // API for each value as the text, and keep exact matches on the value
        if (q.values() != null && !q.values().isEmpty()) {
            LinkedHashSet<Entry> found = new LinkedHashSet<>();
            List<Entry> everything = fetch(definition, new Query(definition.searchesRemotely() ? "" : null, q.parent(), 500, null, true, q.params()));
            for (String value : q.values().subList(0, Math.min(q.values().size(), 10))) {
                Optional<Entry> hit = everything.stream().filter(e -> e.value().equals(value)).findFirst();
                if (hit.isEmpty() && definition.searchesRemotely()) {
                    hit = fetch(definition, new Query(value, q.parent(), 500, null, true, q.params())).stream().filter(e -> e.value().equals(value)).findFirst();
                }
                hit.ifPresent(found::add);
            }
            return new ArrayList<>(found);
        }
        List<Entry> entries = fetch(definition, q);
        if (definition.searchesRemotely()) {
            // The API searched; only the hierarchy and the limit are applied here
            Query rest = new Query(null, q.parent(), q.limit(), null, q.all(), q.params());
            return filter(entries, rest);
        }
        return filter(entries, q);
    }

    private List<Entry> fetch(LookupDefinition definition, Query q) {
        String url = fill(self(definition.url()), q);
        String body = definition.body() == null ? null : fill(definition.body(), q);
        String key = definition.name() + "|" + definition.method() + "|" + url + "|" + body;
        Cached cached = cache.get(key);
        if (cached != null && cached.until().isAfter(Instant.now())) {
            return cached.entries();
        }
        List<Entry> entries;
        try {
            JsonNode root = mapper.readTree(call(definition, url, q));
            JsonNode items = itemsOf(root, definition.itemsPath());
            entries = items == null ? List.of() : mapItems(items, definition, 500);
        } catch (RuntimeException e) {
            log.warn("Lookup {} failed for {}: {}", definition.name(), url, e.getMessage());
            entries = List.of();
        }
        if (definition.cacheSeconds() > 0) {
            cache.put(key, new Cached(Instant.now().plusSeconds(definition.cacheSeconds()), entries));
        }
        return entries;
    }

    private String call(LookupDefinition definition, String url, Query q) {
        RequestBodySpec request = rest.method(HttpMethod.valueOf(definition.method())).uri(url).accept(MediaType.APPLICATION_JSON);
        definition.headers().forEach((name, value) -> request.header(name, env(value)));
        if (definition.body() != null && !definition.body().isBlank() && !definition.method().equals("GET")) {
            request.contentType(MediaType.APPLICATION_JSON).body(fill(definition.body(), q));
        }
        String reply = request.retrieve().body(String.class);
        return reply == null ? "null" : reply;
    }

    /** {q}, {parent} and {param} placeholders replaced by their URL-encoded values; unknown ones become empty */
    static String fill(String template, Query q) {
        if (template == null) {
            return null;
        }
        Matcher m = PLACEHOLDER.matcher(template);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String name = m.group(1);
            String value = switch (name) {
                case "q" -> q.text() == null ? "" : q.text();
                case "parent" -> q.parent() == null ? "" : q.parent();
                default -> q.params().getOrDefault(name, "");
            };
            m.appendReplacement(out, Matcher.quoteReplacement(URLEncoder.encode(value, StandardCharsets.UTF_8)));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** {env:NAME} in a header value is read from the environment, so secrets never sit in a definition */
    static String env(String value) {
        if (value == null) {
            return "";
        }
        Matcher m = ENV.matcher(value);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String resolved = System.getenv(m.group(1));
            m.appendReplacement(out, Matcher.quoteReplacement(resolved == null ? "" : resolved));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** The array in a reply: at the dotted path when given, the root when it is an array, else the first array in the root object */
    static JsonNode itemsOf(JsonNode root, String itemsPath) {
        if (root == null) {
            return null;
        }
        JsonNode node = root;
        if (itemsPath != null && !itemsPath.isBlank()) {
            for (String part : itemsPath.split("\\.")) {
                node = node == null ? null : node.get(part.trim());
            }
            return node != null && node.isArray() ? node : null;
        }
        if (node.isArray()) {
            return node;
        }
        if (node.isObject()) {
            var it = node.properties().iterator();
            while (it.hasNext()) {
                JsonNode candidate = it.next().getValue();
                if (candidate.isArray()) {
                    return candidate;
                }
            }
        }
        return null;
    }

    private List<Entry> mapItems(JsonNode items, LookupDefinition definition, int limit) {
        List<Entry> out = new ArrayList<>();
        for (JsonNode item : items) {
            if (out.size() >= limit) {
                break;
            }
            if (!item.isObject()) {
                String text = item.asText();
                out.add(Entry.of(text, text));
                continue;
            }
            JsonNode value = item.get(definition.valueField());
            if (value == null || value.isNull()) {
                continue;
            }
            JsonNode label = item.get(definition.labelField());
            JsonNode parent = definition.parentField() == null || definition.parentField().isBlank() ? null : item.get(definition.parentField());
            @SuppressWarnings("unchecked")
            Map<String, Object> data = mapper.convertValue(item, Map.class);
            out.add(Entry.of(value.asText(), label == null || label.isNull() ? value.asText() : label.asText(),
                    parent == null || parent.isNull() ? null : parent.asText(), data));
        }
        return out;
    }
}
