package com.orchestration.platform.engine.lookups;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

/**
 * Reference data a form control can search: autocompletes, choice columns of a table and tree views
 * pick from a lookup by name, so forms never call arbitrary URLs. Built-in lookups cover what the
 * capital-markets demos need (countries, currencies, entity types, counterparties, instruments,
 * books); further ones are configured ({@code platform.lookups}) as REST calls or static lists.
 */
@Service
public class LookupService {

    /** How the editor lists a lookup. */
    public record LookupInfo(String name, String label, String description, boolean hierarchical) {
    }

    /** One entry: the stored value, what people see, the parent entry of a hierarchy, and any extra data. */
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

    private final Map<String, Lookup> lookups = new LinkedHashMap<>();

    private record Lookup(LookupInfo info, Function<Query, List<Entry>> search) {
    }

    /** What a control asks for: free text, an optional parent of a hierarchy, a limit; or every entry of a hierarchy. */
    public record Query(String text, String parent, int limit, List<String> values, boolean all) {
        public Query(String text, String parent, int limit, List<String> values) {
            this(text, parent, limit, values, false);
        }
    }

    public LookupService(LookupProperties properties, RestClient rest) {
        register(new LookupInfo("countries", "Countries", "ISO 3166 country codes", false), StaticData.COUNTRIES);
        register(new LookupInfo("currencies", "Currencies", "ISO 4217 currency codes", false), StaticData.CURRENCIES);
        register(new LookupInfo("entityTypes", "Legal entity types", "Corporate, fund, bank, ...", false), StaticData.ENTITY_TYPES);
        register(new LookupInfo("counterparties", "Counterparties", "Synthetic counterparty master (demo)", false), StaticData.COUNTERPARTIES);
        register(new LookupInfo("instruments", "Instruments", "Synthetic security master: ISIN and name (demo)", false), StaticData.INSTRUMENTS);
        register(new LookupInfo("books", "Books and desks", "Trading desks and their books (demo hierarchy)", true), StaticData.BOOKS);
        register(new LookupInfo("legalEntities", "Legal entity hierarchy", "Group, holding companies and subsidiaries (demo hierarchy)", true), StaticData.LEGAL_ENTITIES);
        register(new LookupInfo("documentTypes", "KYC document types", "Documents a client can provide", false), StaticData.DOCUMENT_TYPES);
        properties.lookups().forEach(cfg -> {
            if (cfg.values() != null && !cfg.values().isEmpty()) {
                register(new LookupInfo(cfg.name(), cfg.label(), cfg.description(), false),
                        cfg.values().stream().map(v -> Entry.of(v.value(), v.label() == null ? v.value() : v.label(), v.parent())).toList());
            } else if (cfg.url() != null) {
                lookups.put(cfg.name(), new Lookup(new LookupInfo(cfg.name(), cfg.label(), cfg.description(), false), q -> remote(rest, cfg, q)));
            }
        });
    }

    private void register(LookupInfo info, List<Entry> entries) {
        lookups.put(info.name(), new Lookup(info, q -> filter(entries, q)));
    }

    public List<LookupInfo> list() {
        return lookups.values().stream().map(Lookup::info).toList();
    }

    public Optional<List<Entry>> search(String name, Query query) {
        Lookup lookup = lookups.get(name);
        return lookup == null ? Optional.empty() : Optional.of(lookup.search().apply(query));
    }

    /** Text matches the label or the value, prefix matches first; a parent restricts a hierarchy to its children. */
    static List<Entry> filter(List<Entry> entries, Query q) {
        String text = q.text() == null ? "" : q.text().trim().toLowerCase(Locale.ROOT);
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
            if (!q.all() && q.parent() == null && q.text() == null && e.parent() != null && entries.stream().anyMatch(x -> x.parent() == null)) {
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

    /** A configured REST lookup: GET url with {q} and {parent} replaced; the reply is a list of objects. */
    @SuppressWarnings("unchecked")
    private static List<Entry> remote(RestClient rest, LookupProperties.LookupConfig cfg, Query q) {
        String url = cfg.url().replace("{q}", q.text() == null ? "" : q.text()).replace("{parent}", q.parent() == null ? "" : q.parent());
        List<Map<String, Object>> rows = rest.get().uri(url).retrieve().body(List.class);
        if (rows == null) {
            return List.of();
        }
        String valueField = cfg.valueField() == null ? "value" : cfg.valueField();
        String labelField = cfg.labelField() == null ? "label" : cfg.labelField();
        List<Entry> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Object value = row.get(valueField);
            if (value == null) {
                continue;
            }
            Object label = row.getOrDefault(labelField, value);
            Object parent = cfg.parentField() == null ? null : row.get(cfg.parentField());
            out.add(Entry.of(String.valueOf(value), String.valueOf(label), parent == null ? null : String.valueOf(parent), row));
            if (out.size() >= q.limit()) {
                break;
            }
        }
        return out;
    }
}
