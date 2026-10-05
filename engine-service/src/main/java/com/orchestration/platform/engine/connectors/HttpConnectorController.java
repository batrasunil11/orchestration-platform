package com.orchestration.platform.engine.connectors;

import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The Connectors screen: HTTP connectors defined without code, tried against the real API, saved and deleted. */
@RestController
@RequestMapping("/api/connectors")
public class HttpConnectorController {

    private final HttpConnectorService connectors;

    private final PermissionService permissions;

    public HttpConnectorController(HttpConnectorService connectors, PermissionService permissions) {
        this.connectors = connectors;
        this.permissions = permissions;
    }

    @GetMapping
    public List<HttpConnectorDefinition> list() {
        return connectors.list();
    }

    @GetMapping("/{name}")
    public ResponseEntity<HttpConnectorDefinition> get(@PathVariable String name) {
        return connectors.find(name).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    public record PreviewRequest(HttpConnectorDefinition definition, Map<String, Object> sample) {
    }

    /** Calls the API with sample case data and returns the raw reply plus what the mapping would write */
    @PostMapping("/preview")
    public ResponseEntity<Map<String, Object>> preview(@RequestBody PreviewRequest request) {
        if (request.definition() == null || request.definition().url() == null || request.definition().url().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "The URL is empty."));
        }
        HttpConnectorService.Outcome outcome = connectors.preview(request.definition(), request.sample());
        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("url", outcome.url());
        body.put("reply", outcome.reply());
        body.put("writes", outcome.variables());
        if (outcome.error() != null) {
            body.put("error", outcome.error());
        }
        return ResponseEntity.ok(body);
    }

    @PutMapping("/{name}")
    public ResponseEntity<Map<String, Object>> save(@PathVariable String name, @RequestBody HttpConnectorDefinition definition, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_DATA);
        if (!name.matches("[A-Za-z_][\\w-]*")) {
            return ResponseEntity.badRequest().body(Map.of("message", "The name may only use letters, digits, _ and -."));
        }
        if (!name.equals(definition.name())) {
            return ResponseEntity.badRequest().body(Map.of("message", "The name in the URL and in the definition differ."));
        }
        if (definition.url() == null || definition.url().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "The URL is empty."));
        }
        connectors.save(definition);
        return ResponseEntity.status(HttpStatus.OK).body(Map.of("saved", name));
    }

    @DeleteMapping("/{name}")
    public ResponseEntity<Void> delete(@PathVariable String name, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_DATA);
        return connectors.delete(name) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
