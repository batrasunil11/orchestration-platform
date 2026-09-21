package com.orchestration.platform.engine.registry;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Versioned store of every model the platform has deployed, with the author's original file. */
@Repository
public class ModelRegistry {

    private static final String SUMMARY_COLUMNS =
            "id, model_key, model_type, name, version, file_name, deployment_id, status, author, created_at";

    private final JdbcClient jdbc;

    public ModelRegistry(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    public ModelVersion record(ModelVersion.ModelType type, String key, String name, String fileName,
                               String sourceXml, String deployedXml, String deploymentId, String author) {
        int version = jdbc.sql("SELECT COALESCE(MAX(version), 0) + 1 FROM platform_model_version WHERE model_type = ? AND model_key = ?")
                .params(type.name(), key)
                .query(Integer.class)
                .single();
        ModelVersion saved = new ModelVersion(UUID.randomUUID().toString(), key, type, name, version, fileName,
                deploymentId, "DEPLOYED", author, Instant.now());
        jdbc.sql("""
                INSERT INTO platform_model_version
                  (id, model_key, model_type, name, version, file_name, source_xml, deployed_xml, deployment_id, status, author, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """)
                .params(saved.id(), key, type.name(), name, version, fileName, sourceXml, deployedXml,
                        deploymentId, saved.status(), author, Timestamp.from(saved.createdAt()))
                .update();
        return saved;
    }

    public List<ModelVersion> list() {
        return jdbc.sql("SELECT " + SUMMARY_COLUMNS + " FROM platform_model_version ORDER BY model_type, model_key, version DESC")
                .query(this::map)
                .list();
    }

    public Optional<ModelVersion> find(String id) {
        return jdbc.sql("SELECT " + SUMMARY_COLUMNS + " FROM platform_model_version WHERE id = ?")
                .param(id)
                .query(this::map)
                .optional();
    }

    public Optional<String> sourceXml(String id) {
        return jdbc.sql("SELECT source_xml FROM platform_model_version WHERE id = ?")
                .param(id)
                .query(String.class)
                .optional();
    }

    /** The author's file for the newest version of a model, if it has ever been deployed. */
    public Optional<String> latestSourceXml(ModelVersion.ModelType type, String key) {
        return jdbc.sql("SELECT source_xml FROM platform_model_version WHERE model_type = ? AND model_key = ? ORDER BY version DESC LIMIT 1")
                .params(type.name(), key)
                .query(String.class)
                .optional();
    }

    private ModelVersion map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new ModelVersion(
                rs.getString("id"),
                rs.getString("model_key"),
                ModelVersion.ModelType.valueOf(rs.getString("model_type")),
                rs.getString("name"),
                rs.getInt("version"),
                rs.getString("file_name"),
                rs.getString("deployment_id"),
                rs.getString("status"),
                rs.getString("author"),
                rs.getTimestamp("created_at").toInstant());
    }
}
