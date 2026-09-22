package com.orchestration.platform.engine.catalog;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Things the editor needs to know that are not discoverable from code: the AI agents (external
 * workers) that may be running, with the topic each listens on and the variables it uses.
 */
@ConfigurationProperties(prefix = "platform")
public record PlatformProperties(List<AgentInfo> agents) {

    public record AgentInfo(String topic, String label, String description, List<String> reads, List<String> writes) {
    }

    public PlatformProperties {
        agents = agents == null ? List.of() : agents;
    }
}
