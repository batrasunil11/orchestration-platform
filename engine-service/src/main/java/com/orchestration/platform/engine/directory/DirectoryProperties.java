package com.orchestration.platform.engine.directory;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The people and groups the platform knows ({@code platform.directory} in application.yml), standing in
 * for a corporate directory (Active Directory, Keycloak) until login arrives. Groups are the queues tasks
 * go to; a user belongs to one or several. In an enterprise the groups here are a small, stable set of
 * roles mapped to directory groups, not one group per process step.
 *
 * <p>A user's {@code role} says what they may change in the platform: {@code viewer} (nothing), {@code rules}
 * (rules tables), {@code author} (processes, forms, rules, data, dashboards) or {@code admin} (plus projects
 * and deleting). Working cases is governed by the groups, not the role.
 *
 * @param groups the queues, with a label and what the role does
 * @param users  who can log in (as a persona for now), with the groups they belong to
 */
@ConfigurationProperties(prefix = "platform.directory")
public record DirectoryProperties(List<Group> groups, List<User> users) {

    public record Group(String id, String label, String description) {
    }

    public record User(String id, String name, String email, String title, List<String> groups, Boolean supervisor, String role) {
        public User {
            groups = groups == null ? List.of() : groups;
            supervisor = supervisor != null && supervisor;
            role = role == null || role.isBlank() ? "viewer" : role.trim().toLowerCase(java.util.Locale.ROOT);
        }
    }

    public DirectoryProperties {
        groups = groups == null ? List.of() : groups;
        users = users == null ? List.of() : users;
    }
}
