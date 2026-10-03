package com.orchestration.platform.engine.lookups;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Lookups configured for a deployment ({@code platform.lookups}): either a static list of values or
 * a REST call whose URL takes the typed text as {@code {q}} (and a hierarchy's parent as {@code {parent}}).
 */
@ConfigurationProperties(prefix = "platform")
public record LookupProperties(List<LookupConfig> lookups) {

    public record LookupConfig(String name, String label, String description, String url, String valueField, String labelField,
                               String parentField, List<Value> values) {
    }

    public record Value(String value, String label, String parent) {
    }

    public LookupProperties {
        lookups = lookups == null ? List.of() : lookups;
    }
}
