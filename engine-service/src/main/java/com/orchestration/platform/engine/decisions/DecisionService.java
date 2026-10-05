package com.orchestration.platform.engine.decisions;

import com.orchestration.platform.engine.projects.ProjectContext;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.flowable.dmn.api.DecisionExecutionAuditContainer;
import org.flowable.dmn.api.DmnDecisionService;
import org.flowable.dmn.api.DmnDeployment;
import org.flowable.dmn.api.DmnRepositoryService;
import org.springframework.stereotype.Service;

/** Validates, tests and deploys rules tables written in the analyst-facing FEEL form. */
@Service
public class DecisionService {

    private final DmnRepositoryService repositoryService;
    private final DmnDecisionService decisionService;
    private final ModelRegistry registry;

    public DecisionService(DmnRepositoryService repositoryService, DmnDecisionService decisionService, ModelRegistry registry) {
        this.repositoryService = repositoryService;
        this.decisionService = decisionService;
        this.registry = registry;
    }

    public record TestCase(String name, Map<String, Object> inputs, Map<String, Object> expected) {
    }

    public record TestResult(String name, boolean passed, Map<String, Object> actual, String error) {
    }

    public record Deployed(ModelVersion model, List<DecisionTableTranslator.CellChange> changes) {
    }

    public DecisionTableTranslator.Outcome validate(String xml) {
        return DecisionTableTranslator.translate(xml);
    }

    public Deployed deploy(String fileName, String xml, String author) {
        DecisionTableTranslator.Outcome outcome = requireValid(xml);
        // Same tenant as the processes of the project, so a rules task finds the table
        DmnDeployment deployment = repositoryService.createDeployment()
                .name(fileName)
                .tenantId(ProjectContext.current())
                .addString(dmnResourceName(fileName), outcome.xml())
                .deploy();
        ModelVersion model = registry.record(ModelVersion.ModelType.DMN, outcome.decisionKey(), outcome.decisionName(),
                fileName, xml, outcome.xml(), deployment.getId(), author);
        return new Deployed(model, outcome.changes());
    }

    /**
     * Runs test cases against an as-yet-undeployed table by deploying it into a throwaway tenant,
     * so analysts can check their edits before anything goes live.
     */
    public List<TestResult> test(String xml, List<TestCase> cases) {
        DecisionTableTranslator.Outcome outcome = requireValid(xml);
        String tenant = "sandbox-" + UUID.randomUUID();
        DmnDeployment deployment = repositoryService.createDeployment()
                .name("sandbox")
                .tenantId(tenant)
                .addString("sandbox.dmn", outcome.xml())
                .deploy();
        try {
            List<TestResult> results = new ArrayList<>();
            for (TestCase testCase : cases) {
                results.add(run(outcome.decisionKey(), tenant, testCase));
            }
            return results;
        } finally {
            repositoryService.deleteDeployment(deployment.getId());
        }
    }

    private TestResult run(String decisionKey, String tenant, TestCase testCase) {
        DecisionExecutionAuditContainer audit = decisionService.createExecuteDecisionBuilder()
                .decisionKey(decisionKey)
                .tenantId(tenant)
                .variables(testCase.inputs())
                .executeWithAuditTrail();
        if (audit.isFailed()) {
            return new TestResult(testCase.name(), false, Map.of(), audit.getExceptionMessage());
        }
        Map<String, Object> actual = audit.getDecisionResult().isEmpty()
                ? new LinkedHashMap<>()
                : new LinkedHashMap<>(audit.getDecisionResult().get(0));
        boolean passed = testCase.expected().entrySet().stream()
                .allMatch(e -> sameValue(e.getValue(), actual.get(e.getKey())));
        return new TestResult(testCase.name(), passed, actual, null);
    }

    private static boolean sameValue(Object expected, Object actual) {
        if (expected instanceof Number a && actual instanceof Number b) {
            return new BigDecimal(a.toString()).compareTo(new BigDecimal(b.toString())) == 0;
        }
        return Objects.equals(expected, actual);
    }

    private static DecisionTableTranslator.Outcome requireValid(String xml) {
        DecisionTableTranslator.Outcome outcome = DecisionTableTranslator.translate(xml);
        if (!outcome.ok()) {
            throw new DecisionValidationException(outcome.errors());
        }
        if (outcome.decisionKey() == null || outcome.decisionKey().isBlank()) {
            throw new IllegalArgumentException("The file contains no decision");
        }
        return outcome;
    }

    private static String dmnResourceName(String fileName) {
        return fileName.endsWith(".dmn") ? fileName : fileName + ".dmn";
    }
}
