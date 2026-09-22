package com.orchestration.platform.engine.catalog;

import com.orchestration.platform.engine.connectors.RestConnector;
import com.orchestration.platform.engine.connectors.RestConnector.ConnectorInfo;
import java.util.List;
import java.util.Map;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What the process editor can offer in its drop-downs: the connectors registered in this service and
 * the AI agents configured for it. Models, forms and groups come from their own endpoints.
 */
@RestController
@RequestMapping("/api/catalog")
@EnableConfigurationProperties(PlatformProperties.class)
public class CatalogController {

    private final List<ConnectorInfo> connectors;
    private final PlatformProperties platform;

    public CatalogController(Map<String, RestConnector> connectorBeans, PlatformProperties platform) {
        this.connectors = connectorBeans.entrySet().stream()
                .map(e -> e.getValue().info(e.getKey()))
                .sorted((a, b) -> a.label().compareToIgnoreCase(b.label()))
                .toList();
        this.platform = platform;
    }

    @GetMapping("/connectors")
    public List<ConnectorInfo> connectors() {
        return connectors;
    }

    @GetMapping("/agents")
    public List<PlatformProperties.AgentInfo> agents() {
        return platform.agents();
    }
}
