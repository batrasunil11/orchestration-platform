package com.orchestration.platform.engine.policies;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The policy catalogue: policies and their document versions (platform_policy, platform_policy_version). */
@Repository
public class PolicyStore {

    public static final String EXTRACTING = "EXTRACTING";
    public static final String MAKER_REVIEW = "MAKER_REVIEW";
    public static final String CHECKER_REVIEW = "CHECKER_REVIEW";
    public static final String APPROVED = "APPROVED";
    public static final String DEPLOYED = "DEPLOYED";
    public static final String SUPERSEDED = "SUPERSEDED";
    public static final String WITHDRAWN = "WITHDRAWN";

    public record Policy(String project, String key, String title, String reference, String owner, String createdBy, Instant createdAt) {
    }

    /** One document version of a policy, without its rules file (see {@link #rulesXml}) */
    public record Version(String id, String project, String policyKey, int version, String documentVersion, String effectiveDate, String changeNote,
                          String fileId, String fileName, String fileHash, String status, String uploadedBy, Instant uploadedAt, String caseId,
                          String extraction, String rulesHash, String maker, Instant submittedAt, String checker, Instant decidedAt,
                          String reviewComment, String deploymentId, String deployed, Instant deployedAt, String error, boolean hasRules) {
    }

    private static final String COLUMNS = "id, project, policy_key, version, document_version, effective_date, change_note, file_id, file_name, file_hash, "
            + "status, uploaded_by, uploaded_at, case_id, extraction, rules_hash, maker, submitted_at, checker, decided_at, review_comment, deployment_id, "
            + "deployed, deployed_at, error, (rules_xml IS NOT NULL) AS has_rules";

    private final JdbcClient jdbc;

    public PolicyStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Policy> policies(String project) {
        return jdbc.sql("SELECT project, policy_key, title, reference, owner, created_by, created_at FROM platform_policy WHERE project = ? ORDER BY title")
                .param(project).query(PolicyStore::policy).list();
    }

    public Optional<Policy> policy(String project, String key) {
        return jdbc.sql("SELECT project, policy_key, title, reference, owner, created_by, created_at FROM platform_policy WHERE project = ? AND policy_key = ?")
                .params(project, key).query(PolicyStore::policy).optional();
    }

    public void createPolicy(Policy policy) {
        jdbc.sql("INSERT INTO platform_policy (project, policy_key, title, reference, owner, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .params(policy.project(), policy.key(), policy.title(), policy.reference(), policy.owner(), policy.createdBy(), Timestamp.from(policy.createdAt()))
                .update();
    }

    public void describePolicy(String project, String key, String title, String reference) {
        jdbc.sql("UPDATE platform_policy SET title = COALESCE(?, title), reference = COALESCE(?, reference) WHERE project = ? AND policy_key = ?")
                .params(title, reference, project, key).update();
    }

    /** Newest first */
    public List<Version> versions(String project, String policyKey) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM platform_policy_version WHERE project = ? AND policy_key = ? ORDER BY version DESC")
                .params(project, policyKey).query(PolicyStore::version).list();
    }

