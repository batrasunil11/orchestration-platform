package com.orchestration.platform.engine.dashboards;

import com.orchestration.platform.engine.registry.ModelInspector;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

/**
 * Dashboard settings of a process ({ "kind": "dashboard", "processKey", "subject", "columns", "statuses",
 * "filters", "defaultTemplate", ... }), versioned in the registry like forms, one per process and project.
 * The dashboard library reads them to know which fields to show, how to name the statuses and what to
 * filter by; without any, it derives sensible defaults itself.
 */
@RestController
@RequestMapping("/api/dashboards")
public class DashboardController {

    private final ModelRegistry registry;
    private final ObjectMapper mapper;
    private final PermissionService permissions;

    public DashboardController(ModelRegistry registry, ObjectMapper mapper, PermissionService permissions) {
        this.registry = registry;
        this.mapper = mapper;
        this.permissions = permissions;
    }

    /** The latest published settings of every process that has some, with the version number */
    @GetMapping
    public List<Map<String, Object>> list() {
        return registry.latestDeployed(ModelVersion.ModelType.DASHBOARD).stream()
                .map(v -> registry.sourceXml(v.id()).map(json -> withVersion(parse(json), v.version())).orElse(null))
                .filter(d -> d != null)
                .toList();
    }

    /** The published settings of a process; 204 (not 404) when none exist, since that is the usual case and no error */
    @GetMapping("/{processKey}")
    public ResponseEntity<Map<String, Object>> get(@PathVariable String processKey) {
        return registry.latestSourceXml(ModelVersion.ModelType.DASHBOARD, processKey).map(this::parse).map(ResponseEntity::ok).orElse(ResponseEntity.noContent().build());
    }

    /** Publishes the settings in the body as the next version for their process */
    @PostMapping
    public ModelVersion publish(@RequestBody String json, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_DASHBOARDS);
        ModelInspector.Info info = ModelInspector.inspect(json);
        if (info.type() != ModelVersion.ModelType.DASHBOARD) {
            throw new IllegalArgumentException("Not dashboard settings: the JSON needs \"kind\": \"dashboard\" and a \"processKey\"");
        }
        String normalised;
        try {
            normalised = mapper.writeValueAsString(parse(json));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not readable dashboard settings: " + e.getMessage(), e);
        }
        return registry.record(ModelVersion.ModelType.DASHBOARD, info.key(), info.name(), info.key() + ".dashboard.json", normalised, normalised, null, user);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parse(String json) {
        try {
            return mapper.readValue(json, LinkedHashMap.class);
        } catch (Exception e) {
            throw new IllegalArgumentException("Not readable dashboard settings: " + e.getMessage(), e);
        }
    }

    private static Map<String, Object> withVersion(Map<String, Object> settings, int version) {
        settings.put("version", version);
        return settings;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String, Object>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
    }
}
