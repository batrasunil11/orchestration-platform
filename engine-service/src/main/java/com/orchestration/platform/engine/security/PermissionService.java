package com.orchestration.platform.engine.security;

import com.orchestration.platform.engine.directory.DirectoryProperties;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.util.Optional;
import org.springframework.stereotype.Service;

/**
 * Who may do what, from the directory's roles. The caller is the {@code X-User} header (there is no
 * login yet). A missing header means a script or an agent and is treated as an administrator; a user the
 * directory does not know is a viewer. Replace the header with the login's identity later; nothing else
 * changes.
 */
@Service
public class PermissionService {

    private final DirectoryProperties directory;

    public PermissionService(DirectoryProperties directory) {
        this.directory = directory;
    }

    public Optional<DirectoryProperties.User> user(String id) {
        if (id == null || id.isBlank()) {
            return Optional.empty();
        }
        return directory.users().stream().filter(u -> u.id().equals(id)).findFirst();
    }

    public Permission.Role roleOf(String user) {
        if (user == null || user.isBlank()) {
            return Permission.Role.ADMIN;
        }
        return user(user).map(u -> Permission.Role.of(u.role())).orElse(Permission.Role.VIEWER);
    }

    public boolean allows(String user, Permission permission) {
        return roleOf(user).permissions().contains(permission);
    }

    /** Throws {@link ForbiddenException} (a 403 with a plain message) when the user lacks the permission */
    public void require(String user, Permission permission) {
        if (!allows(user, permission)) {
            String who = user(user).map(DirectoryProperties.User::name).orElse(user == null ? "Nobody" : user);
            throw new ForbiddenException(who + " may not do this: the role " + roleOf(user).key() + " lacks " + describe(permission) + ".");
        }
    }

    /** The permission that editing a model of this type needs */
    public static Permission toEdit(ModelVersion.ModelType type) {
        return switch (type) {
            case DMN -> Permission.EDIT_RULES;
            case FORM -> Permission.EDIT_FORMS;
            case DASHBOARD -> Permission.EDIT_DASHBOARDS;
            default -> Permission.EDIT_PROCESSES;
        };
    }

    private static String describe(Permission permission) {
        return switch (permission) {
            case EDIT_RULES -> "editing rules tables";
            case EDIT_PROCESSES -> "editing processes";
            case EDIT_FORMS -> "editing forms";
            case EDIT_DATA -> "editing data sources and connectors";
            case EDIT_DASHBOARDS -> "editing dashboard settings";
            case DELETE_MODELS -> "deleting models";
            case MANAGE_PROJECTS -> "managing projects";
        };
    }
}
