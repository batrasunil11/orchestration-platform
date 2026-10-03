package com.orchestration.platform.engine.lookups;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Lookups configured for a deployment ({@code platform.lookups} in application.yml), in the same shape
 * as the ones saved from the UI: a static list of values, or a REST call whose URL takes the typed text
 * as {@code {q}}, a hierarchy's parent as {@code {parent}} and any other {@code {name}} from the case.
 */
@ConfigurationProperties(prefix = "platform")
public record LookupProperties(List<LookupDefinition> lookups) {

    public LookupProperties {
        lookups = lookups == null ? List.of() : lookups;
    }
}
