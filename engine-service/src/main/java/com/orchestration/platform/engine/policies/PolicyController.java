package com.orchestration.platform.engine.policies;

import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The policy catalogue and its document versions. Decisions on a version (submit, approve, return,
 * withdraw) are not made here: they are the tasks of the version's case, completed through /api/tasks.
 */
@RestController
@RequestMapping("/api/policies")
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class PolicyController {

    private final PolicyService policies;

    public PolicyController(PolicyService policies) {
        this.policies = policies;
    }

    public record NewPolicy(String key, String title, String reference, String owner) {
    }

    public record NewVersion(String fileId, String changeNote) {
    }

    public record Rules(String xml) {
    }

    public record ReadAgain(String guidance) {
    }

    @GetMapping
    public List<PolicyService.Summary> list() {
        return policies.list();
    }

    @PostMapping
    public PolicyStore.Policy create(@RequestBody NewPolicy policy, @RequestHeader(value = "X-User", required = false) String user) {
        return policies.create(policy.key(), policy.title(), policy.reference(), policy.owner(), user);
    }

    @GetMapping("/{policyKey}")
    public PolicyService.Detail detail(@PathVariable String policyKey) {
        return policies.detail(policyKey);
    }

    /** Adds an uploaded PDF (see /api/files) as the policy's next document version and starts its review */
    @PostMapping("/{policyKey}/versions")
    public PolicyStore.Version addVersion(@PathVariable String policyKey, @RequestBody NewVersion version, @RequestHeader(value = "X-User", required = false) String user) {
        return policies.addVersion(policyKey, version.fileId(), version.changeNote(), user);
    }

    @GetMapping("/versions/{versionId}")
    public PolicyService.VersionView version(@PathVariable String versionId) {
        return policies.view(versionId);
    }

    @PutMapping("/versions/{versionId}/rules")
    public PolicyService.VersionView saveRules(@PathVariable String versionId, @RequestBody Rules rules, @RequestHeader(value = "X-User", required = false) String user) {
        policies.saveRules(versionId, rules.xml(), user);
        return policies.view(versionId);
    }

    @PutMapping("/versions/{versionId}/tests")
    public PolicyService.VersionView saveTests(@PathVariable String versionId, @RequestBody List<PolicyRules.Test> tests, @RequestHeader(value = "X-User", required = false) String user) {
        policies.saveTests(versionId, tests, user);
        return policies.view(versionId);
    }

    @PostMapping("/versions/{versionId}/tests/run")
    public List<PolicyTests.Result> runTests(@PathVariable String versionId) {
        return policies.runTests(versionId);
    }

    @PostMapping("/versions/{versionId}/read-again")
    public PolicyService.VersionView readAgain(@PathVariable String versionId, @RequestBody(required = false) ReadAgain request, @RequestHeader(value = "X-User", required = false) String user) {
        policies.extractAgain(versionId, request == null ? null : request.guidance(), user);
        return policies.view(versionId);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> invalid(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    }
}
