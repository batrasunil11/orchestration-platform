package com.orchestration.platform.engine.lookups;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A data source a form control can pick from. Either a static list of values or a REST call. REST URLs
 * (and a POST body) are templates: {@code {q}} is the text typed so far, {@code {parent}} the parent of a
 * hierarchy, and any other {@code {name}} a parameter the control fills from a case variable or another
 * field (for example {@code .../clients/{clientId}/accounts}); {@code {self}} is this engine service. Header
 * values may say {@code {env:NAME}} to take a secret from the engine's environment, so nothing secret is
 * stored with the definition.
 *
 * @param kind       "static" or "rest"
 * @param itemsPath  dotted path to the array in the reply ("data.items"); empty when the reply is the array
 * @param valueField field of an item that is stored (default "value"); labelField what people see
 * @param cacheSeconds how long a REST reply is reused for the same call; 0 = never cached
 * @param source     where the definition comes from: built-in, config (application.yml) or saved (the UI)
 */
public record LookupDefinition(String name, String label, String description, String kind, Boolean hierarchical,
                               List<Value> values,
                               String url, String method, Map<String, String> headers, String body, String itemsPath,
                               String valueField, String labelField, String parentField, Integer cacheSeconds,
                               String source) {

    public record Value(String value, String label, String parent) {
    }

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z_][\\w]*)}");

    public LookupDefinition {
        kind = kind == null ? (url != null && !url.isBlank() ? "rest" : "static") : kind;
        hierarchical = hierarchical != null && hierarchical;
        values = values == null ? List.of() : values;
        method = method == null || method.isBlank() ? "GET" : method.toUpperCase();
        headers = headers == null ? Map.of() : headers;
        valueField = valueField == null || valueField.isBlank() ? "value" : valueField;
        labelField = labelField == null || labelField.isBlank() ? "label" : labelField;
        cacheSeconds = cacheSeconds == null ? 300 : Math.max(0, cacheSeconds);
        source = source == null ? "saved" : source;
    }

    public boolean isRest() {
        return "rest".equals(kind);
    }

    /** Names a control must supply: every placeholder in the URL and body other than q and parent. */
    public List<String> parameters() {
        LinkedHashSet<String> names = new LinkedHashSet<>();
        for (String text : new String[] {url, body}) {
            if (text == null) {
                continue;
            }
            Matcher m = PLACEHOLDER.matcher(text);
            while (m.find()) {
                String name = m.group(1);
                if (!name.equals("q") && !name.equals("parent") && !name.equals("self")) {
                    names.add(name);
                }
            }
        }
        return new ArrayList<>(names);
    }

    /** Whether the API itself searches (the URL mentions {q}); otherwise the engine filters the reply */
    public boolean searchesRemotely() {
        return url != null && url.contains("{q}");
    }

    public LookupDefinition withSource(String newSource) {
        return new LookupDefinition(name, label, description, kind, hierarchical, values, url, method, headers, body, itemsPath,
                valueField, labelField, parentField, cacheSeconds, newSource);
    }

    /** How the editor lists a lookup */
    public LookupInfo info() {
        return new LookupInfo(name, label == null ? name : label, description == null ? "" : description, hierarchical || (parentField != null && !parentField.isBlank()),
                parameters(), source, !"built-in".equals(source), kind);
    }

    public record LookupInfo(String name, String label, String description, boolean hierarchical, List<String> parameters, String source,
                             boolean editable, String kind) {
    }
}