    public List<Version> allVersions(String project) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM platform_policy_version WHERE project = ? ORDER BY policy_key, version DESC")
                .param(project).query(PolicyStore::version).list();
    }

    public Optional<Version> version(String id) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM platform_policy_version WHERE id = ?").param(id).query(PolicyStore::version).optional();
    }

    public Optional<String> rulesXml(String id) {
        return jdbc.sql("SELECT rules_xml FROM platform_policy_version WHERE id = ? AND rules_xml IS NOT NULL").param(id).query(String.class).optional();
    }

    public int nextVersion(String project, String policyKey) {
        return jdbc.sql("SELECT COALESCE(MAX(version), 0) + 1 FROM platform_policy_version WHERE project = ? AND policy_key = ?")
                .params(project, policyKey).query(Integer.class).single();
    }

    public void addVersion(String id, String project, String policyKey, int version, String changeNote, String fileId, String fileName, String fileHash, String user) {
        jdbc.sql("""
                INSERT INTO platform_policy_version (id, project, policy_key, version, change_note, file_id, file_name, file_hash, status, uploaded_by, uploaded_at, maker)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """)
                .params(id, project, policyKey, version, changeNote, fileId, fileName, fileHash, EXTRACTING, user, Timestamp.from(Instant.now()), user)
                .update();
    }

    public void caseStarted(String id, String caseId) {
        jdbc.sql("UPDATE platform_policy_version SET case_id = ? WHERE id = ?").params(caseId, id).update();
    }

    public void extracted(String id, String documentVersion, String effectiveDate, String extraction, String rulesXml) {
        jdbc.sql("UPDATE platform_policy_version SET document_version = ?, effective_date = ?, extraction = ?, rules_xml = ?, status = ?, error = NULL WHERE id = ?")
                .params(documentVersion, effectiveDate, extraction, rulesXml, MAKER_REVIEW, id).update();
    }

    public void extractionFailed(String id, String error) {
        jdbc.sql("UPDATE platform_policy_version SET status = ?, error = ? WHERE id = ?").params(MAKER_REVIEW, cut(error, 4000), id).update();
    }

    public void extracting(String id) {
        jdbc.sql("UPDATE platform_policy_version SET status = ?, error = NULL WHERE id = ?").params(EXTRACTING, id).update();
    }

    public void saveRules(String id, String rulesXml) {
        jdbc.sql("UPDATE platform_policy_version SET rules_xml = ?, error = NULL WHERE id = ?").params(rulesXml, id).update();
    }

    public void saveExtraction(String id, String extraction) {
        jdbc.sql("UPDATE platform_policy_version SET extraction = ? WHERE id = ?").params(extraction, id).update();
    }

    public void submitted(String id, String maker, String rulesHash) {
        jdbc.sql("UPDATE platform_policy_version SET status = ?, maker = ?, rules_hash = ?, submitted_at = ?, checker = NULL, decided_at = NULL WHERE id = ?")
                .params(CHECKER_REVIEW, maker, rulesHash, Timestamp.from(Instant.now()), id).update();
    }

    public void decided(String id, String status, String checker, String comment) {
        jdbc.sql("UPDATE platform_policy_version SET status = ?, checker = ?, decided_at = ?, review_comment = ? WHERE id = ?")
                .params(status, checker, Timestamp.from(Instant.now()), cut(comment, 4000), id).update();
    }

    public void withdrawn(String id, String user) {
        jdbc.sql("UPDATE platform_policy_version SET status = ?, decided_at = ? WHERE id = ?").params(WITHDRAWN, Timestamp.from(Instant.now()), id).update();
    }

    /** Marks the version deployed and every earlier deployed version of the same policy superseded */
    public void deployed(Version version, String deploymentId, String deployed) {
        jdbc.sql("UPDATE platform_policy_version SET status = ? WHERE project = ? AND policy_key = ? AND status = ? AND id <> ?")
                .params(SUPERSEDED, version.project(), version.policyKey(), DEPLOYED, version.id()).update();
        jdbc.sql("UPDATE platform_policy_version SET status = ?, deployment_id = ?, deployed = ?, deployed_at = ?, error = NULL WHERE id = ?")
                .params(DEPLOYED, deploymentId, deployed, Timestamp.from(Instant.now()), version.id()).update();
    }

    public void failed(String id, String error) {
        jdbc.sql("UPDATE platform_policy_version SET error = ? WHERE id = ?").params(cut(error, 4000), id).update();
    }

    private static String cut(String text, int length) {
        return text == null || text.length() <= length ? text : text.substring(0, length);
    }

    private static Policy policy(ResultSet rs, int row) throws SQLException {
        return new Policy(rs.getString("project"), rs.getString("policy_key"), rs.getString("title"), rs.getString("reference"), rs.getString("owner"),
                rs.getString("created_by"), rs.getTimestamp("created_at").toInstant());
    }

    private static Version version(ResultSet rs, int row) throws SQLException {
        return new Version(rs.getString("id"), rs.getString("project"), rs.getString("policy_key"), rs.getInt("version"), rs.getString("document_version"),
                rs.getString("effective_date"), rs.getString("change_note"), rs.getString("file_id"), rs.getString("file_name"), rs.getString("file_hash"),
                rs.getString("status"), rs.getString("uploaded_by"), instant(rs, "uploaded_at"), rs.getString("case_id"), rs.getString("extraction"),
                rs.getString("rules_hash"), rs.getString("maker"), instant(rs, "submitted_at"), rs.getString("checker"), instant(rs, "decided_at"),
                rs.getString("review_comment"), rs.getString("deployment_id"), rs.getString("deployed"), instant(rs, "deployed_at"), rs.getString("error"),
                rs.getBoolean("has_rules"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
