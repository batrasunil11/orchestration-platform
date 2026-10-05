package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.cases.CaseController;
import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.processes.ProcessModelService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.flowable.engine.ManagementService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.job.api.AcquiredExternalWorkerJob;
import org.flowable.job.api.Job;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * The credit assessment generator end to end: HTTP connectors defined in application.yml gather the evidence,
 * a sub-process repeated for each of the six criteria hands a job per section to the AI agent (played here),
 * the analyst asks the relationship manager (the initiator) for more, recommends, rules decide the band and the
 * approver, the assessment is booked and acknowledged.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:assessment-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class CreditAssessmentIT {

    private static final Path USE_CASE = Path.of("../usecases/credit-assessment");

    @Autowired DecisionService decisions;
    @Autowired ProcessModelService processes;
    @Autowired CaseController cases;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired ManagementService management;

    @Test
    void sixSectionsAreDraftedInParallelAndTheCaseRunsThroughReviewApprovalAndBooking() throws IOException {
        decisions.deploy("assessmentBand.dmn", read("dmn/assessmentBand.dmn"), "test");
        decisions.deploy("assessmentRouting.dmn", read("dmn/assessmentRouting.dmn"), "test");
        processes.deploy("credit-assessment.bpmn20.xml", read("bpmn/credit-assessment.bpmn20.xml"), "test");

        Map<String, Object> counterparty = Map.of("value", "CL-100003", "label", "Thames Asset Management Ltd", "country", "GB", "sector", "FINANCIALS", "currentExposure", 8_000_000);
        String id = (String) cases.start(new CaseController.StartRequest("creditAssessment", Map.of(
                "counterparty", counterparty, "clientId", "CL-100003", "legalName", "Thames Asset Management Ltd", "sector", "FINANCIALS",
                "facilityType", "TERM", "requestedExposure", 3_000_000, "tenorMonths", 36,
                "documents", List.of(Map.of("fileId", "x", "name", "Annual accounts 2025.pdf", "size", 10, "contentType", "application/pdf", "url", "/api/files/x")))), "rm").getBody().get("id");

        // the connectors ran: criteria, documents, outlook, ratios are case data (JSON, not blobs)
        Map<String, Object> vars = runtime.getVariables(id);
        assertThat(String.valueOf(vars.get("caseReference"))).startsWith("CA-");
        assertThat(String.valueOf(vars.get("sections"))).contains("businessProfile").contains("facilityStructure");
        assertThat(String.valueOf(vars.get("extractedDocuments"))).contains("Annual accounts 2025.pdf");
        assertThat(String.valueOf(vars.get("outlook"))).contains("STABLE");
        assertThat(String.valueOf(vars.get("ratios"))).contains("netDebtToEbitda");

        // six agent jobs at once, one per section (the step is not exclusive, so they can run in parallel)
        List<AcquiredExternalWorkerJob> jobs = management.createExternalWorkerJobAcquireBuilder().topic("ai-draft-section", Duration.ofMinutes(1)).acquireAndLock(10, "test-agent");
        assertThat(jobs).hasSize(6);
        for (AcquiredExternalWorkerJob job : jobs) {
            String section = String.valueOf(job.getVariables().get("section"));
            String sid = section.replaceAll(".*\"id\"\\s*:\\s*\"(\\w+)\".*", "$1");
            String suffix = sid.substring(0, 1).toUpperCase() + sid.substring(1);
            management.createExternalWorkerCompletionBuilder(job.getId(), "test-agent")
                    .variable("narrative" + suffix, "Draft for " + sid + " [1]")
                    .variable("rating" + suffix, sid.equals("industryOutlook") ? "C" : "A")
                    .variable("ratingDraft" + suffix, sid.equals("industryOutlook") ? "C" : "A")
                    .complete();
        }
        runPendingJobs();
        vars = runtime.getVariables(id);
        assertThat(vars.keySet().stream().filter(k -> k.startsWith("narrative"))).hasSize(6);
        assertThat(vars).containsEntry("ratingCashFlowLeverage", "A");

        Task review = single(id);
        assertThat(review.getName()).isEqualTo("Review the assessment");
        // ask the relationship manager: the task goes to whoever started the case
        tasks.complete(review.getId(), Map.of("reviewDecision", "REQUEST_INFO", "reviewComments", "Covenant certificate?"));
        Task moreInfo = single(id);
        assertThat(moreInfo.getName()).isEqualTo("Provide more information");
        assertThat(moreInfo.getAssignee()).isEqualTo("rm");
        tasks.complete(moreInfo.getId(), Map.of("additionalInformation", "Attached", "moreInfoSent", "RESUBMIT"));
        review = single(id);
        assertThat(review.getName()).isEqualTo("Review the assessment");

        // recommend: five A's and a C -> 94 -> STRONG, small exposure -> a second analyst approves
        tasks.complete(review.getId(), Map.of("reviewDecision", "RECOMMEND", "weightedScore", 94.0, "summary", "<p>ok</p>"));
        vars = runtime.getVariables(id);
        assertThat(vars).containsEntry("overallBand", "STRONG").containsEntry("committeeRequired", false).containsEntry("reviewQueue", "CREDIT_ANALYST");
        Task approve = single(id);
        assertThat(approve.getName()).isEqualTo("Approve the assessment");
        assertThat(approve.getDueDate()).isNotNull();
        assertThat(tasks.createTaskQuery().taskId(approve.getId()).taskCandidateGroup("CREDIT_ANALYST").count()).isEqualTo(1);

        tasks.complete(approve.getId(), Map.of("approvalDecision", "APPROVE"));
        vars = runtime.getVariables(id);
        assertThat(String.valueOf(vars.get("assessmentId"))).startsWith("ASMT-");
        Task ack = single(id);
        assertThat(ack.getName()).isEqualTo("Confirm with the client");
        assertThat(ack.getAssignee()).isEqualTo("rm");
        tasks.complete(ack.getId(), Map.of("bookingAcknowledged", "DONE"));
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(id).count()).isZero();
    }

    @Test
    void cancellingTheGenerationByMessageGoesStraightToTheReview() throws IOException {
        decisions.deploy("assessmentBand.dmn", read("dmn/assessmentBand.dmn"), "test");
        decisions.deploy("assessmentRouting.dmn", read("dmn/assessmentRouting.dmn"), "test");
        processes.deploy("credit-assessment.bpmn20.xml", read("bpmn/credit-assessment.bpmn20.xml"), "test");
        String id = (String) cases.start(new CaseController.StartRequest("creditAssessment", Map.of("clientId", "CL-100009", "legalName", "Delta Shipping Lines SA", "sector", "SHIPPING", "requestedExposure", 4_000_000, "facilityType", "TERM", "tenorMonths", 24)), "rm").getBody().get("id");
        assertThat(cases.waitingFor(id)).extracting(m -> m.get("name")).containsExactly("cancelGeneration");
        assertThat(cases.message(id, "cancelGeneration", null).getStatusCode().value()).isEqualTo(200);
        assertThat(single(id).getName()).isEqualTo("Review the assessment");
        // no agent job is left behind
        assertThat(management.createExternalWorkerJobQuery().processInstanceId(id).count()).isZero();
    }

    private Task single(String processInstanceId) {
        List<Task> list = tasks.createTaskQuery().processInstanceId(processInstanceId).list();
        assertThat(list).hasSize(1);
        return list.get(0);
    }

    private void runPendingJobs() {
        List<Job> jobs;
        while (!(jobs = management.createJobQuery().list()).isEmpty()) {
            jobs.forEach(job -> management.executeJob(job.getId()));
        }
    }

    private static String read(String relative) throws IOException {
        return Files.readString(USE_CASE.resolve(relative), StandardCharsets.UTF_8);
    }
}
