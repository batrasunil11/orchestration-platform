package com.orchestration.platform.engine.directory;

import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Users and groups for the pickers (queue, assignee, who may start) and the persona switcher. */
@RestController
@RequestMapping("/api/directory")
@EnableConfigurationProperties(DirectoryProperties.class)
public class DirectoryController {

    private final DirectoryProperties directory;
    private final PermissionService permissions;

    public DirectoryController(DirectoryProperties directory, PermissionService permissions) {
        this.directory = directory;
        this.permissions = permissions;
    }

    /**
     * The calling user with their role and what it allows. No X-User (scripts, the "every queue" view)
     * is an administrator until login exists; an unknown user is a viewer.
     */
    @GetMapping("/me")
    public Map<String, Object> me(@RequestHeader(value = "X-User", required = false) String user) {
        Map<String, Object> me = new LinkedHashMap<>();
        Permission.Role role = permissions.roleOf(user);
        permissions.user(user).ifPresentOrElse(u -> {
            me.put("id", u.id());
            me.put("name", u.name());
            me.put("email", u.email());
            me.put("title", u.title());
            me.put("groups", u.groups());
            me.put("supervisor", u.supervisor());
        }, () -> {
            me.put("id", user == null || user.isBlank() ? null : user);
            me.put("name", user == null || user.isBlank() ? "Everyone" : user);
            me.put("groups", List.of());
            me.put("supervisor", user == null || user.isBlank());
        });
        me.put("role", role.key());
        me.put("permissions", role.permissions().stream().map(Enum::name).toList());
        return me;
    }

    @GetMapping("/groups")
    public List<DirectoryProperties.Group> groups() {
        return directory.groups();
    }

    @GetMapping("/users")
    public List<DirectoryProperties.User> users(@RequestParam(required = false, defaultValue = "") String q,
                                                @RequestParam(required = false) String group) {
        String text = q.toLowerCase(Locale.ROOT);
        return directory.users().stream()
                .filter(u -> group == null || group.isBlank() || u.groups().contains(group))
                .filter(u -> text.isEmpty() || u.name().toLowerCase(Locale.ROOT).contains(text) || u.id().toLowerCase(Locale.ROOT).contains(text)
                        || (u.email() != null && u.email().toLowerCase(Locale.ROOT).contains(text)))
                .toList();
    }
}
