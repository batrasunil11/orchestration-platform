package com.orchestration.platform.engine.projects;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Projects ({@code platform_project}): a key, a name and a description; the key is the Flowable tenant id. */
@Repository
public class ProjectStore {

    public record Project(String key, String name, String description, String createdBy, Instant createdAt) {
    }

    private final JdbcClient jdbc;

    public ProjectStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Project> list() {
        return jdbc.sql("SELECT project_key, name, description, created_by, created_at FROM platform_project ORDER BY name")
                .query(this::map)
                .list();
    }

    public Optional<Project> find(String key) {
        return jdbc.sql("SELECT project_key, name, description, created_by, created_at FROM platform_project WHERE project_key = ?")
                .param(key)
                .query(this::map)
                .optional();
    }

    @Transactional
    public Project create(String key, String name, String description, String createdBy) {
        Project project = new Project(key, name, description, createdBy, Instant.now());
        jdbc.sql("INSERT INTO platform_project (project_key, name, description, created_by, created_at) VALUES (?, ?, ?, ?, ?)")
                .params(key, name, description, createdBy, Timestamp.from(project.createdAt()))
                .update();
        return project;
    }

    @Transactional
    public Optional<Project> update(String key, String name, String description) {
        jdbc.sql("UPDATE platform_project SET name = ?, description = ? WHERE project_key = ?").params(name, description, key).update();
        return find(key);
    }

    @Transactional
    public boolean delete(String key) {
        return jdbc.sql("DELETE FROM platform_project WHERE project_key = ?").param(key).update() > 0;
    }

    /** Creates the project when it does not exist yet (the demo project at startup) */
    @Transactional
    public void ensure(String key, String name, String description) {
        if (find(key).isEmpty()) {
            create(key, name, description, null);
        }
    }

    private Project map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new Project(rs.getString("project_key"), rs.getString("name"), rs.getString("description"), rs.getString("created_by"),
                rs.getTimestamp("created_at").toInstant());
    }
}
