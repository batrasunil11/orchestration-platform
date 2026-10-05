package com.orchestration.platform.engine.registry;

import com.orchestration.platform.engine.projects.ProjectContext;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * Versioned store of every model the platform has deployed, with the author's original file, plus one
 * draft per model (status DRAFT, version 0) that editors save between deployments. Every model belongs
 * to a project: keys are unique within a project, and the queries by key only see the current project
 * ({@link ProjectContext#current()}). Lookups by id are global, since ids are.
 */
@Repository
public class ModelRegistry {

    public static final String DEPLOYED = "DEPLOYED";
    public static final String DRAFT = "DRAFT";

    private static final String SUMMARY_COLUMNS =
            "id, model_key, model_type, name, version, file_name, deployment_id, status, author, created_at, project";

    /** What an editor opens: the draft when there is one, otherwise the latest deployed file. */
    public record WorkingCopy(String status, int version, String xml) {
    }

    private final JdbcClient jdbc;

    public ModelRegistry(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private static String project() {
        return ProjectContext.current();
    }

    @Transactional
    public ModelVersion record(ModelVersion.ModelType type, String key, String name, String fileName,
                               String sourceXml, String deployedXml, String deploymentId, String author) {
        String project = project();
        int version = jdbc.sql("SELECT COALESCE(MAX(version), 0) + 1 FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ?")
                .params(project, type.name(), key, DEPLOYED)
                .query(Integer.class)
                .single();
        ModelVersion saved = new ModelVersion(UUID.randomUUID().toString(), key, type, name, version, fileName,
                deploymentId, DEPLOYED, author, Instant.now(), project);
        insert(saved, sourceXml, deployedXml);
        // Deploying promotes the draft: it is no longer needed
        deleteDraft(type, key);
        return saved;
    }

    /** Saves (or replaces) the draft of a model without deploying it. */
    @Transactional
    public ModelVersion saveDraft(ModelVersion.ModelType type, String key, String name, String fileName, String sourceXml, String author) {
        Optional<ModelVersion> existing = findDraft(type, key);
        if (existing.isPresent()) {
            String id = existing.get().id();
            jdbc.sql("UPDATE platform_model_version SET name = ?, file_name = ?, source_xml = ?, author = ?, created_at = ? WHERE id = ?")
                    .params(name, fileName, sourceXml, author, Timestamp.from(Instant.now()), id)
                    .update();
            return find(id).orElseThrow();
        }
        ModelVersion draft = new ModelVersion(UUID.randomUUID().toString(), key, type, name, 0, fileName, null, DRAFT, author, Instant.now(), project());
        insert(draft, sourceXml, null);
        return draft;
    }

    private void insert(ModelVersion v, String sourceXml, String deployedXml) {
        jdbc.sql("""
                INSERT INTO platform_model_version
                  (id, model_key, model_type, name, version, file_name, source_xml, deployed_xml, deployment_id, status, author, created_at, project)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """)
                .params(v.id(), v.key(), v.type().name(), v.name(), v.version(), v.fileName(), sourceXml, deployedXml,
                        v.deploymentId(), v.status(), v.author(), Timestamp.from(v.createdAt()), v.project())
                .update();
    }

    public Optional<ModelVersion> findDraft(ModelVersion.ModelType type, String key) {
        return jdbc.sql("SELECT " + SUMMARY_COLUMNS + " FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ?")
                .params(project(), type.name(), key, DRAFT)
                .query(this::map)
                .optional();
    }

    /** Removes a draft by id; deployed versions are never deleted. Returns whether anything was removed. */
    @Transactional
    public boolean deleteDraft(String id) {
        return jdbc.sql("DELETE FROM platform_model_version WHERE id = ? AND status = ?").params(id, DRAFT).update() > 0;
    }

    @Transactional
    public void deleteDraft(ModelVersion.ModelType type, String key) {
        jdbc.sql("DELETE FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ?")
                .params(project(), type.name(), key, DRAFT)
                .update();
    }

    /** Engine deployments made for every version of a model, for removing them together with the model. */
    public List<String> deploymentIds(ModelVersion.ModelType type, String key) {
        return jdbc.sql("SELECT DISTINCT deployment_id FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND deployment_id IS NOT NULL")
                .params(project(), type.name(), key)
                .query(String.class)
                .list();
    }

    /** Removes every version and the draft of a model from the registry. Returns how many rows went. */
    @Transactional
    public int deleteAll(ModelVersion.ModelType type, String key) {
        return jdbc.sql("DELETE FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ?")
                .params(project(), type.name(), key)
                .update();
    }

    /** Every version and draft in the current project */
    public List<ModelVersion> list() {
        return jdbc.sql("SELECT " + SUMMARY_COLUMNS + " FROM platform_model_version WHERE project = ? ORDER BY model_type, model_key, version DESC")
                .param(project())
                .query(this::map)
                .list();
    }

    /** How many deployed models (of any type) a project holds; a project with any cannot be deleted */
    public int countDeployed(String project) {
        return jdbc.sql("SELECT COUNT(*) FROM platform_model_version WHERE project = ? AND status = ?")
                .params(project, DEPLOYED)
                .query(Integer.class)
                .single();
    }

    /** The newest deployed version of every model of a type. */
    public List<ModelVersion> latestDeployed(ModelVersion.ModelType type) {
        return jdbc.sql("""
                SELECT %s FROM platform_model_version v
                WHERE project = ? AND model_type = ? AND status = ?
                  AND version = (SELECT MAX(version) FROM platform_model_version
                                 WHERE project = v.project AND model_type = v.model_type AND model_key = v.model_key AND status = v.status)
                ORDER BY name
                """.formatted(SUMMARY_COLUMNS))
                .params(project(), type.name(), DEPLOYED)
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

    /** The author's file for the newest deployed version of a model, if it has ever been deployed. */
    public Optional<String> latestSourceXml(ModelVersion.ModelType type, String key) {
        return jdbc.sql("SELECT source_xml FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ? ORDER BY version DESC LIMIT 1")
                .params(project(), type.name(), key, DEPLOYED)
                .query(String.class)
                .optional();
    }

    public Optional<WorkingCopy> workingCopy(ModelVersion.ModelType type, String key) {
        Optional<String> draft = jdbc.sql("SELECT source_xml FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ?")
                .params(project(), type.name(), key, DRAFT)
                .query(String.class)
                .optional();
        if (draft.isPresent()) {
            return Optional.of(new WorkingCopy(DRAFT, 0, draft.get()));
        }
        return jdbc.sql("SELECT version, source_xml FROM platform_model_version WHERE project = ? AND model_type = ? AND model_key = ? AND status = ? ORDER BY version DESC LIMIT 1")
                .params(project(), type.name(), key, DEPLOYED)
                .query((rs, i) -> new WorkingCopy(DEPLOYED, rs.getInt("version"), rs.getString("source_xml")))
                .optional();
    }

    /** Rows saved before projects existed get the default project (run once at startup). Returns how many. */
    @Transactional
    public int adoptUnassigned(String project) {
        return jdbc.sql("UPDATE platform_model_version SET project = ? WHERE project IS NULL OR project = ''").param(project).update();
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
                rs.getTimestamp("created_at").toInstant(),
                rs.getString("project"));
    }
}
