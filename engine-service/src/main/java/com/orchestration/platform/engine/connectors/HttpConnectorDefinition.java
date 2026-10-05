package com.orchestration.platform.engine.connectors;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A connector defined without code: a process step that calls an HTTP API and copies fields of the reply
 * into case data. The URL, headers and body are templates where {@code {field}} is a case data field
 * (URL-encoded in the URL, JSON-encoded in the body), {@code {self}} this engine and {@code {env:NAME}}
 * a secret from the environment. The reply mapping says which case data field receives which part of the
 * reply (a dotted path; "." or empty for the whole reply).
 *
 * @param name     technical name, used in the process ({@code flowable:field connector})
 * @param writes   case data field <- dotted path into the reply
 * @param onError  "fail" raises CONNECTOR_FAILED (a model can catch it); "skip" writes nothing and goes on
 * @param source   config (application.yml) or saved (the UI)
 */
public record HttpConnectorDefinition(String name, String label, String description, String method, String url,
                                      Map<String, String> headers, String body, Map<String, String> writes,
                                      Integer timeoutSeconds, String onError, String source) {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z_][\\w.]*)}");

    public HttpConnectorDefinition {
        method = method == null || method.isBlank() ? (body != null && !body.isBlank() ? "POST" : "GET") : method.toUpperCase();
        headers = headers == null ? Map.of() : headers;
        writes = writes == null ? Map.of() : new LinkedHashMap<>(writes);
        timeoutSeconds = timeoutSeconds == null || timeoutSeconds <= 0 ? 30 : timeoutSeconds;
        onError = onError == null || onError.isBlank() ? "fail" : onError;
        source = source == null ? "saved" : source;
        label = label == null || label.isBlank() ? name : label;
    }

    /** Case data fields the call needs: every {field} in the URL, headers and body (first segment of a path) */
    public List<String> reads() {
        LinkedHashSet<String> names = new LinkedHashSet<>();
        List<String> texts = new ArrayList<>();
        texts.add(url);
        texts.add(body);
        texts.addAll(headers.values());
        for (String text : texts) {
            if (text == null) {
                continue;
            }
            Matcher m = PLACEHOLDER.matcher(text);
            while (m.find()) {
                String name = m.group(1);
                if (!name.equals("self") && !name.startsWith("env:")) {
                    names.add(name.split("\\.")[0]);
                }
            }
        }
        return new ArrayList<>(names);
    }

    public HttpConnectorDefinition withSource(String newSource) {
        return new HttpConnectorDefinition(name, label, description, method, url, headers, body, writes, timeoutSeconds, onError, newSource);
    }

    /** How the editor lists it, next to the Java connectors */
    public RestConnector.ConnectorInfo info() {
        return new RestConnector.ConnectorInfo(name, label, reads(), new ArrayList<>(writes.keySet()), "http");
    }
}
