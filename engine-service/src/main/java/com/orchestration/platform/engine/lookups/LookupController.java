package com.orchestration.platform.engine.lookups;

import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Data sources for form controls: the list of lookups, a search in one of them, and (for the Data sources
 * screen) reading, trying, saving and deleting definitions.
 */
@RestController
@RequestMapping("/api/lookups")
@EnableConfigurationProperties(LookupProperties.class)
public class LookupController {

    private final LookupService lookups;

    private final PermissionService permissions;

    public LookupController(LookupService lookups, PermissionService permissions) {
        this.lookups = lookups;
        this.permissions = permissions;
    }

    @GetMapping
    public List<LookupDefinition.LookupInfo> list() {
        return lookups.list();
    }

    /**
     * @param q      text typed so far (label or value)
     * @param parent for a hierarchy: the entry whose children are wanted; without it (and without text) the roots
     * @param values specific values to resolve to entries (for showing labels of stored values)
     * @param all    every entry of a hierarchy at once (a tree view builds it client-side)
     * @param query  every other request parameter; {@code p.<name>} fills the {@code {name}} placeholders of a REST lookup
     */
    @GetMapping("/{name}")
    public ResponseEntity<List<LookupService.Entry>> search(@PathVariable String name,
                                                            @RequestParam(required = false) String q,
                                                            @RequestParam(required = false) String parent,
                                                            @RequestParam(required = false) List<String> values,
                                                            @RequestParam(defaultValue = "50") int limit,
                                                            @RequestParam(defaultValue = "false") boolean all,
                                                            @RequestParam Map<String, String> query) {
        return lookups.search(name, new LookupService.Query(q, parent, Math.max(1, Math.min(limit, 500)), values, all, params(query)))
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/{name}/definition")
    public ResponseEntity<LookupDefinition> definition(@PathVariable String name) {
        return lookups.definition(name).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/{name}")
    public LookupDefinition save(@PathVariable String name, @RequestBody LookupDefinition definition, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_DATA);
        LookupDefinition named = new LookupDefinition(name, definition.label(), definition.description(), definition.kind(), definition.hierarchical(),
                definition.values(), definition.url(), definition.method(), definition.headers(), definition.body(), definition.itemsPath(),
                definition.valueField(), definition.labelField(), definition.parentField(), definition.cacheSeconds(), "saved");
        return lookups.save(named);
    }

    @DeleteMapping("/{name}")
    public ResponseEntity<Void> delete(@PathVariable String name, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_DATA);
        return lookups.delete(name) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /** Tries a definition as typed in the UI: the body is the definition plus q, parent and params. */
    public record PreviewRequest(LookupDefinition definition, String q, String parent, Map<String, String> params) {
    }

    @PostMapping("/preview")
    public LookupService.Preview preview(@RequestBody PreviewRequest request) {
        return lookups.preview(request.definition(), new LookupService.Query(request.q(), request.parent(), 500, null, true,
                request.params() == null ? Map.of() : request.params()));
    }

    private static Map<String, String> params(Map<String, String> query) {
        Map<String, String> params = new LinkedHashMap<>();
        query.forEach((k, v) -> {
            if (k.startsWith("p.") && k.length() > 2) {
                params.put(k.substring(2), v);
            }
        });
        return params;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String, Object>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
    }
}
