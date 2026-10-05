package com.orchestration.platform.engine.forms;

import com.orchestration.platform.engine.registry.ModelVersion;
import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Published forms for the screens, and publishing from the form builder. */
@RestController
@RequestMapping("/api/forms")
public class FormController {

    private final FormService forms;
    private final PermissionService permissions;

    public FormController(FormService forms, PermissionService permissions) {
        this.forms = forms;
        this.permissions = permissions;
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return forms.list();
    }

    @GetMapping("/{key}")
    public ResponseEntity<Map<String, Object>> get(@PathVariable String key) {
        return forms.get(key).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    /** Publishes the definition in the body as the next version of its key. */
    @PostMapping
    public ModelVersion publish(@RequestBody String json, @RequestParam(required = false) String author, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_FORMS);
        return forms.publish(json, author != null && !author.isBlank() ? author : user);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String, Object>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
    }
}
