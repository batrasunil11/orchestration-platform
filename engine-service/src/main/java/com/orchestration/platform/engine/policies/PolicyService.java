package com.orchestration.platform.engine.policies;

import com.orchestration.platform.engine.files.FileStore;
import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.ModelEngine;
import com.orchestration.platform.engine.port.WorkflowEngine;
import com.orchestration.platform.engine.projects.ProjectContext;
import com.orchestration.platform.engine.security.ForbiddenException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Policies and the rules read from them. A policy has document versions; each version is a PDF that is
 * read into a rules file, reviewed by a maker, approved by a different person and then deployed. The
 * engine runs the case ({@link #PROCESS}); this service holds the documents, the rules files and the
 * rules about them, and is what the workflow's steps call.
 */
@Service
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class PolicyService {

    public static final String PROCESS = "policyToRules";
    private static final Set<String> IN_FLIGHT = Set.of(PolicyStore.EXTRACTING, PolicyStore.MAKER_REVIEW, PolicyStore.CHECKER_REVIEW, PolicyStore.APPROVED);

    private final PolicyStore store;
    private final FileStore files;
    private final PolicyExtractor extractor;
    private final WorkflowEngine workflow;
    private final ModelEngine models;
    private final ObjectMapper mapper;

    public PolicyService(PolicyStore store, FileStore files, PolicyExtractor extractor, WorkflowEngine workflow, ModelEngine models, ObjectMapper mapper) {
        this.store = store;
        this.files = files;
        this.extractor = extractor;
        this.workflow = workflow;
        this.models = models;
        this.mapper = mapper;
    }

    /** What was read from the document besides the tables themselves; kept as JSON with the version */
    public record Extraction(String extractor, String title, String reference, String summary, List<PolicyRules.Input> inputs, List<PolicyRules.Test> tests) {
    }

    public record Summary(PolicyStore.Policy policy, PolicyStore.Version latest, PolicyStore.Version deployed, int versions) {
    }

    public record Detail(PolicyStore.Policy policy, List<PolicyStore.Version> versions) {
    }

    /** One document version as a reviewer sees it: its tables (marked against {@code comparedWith}), the facts, the examples */
    public record VersionView(PolicyStore.Version version, PolicyStore.Policy policy, DmnTables.View rules, Extraction extraction, Integer comparedWith, String xml) {
    }

    /* ------------------------------ catalogue ------------------------------ */

    public List<Summary> list() {
        String project = ProjectContext.current();
        Map<String, List<PolicyStore.Version>> byPolicy = new LinkedHashMap<>();
        store.allVersions(project).forEach(v -> byPolicy.computeIfAbsent(v.policyKey(), k -> new ArrayList<>()).add(v));
        return store.policies(project).stream().map(policy -> {
            List<PolicyStore.Version> versions = byPolicy.getOrDefault(policy.key(), List.of());
            return new Summary(policy, versions.isEmpty() ? null : versions.get(0),
                    versions.stream().filter(v -> v.status().equals(PolicyStore.DEPLOYED)).findFirst().orElse(null), versions.size());
        }).toList();
    }

    public Detail detail(String policyKey) {
        String project = ProjectContext.current();
        PolicyStore.Policy policy = store.policy(project, policyKey).orElseThrow(() -> new EngineException.NotFound("No policy " + policyKey));
        return new Detail(policy, store.versions(project, policyKey));
    }

    public PolicyStore.Policy create(String key, String title, String reference, String owner, String user) {
        if (title == null || title.isBlank()) {
            throw new IllegalArgumentException("A policy needs a title.");
        }
        String project = ProjectContext.current();
        String policyKey = key == null || key.isBlank() ? keyOf(title) : key.trim();
        if (!policyKey.matches("[A-Za-z][A-Za-z0-9_]{1,100}")) {
            throw new IllegalArgumentException("A policy key is letters, digits and underscores, starting with a letter: \"" + policyKey + "\" is not.");
        }
        if (store.policy(project, policyKey).isPresent()) {
            throw new EngineException.Conflict("There is already a policy with the key " + policyKey + ". Add the document to it as a new version.");
        }
        PolicyStore.Policy policy = new PolicyStore.Policy(project, policyKey, title.trim(), blankToNull(reference), blankToNull(owner), user, Instant.now());
        store.createPolicy(policy);
        return policy;
    }

    /**
     * Adds a document as the next version of a policy and starts its maker-checker case. One version of
     * a policy is worked on at a time, so two people cannot review competing rule sets.
     */
    public PolicyStore.Version addVersion(String policyKey, String fileId, String changeNote, String user) {
        String project = ProjectContext.current();
        PolicyStore.Policy policy = store.policy(project, policyKey).orElseThrow(() -> new EngineException.NotFound("No policy " + policyKey));
        if (user == null || user.isBlank()) {
            throw new ForbiddenException("Adding a policy document needs a known user: the uploader is the maker.");
        }
        FileStore.StoredFile file = files.find(fileId).orElseThrow(() -> new IllegalArgumentException("The document was not uploaded: no file " + fileId));
        Path path = files.path(fileId).orElseThrow(() -> new IllegalArgumentException("The document's file is missing on disk."));
        if (!file.name().toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException("A policy document is a PDF; \"" + file.name() + "\" is not.");
        }
        List<PolicyStore.Version> versions = store.versions(project, policyKey);
        versions.stream().filter(v -> IN_FLIGHT.contains(v.status())).findFirst().ifPresent(open -> {
            throw new EngineException.Conflict("Version " + open.version() + " of this policy is still in review. Finish or withdraw it before adding another.");
        });
        String hash = sha256(path);
        versions.stream().filter(v -> v.fileHash().equals(hash) && !v.status().equals(PolicyStore.WITHDRAWN)).findFirst().ifPresent(same -> {
            throw new EngineException.Conflict("This exact document is already version " + same.version() + " of the policy.");
        });
        String id = UUID.randomUUID().toString();
        int number = store.nextVersion(project, policyKey);
        store.addVersion(id, project, policyKey, number, blankToNull(changeNote), fileId, file.name(), hash, user);
        Map<String, Object> variables = new LinkedHashMap<>();
        variables.put("policyKey", policyKey);
        variables.put("policyVersionId", id);
        variables.put("policyTitle", policy.title());
        variables.put("policyReference", policy.reference() == null ? "" : policy.reference());
        variables.put("policyVersion", number);
        variables.put("documentName", file.name());
        variables.put("subject", policy.title() + " v" + number);
        variables.put("maker", user);
        WorkflowEngine.StartedCase started = workflow.startCase(PROCESS, variables, user, project);
        store.caseStarted(id, started.id());
        return store.version(id).orElseThrow();
    }

    /* ------------------------------ reading the document ------------------------------ */

    /**
     * Reads the document into a rules file. A document that cannot be read does not stop the case: the
     * maker sees why and can have it read again or withdraw the version.
     *
     * @return whether rules came out of it
     */
    public boolean extract(String versionId, String guidance) {
        PolicyStore.Version version = require(versionId);
        Path path = files.path(version.fileId()).orElse(null);
        if (path == null) {
            store.extractionFailed(versionId, "The document's file is missing.");
            return false;
        }
        try {
            PolicyRules rules = extractor.extract(path, version.fileName(), guidance);
            List<String> problems = rules.problems();
            if (!problems.isEmpty()) {
                throw new PolicyExtractor.ExtractionFailed(String.join(" ", problems));
            }
            PolicyStore.Policy policy = store.policy(version.project(), version.policyKey()).orElseThrow();
            String xml = rules.toDmn(version.policyKey(), versionTag(policy, version));
            Extraction extraction = new Extraction(extractor.name(), rules.title(), rules.reference(), rules.summary(), rules.inputs(), rules.tests());
            store.extracted(versionId, rules.documentVersion(), rules.effectiveDate(), mapper.writeValueAsString(extraction), xml);
            if (policy.reference() == null && rules.reference() != null) {
                store.describePolicy(version.project(), version.policyKey(), null, rules.reference());
            }
            return true;
        } catch (PolicyExtractor.ExtractionFailed e) {
            store.extractionFailed(versionId, e.getMessage());
            return false;
        }
    }

    /** The maker asks for the document to be read again, optionally saying what to do differently */
    public void extractAgain(String versionId, String guidance, String user) {
        PolicyStore.Version version = require(versionId);
        requireStatus(version, PolicyStore.MAKER_REVIEW, "Only a version in maker review can be read again.");
        store.extracting(versionId);
        extract(versionId, guidance);
    }

    /* ------------------------------ the rules file ------------------------------ */

    public VersionView view(String versionId) {
        PolicyStore.Version version = require(versionId);
        PolicyStore.Policy policy = store.policy(version.project(), version.policyKey()).orElseThrow();
        String xml = store.rulesXml(versionId).orElse(null);
        DmnTables.View rules = null;
        Integer comparedWith = null;
        if (xml != null) {
            // against the latest earlier version that got as far as having rules approved, else the one before
            Optional<PolicyStore.Version> earlier = store.versions(version.project(), version.policyKey()).stream()
                    .filter(v -> v.version() < version.version() && v.hasRules())
                    .filter(v -> Set.of(PolicyStore.DEPLOYED, PolicyStore.SUPERSEDED).contains(v.status()))
                    .findFirst();
            Optional<String> earlierXml = earlier.flatMap(v -> store.rulesXml(v.id()));
            if (earlierXml.isPresent()) {
                rules = DmnTables.compare(xml, earlierXml.get());
                comparedWith = earlier.get().version();
            } else {
                rules = DmnTables.read(xml);
            }
        }
        return new VersionView(version, policy, rules, extraction(version), comparedWith, xml);
    }

    /** The maker's edit of the rules file; only while the version is with the maker */
    public void saveRules(String versionId, String xml, String user) {
        PolicyStore.Version version = require(versionId);
        requireStatus(version, PolicyStore.MAKER_REVIEW, "The rules can only be changed while the version is with the maker. Return it to the maker first.");
        DmnTables.View view = DmnTables.read(xml);
        if (!version.policyKey().equals(view.id())) {
            throw new IllegalArgumentException("The rules file's id must stay " + version.policyKey() + " (it is \"" + view.id() + "\"): it is how the engine knows this is the same policy.");
        }
        if (view.tables().isEmpty()) {
            throw new IllegalArgumentException("The rules file has no table.");
        }
        store.saveRules(versionId, xml);
    }

    public void saveTests(String versionId, List<PolicyRules.Test> tests, String user) {
        PolicyStore.Version version = require(versionId);
        requireStatus(version, PolicyStore.MAKER_REVIEW, "The examples can only be changed while the version is with the maker.");
        Extraction now = extraction(version);
        Extraction changed = now == null ? new Extraction("manual", null, null, null, List.of(), tests)
                : new Extraction(now.extractor(), now.title(), now.reference(), now.summary(), now.inputs(), tests);
        store.saveExtraction(versionId, mapper.writeValueAsString(changed));
    }

    public List<PolicyTests.Result> runTests(String versionId) {
        PolicyStore.Version version = require(versionId);
        String xml = store.rulesXml(versionId).orElseThrow(() -> new IllegalArgumentException("This version has no rules yet."));
        Extraction extraction = extraction(version);
        return PolicyTests.run(models, xml, extraction == null ? List.of() : extraction.tests());
    }

    /* ------------------------------ the workflow's steps ------------------------------ */

    /**
     * What must hold before the maker hands the rules to a checker: there are rules, their examples pass,
     * and no table shares its id with a table of another policy (the engine knows tables by id alone).
     *
     * @return the fingerprint of the rules file as submitted: the checker approves exactly this
     */
    public String checkSubmittable(String versionId) {
        PolicyStore.Version version = require(versionId);
        requireStatus(version, PolicyStore.MAKER_REVIEW, "This version is not with the maker.");
        String xml = store.rulesXml(versionId).orElseThrow(() -> new IllegalArgumentException(
                "There are no rules to submit" + (version.error() == null ? "." : ": " + version.error())));
        List<PolicyTests.Result> results = runTests(versionId);
        if (results.isEmpty()) {
            throw new IllegalArgumentException("The rules have no examples. Add at least one so the checker can see what the tables answer.");
        }
        List<String> failing = results.stream().filter(r -> !r.passed()).map(PolicyTests.Result::name).toList();
        if (!failing.isEmpty()) {
            throw new IllegalArgumentException(failing.size() + " of " + results.size() + " examples do not come out as expected: " + String.join("; ", failing)
                    + ". Correct the rules or the examples before submitting.");
        }
        List<String> mine = DmnTables.decisionIds(xml);
        for (PolicyStore.Version other : store.allVersions(version.project())) {
            if (!other.policyKey().equals(version.policyKey()) && other.status().equals(PolicyStore.DEPLOYED)) {
                List<String> taken = DmnTables.decisionIds(store.rulesXml(other.id()).orElse("<definitions xmlns=\"https://www.omg.org/spec/DMN/20191111/MODEL/\"/>"));
                mine.stream().filter(taken::contains).findFirst().ifPresent(id -> {
                    throw new IllegalArgumentException("The table id " + id + " is already used by the policy " + other.policyKey() + ". Rename it in this policy's rules.");
                });
            }
        }
        return sha256(xml);
    }

    public void submitted(String versionId, String maker, String rulesHash) {
        store.submitted(versionId, maker, rulesHash);
    }

    /** Notes the checker's decision; a no-op when the deploy step already did (it can run first) */
    public void decided(String versionId, boolean approved, String checker, String comment) {
        if (require(versionId).status().equals(PolicyStore.CHECKER_REVIEW)) {
            store.decided(versionId, approved ? PolicyStore.APPROVED : PolicyStore.MAKER_REVIEW, checker, comment);
        }
    }

    public void withdrawn(String versionId, String user) {
        store.withdrawn(versionId, user);
    }

    /**
     * Deploys an approved version: exactly the rules file the checker approved, by two different people.
     * The earlier deployed version of the policy becomes superseded; the engine keeps both as versions
     * of the same tables, so a case that started under the old rules can still be explained.
     */
    public Map<String, Object> deploy(String versionId, String checker, String approvedHash, String comment) {
        PolicyStore.Version found = require(versionId);
        try {
            // the case is the record of the approval: it only reaches this step through the checker's "approve",
            // and it may get here before the catalogue has noted that decision
            if (found.status().equals(PolicyStore.CHECKER_REVIEW)) {
                store.decided(versionId, PolicyStore.APPROVED, checker, comment);
            }
            PolicyStore.Version version = require(versionId);
            requireStatus(version, PolicyStore.APPROVED, "Only an approved version can be deployed; this one is " + version.status() + ".");
            if (version.maker() == null || checker == null || checker.isBlank() || version.maker().equals(checker)) {
                throw new ForbiddenException("A policy's rules are deployed on two different people's say: maker " + version.maker() + ", checker " + checker + ".");
            }
            if (approvedHash == null || !approvedHash.equals(version.rulesHash())) {
                throw new IllegalStateException("The approval is for a different rules file than the one submitted. It must be reviewed again.");
            }
            String xml = store.rulesXml(versionId).orElseThrow(() -> new IllegalStateException("The approved rules file is gone."));
            if (!sha256(xml).equals(version.rulesHash())) {
                throw new IllegalStateException("The rules file changed after it was submitted for approval. It must be reviewed again.");
            }
            ModelEngine.Deployment deployment = models.deploy(Map.of(version.policyKey() + ".dmn", xml));
            List<Map<String, Object>> tables = deployment.items().stream().filter(item -> item.kind().equals("DECISION"))
                    .map(item -> Map.<String, Object>of("id", item.id(), "name", item.name(), "engineVersion", item.version())).toList();
            store.deployed(version, deployment.id(), mapper.writeValueAsString(tables));
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("deploymentId", deployment.id());
            result.put("deployedTables", tables);
            return result;
        } catch (RuntimeException e) {
            store.failed(versionId, "Deployment failed: " + e.getMessage());
            throw e;
        }
    }

    /* ------------------------------ helpers ------------------------------ */

    public PolicyStore.Version require(String versionId) {
        return store.version(versionId).orElseThrow(() -> new EngineException.NotFound("No policy version " + versionId));
    }

    public Extraction extraction(PolicyStore.Version version) {
        if (version.extraction() == null) {
            return null;
        }
        return mapper.readValue(version.extraction(), new TypeReference<Extraction>() {
        });
    }

    private static void requireStatus(PolicyStore.Version version, String status, String otherwise) {
        if (!version.status().equals(status)) {
            throw new EngineException.Conflict(otherwise);
        }
    }

    /** Shown by the engine next to its own version number of each table */
    private static String versionTag(PolicyStore.Policy policy, PolicyStore.Version version) {
        return (policy.reference() == null ? policy.key() : policy.reference()) + " v" + version.version();
    }

    /** "Trade Booking Point Policy" becomes tradeBookingPointPolicy */
    static String keyOf(String title) {
        StringBuilder key = new StringBuilder();
        for (String word : title.trim().split("[^A-Za-z0-9]+")) {
            if (word.isEmpty()) {
                continue;
            }
            key.append(key.isEmpty() ? word.substring(0, 1).toLowerCase() : word.substring(0, 1).toUpperCase()).append(word.substring(1));
        }
        return key.isEmpty() || !Character.isLetter(key.charAt(0)) ? "policy" + key : key.toString();
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text.trim();
    }

    static String sha256(String text) {
        return sha256(text.getBytes(StandardCharsets.UTF_8));
    }

    private static String sha256(Path file) {
        try {
            return sha256(Files.readAllBytes(file));
        } catch (IOException e) {
            throw new IllegalStateException("Could not read the document", e);
        }
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
