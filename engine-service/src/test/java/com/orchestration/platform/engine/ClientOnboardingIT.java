package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.processes.ProcessModelService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.flowable.engine.ManagementService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.runtime.ProcessInstance;
import org.flowable.job.api.AcquiredExternalWorkerJob;
import org.flowable.job.api.Job;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * Onboarding + KYC end to end against the real engine, connectors and mock systems.
 * The async executor is off so the test drives timers itself; the test also plays the AI worker.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.DEFINED_PORT)
@TestPropertySource(properties = {
        "server.port=18080",
        "connectors.base-url=http://localhost:18080",
        "spring.datasource.url=jdbc:h2:mem:onboarding-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class ClientOnboardingIT {

    private static final Path USE_CASE = Path.of("../usecases/client-onboarding");

    @Autowired DecisionService decisions;
    @Autowired ProcessModelService processes;
    @Autowired RuntimeService runtimeService;
    @Autowired TaskService taskService;
    @Autowired ManagementService managementService;

    private static boolean deployed;

    @BeforeAll
    static void resetFlag() {
        deployed = false;
    }

    void deployModels() throws IOException {
        if (deployed) {
            return;
        }
        decisions.deploy("country-risk.dmn", read("dmn/country-risk.dmn"), "test");
        decisions.deploy("kyc-risk-rating.dmn", read("dmn/kyc-risk-rating.dmn"), "test");
        processes.deploy("kyc-review.bpmn20.xml", read("bpmn/kyc-review.bpmn20.xml"), "test");
        processes.deploy("client-onboarding.bpmn20.xml", read("bpmn/client-onboarding.bpmn20.xml"), "test");
        deployed = true;
    }

    @Test
    void cleanCorporateIsApprovedAutomaticallyAndSetUp() throws IOException {
        deployModels();
        ProcessInstance onboarding = start("Maple Leaf Logistics Ltd", "CA", "CORPORATE", "Jane Doe", 20_000_000);

        completeAiReview(0.95, "All five documents present and consistent", "");

        Map<String, Object> vars = runtimeService.getVariables(onboarding.getId());
        assertThat(vars).containsEntry("sanctionsHit", false).containsEntry("pepHit", false)
                .containsEntry("countryRiskBand", "LOW").containsEntry("riskRating", "LOW")
                .containsEntry("reviewLevel", "AUTO").containsEntry("kycDecision", "APPROVE");
        assertThat(vars.get("caseReference").toString()).startsWith("ONB-");
        assertThat(vars.get("clientId").toString()).startsWith("CL-");
        assertThat(((Number) vars.get("approvedLimit")).longValue()).isEqualTo(5_000_000L); // 25% of volume for LOW

        Task welcome = taskService.createTaskQuery().processInstanceId(onboarding.getId()).singleResult();
        assertThat(welcome.getName()).isEqualTo("Confirm setup and welcome client");
        assertThat(welcome.getFormKey()).isEqualTo("client-onboarded");
    }

    @Test
    void sanctionsHitNeedsAnalystThenSeniorAndSeniorCanOverrule() throws IOException {
        deployModels();
        ProcessInstance onboarding = start("Embargo Trading LLC", "TR", "CORPORATE", "Ali Veli", 50_000_000);

        completeAiReview(0.9, "Documents complete", "");

        Task analyst = onlyTask("Embargo Trading LLC", "KYC_ANALYST");
        assertThat(analyst.getName()).isEqualTo("KYC analyst review");
        assertThat(analyst.getPriority()).isEqualTo(80);
        assertThat(analyst.getDueDate()).isNotNull();
        Map<String, Object> kycVars = runtimeService.getVariables(analyst.getProcessInstanceId());
        assertThat(kycVars).containsEntry("sanctionsHit", true).containsEntry("riskRating", "HIGH")
                .containsEntry("reviewLevel", "SENIOR").containsEntry("eddRequired", true);

        taskService.complete(analyst.getId(), Map.of("kycDecision", "APPROVE", "reviewComments", "False positive on name match"));

        Task senior = onlyTask("Embargo Trading LLC", "KYC_SENIOR");
        assertThat(senior.getName()).isEqualTo("Senior KYC approval");
        taskService.complete(senior.getId(), Map.of("seniorDecision", "REJECT", "seniorComments", "Not comfortable with the match"));

        Task decline = taskService.createTaskQuery().processInstanceId(onboarding.getId()).singleResult();
        assertThat(decline.getName()).isEqualTo("Inform relationship manager of decline");
        assertThat(runtimeService.getVariable(onboarding.getId(), "kycDecision")).isEqualTo("REJECT");
    }

    @Test
    void whenTheAiAgentDoesNotAnswerTheCaseFallsBackToAHuman() throws IOException {
        deployModels();
        start("Quiet Harbour Shipping Inc", "GB", "CORPORATE", "Sam Smith", 10_000_000);

        // The AI job is waiting; instead of answering, fire its 90-second timer
        Job timer = managementService.createTimerJobQuery().list().stream()
                .filter(j -> "aiTimeout".equals(j.getElementId()))
                .filter(j -> "Quiet Harbour Shipping Inc".equals(runtimeService.getVariable(j.getProcessInstanceId(), "legalName")))
                .findFirst().orElseThrow();
        managementService.moveTimerToExecutableJob(timer.getId());
        managementService.executeJob(timer.getId());

        Task analyst = onlyTask("Quiet Harbour Shipping Inc", "KYC_ANALYST");
        Map<String, Object> kycVars = runtimeService.getVariables(analyst.getProcessInstanceId());
        assertThat(((Number) kycVars.get("docConfidence")).doubleValue()).isZero();
        assertThat(kycVars.get("docReviewSummary").toString()).contains("manual review");
        assertThat(kycVars).containsEntry("reviewLevel", "ANALYST").containsEntry("riskRating", "MEDIUM");
    }

    // ---- helpers -------------------------------------------------------------------------------

    private ProcessInstance start(String legalName, String country, String entityType, String owner, double volume) {
        Map<String, Object> vars = new HashMap<>();
        vars.put("legalName", legalName);
        vars.put("countryOfIncorporation", country);
        vars.put("entityType", entityType);
        vars.put("principalOwner", owner);
        vars.put("expectedAnnualVolume", volume);
        vars.put("documentsProvided", "CERTIFICATE_OF_INCORPORATION,REGISTER_OF_DIRECTORS,OWNERSHIP_CHART");
        return runtimeService.startProcessInstanceByKeyAndTenantId("clientOnboarding", vars, "demo");
    }

    /** Plays the AI agent: acquire the waiting external job and complete it with a result. */
    private void completeAiReview(double confidence, String summary, String missing) {
        List<AcquiredExternalWorkerJob> jobs = managementService.createExternalWorkerJobAcquireBuilder()
                .topic("ai-document-review", Duration.ofMinutes(1))
                .acquireAndLock(1, "test-agent");
        assertThat(jobs).hasSize(1);
        assertThat(jobs.get(0).getVariables()).containsKey("legalName");
        managementService.createExternalWorkerCompletionBuilder(jobs.get(0).getId(), "test-agent")
                .variable("docConfidence", confidence)
                .variable("docReviewSummary", summary)
                .variable("missingDocuments", missing)
                .complete();
        runPendingJobs();
    }

    /** Completing an external job continues the process asynchronously; with the executor off, run it here. */
    private void runPendingJobs() {
        List<Job> jobs;
        while (!(jobs = managementService.createJobQuery().list()).isEmpty()) {
            jobs.forEach(job -> managementService.executeJob(job.getId()));
        }
    }

    private Task onlyTask(String legalName, String candidateGroup) {
        List<Task> tasks = taskService.createTaskQuery()
                .taskCandidateGroup(candidateGroup)
                .processVariableValueEquals("legalName", legalName)
                .list();
        assertThat(tasks).as("tasks for " + candidateGroup + " on " + legalName).hasSize(1);
        return tasks.get(0);
    }

    private static String read(String relative) throws IOException {
        return Files.readString(USE_CASE.resolve(relative), StandardCharsets.UTF_8);
    }
}
