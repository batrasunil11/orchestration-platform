package com.orchestration.platform.engine.projects;

import com.orchestration.platform.engine.registry.ModelRegistry;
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

/** Projects: listing for the switcher, creating and renaming for administrators. */
@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectStore projects;
    private final ModelRegistry registry;
    private final PermissionService permissions;

    public ProjectController(ProjectStore projects, ModelRegistry registry, PermissionService permissions) {
        this.projects = projects;
        this.registry = registry;
        this.permissions = permissions;
    }

    public record ProjectRequest(String key, String name, String description) {
    }

    @GetMapping
    public List<ProjectStore.Project> list() {
        return projects.list();
    }

    @GetMapping("/{key}")
    public ResponseEntity<ProjectStore.Project> get(@PathVariable String key) {
        return projects.find(key).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    @PostMapping
    public ResponseEntity<Object> create(@RequestBody ProjectRequest request, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.MANAGE_PROJECTS);
        String key = request.key() == null ? "" : request.key().trim();
        if (!ProjectContext.isValidKey(key)) {
            return ResponseEntity.badRequest().body(Map.of("message", "A project key is lower-case letters, digits and dashes, for example client-onboarding."));
        }
        if (request.name() == null || request.name().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "The project needs a name."));
        }
        if (projects.find(key).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "There is already a project with the key \"" + key + "\"."));
        }
        return ResponseEntity.ok(projects.create(key, request.name().trim(), blankToNull(request.description()), user));
    }

    @PutMapping("/{key}")
    public ResponseEntity<Object> update(@PathVariable String key, @RequestBody ProjectRequest request, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.MANAGE_PROJECTS);
        if (request.name() == null || request.name().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "The project needs a name."));
        }
        return projects.update(key, request.name().trim(), blankToNull(request.description()))
                .<ResponseEntity<Object>>map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    /** Deletes an empty project; one with deployed models is refused so nothing is orphaned */
    @DeleteMapping("/{key}")
    public ResponseEntity<Object> delete(@PathVariable String key, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.MANAGE_PROJECTS);
        if (ProjectContext.DEFAULT.equals(key)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "The demo project cannot be deleted."));
        }
        int deployed = registry.countDeployed(key);
        if (deployed > 0) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "The project still has " + deployed + " deployed model version(s); delete them first."));
        }
        return projects.delete(key) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
