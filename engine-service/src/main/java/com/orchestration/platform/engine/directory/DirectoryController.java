package com.orchestration.platform.engine.directory;

import java.util.List;
import java.util.Locale;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Users and groups for the pickers (queue, assignee, who may start) and the persona switcher. */
@RestController
@RequestMapping("/api/directory")
@EnableConfigurationProperties(DirectoryProperties.class)
public class DirectoryController {

    private final DirectoryProperties directory;

    public DirectoryController(DirectoryProperties directory) {
        this.directory = directory;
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
