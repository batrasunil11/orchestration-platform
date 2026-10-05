package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.processes.ProcessModelService;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.ObjectMapper;

/** End to end: analyst-form rules file -> translated deploy -> process routes to the right approver. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:credit-approval-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class CreditApprovalRoutingIT {

    private static final Path USE_CASE = Path.of("../usecases/credit-approval-routing");

    @Autowired DecisionService decisions;
    @Autowired ProcessModelService processes;
    @Autowired ModelRegistry registry;
    @Autowired RuntimeService runtimeService;
    @Autowired TaskService taskService;
    @Autowired ObjectMapper objectMapper;

    @Test
    void savedTestCasesPassAgainstTheAnalystFile() throws IOException {
        String dmn = read("dmn/approval-authority.dmn");
        List<DecisionService.TestCase> cases = objectMapper.readValue(read("tests/approval-authority.tests.json"),
                objectMapper.getTypeFactory().constructCollectionType(List.class, DecisionService.TestCase.class));

        List<DecisionService.TestResult> results = decisions.test(dmn, cases);

        assertThat(results).hasSize(6).allSatisfy(r -> assertThat(r.passed()).as(r.name() + " -> " + r.actual()).isTrue());
    }

    @Test
    void requestsLandInTheApproverQueueTheRulesTableChooses() throws IOException {
        DecisionService.Deployed rules = decisions.deploy("approval-authority.dmn", read("dmn/approval-authority.dmn"), "test");
        ModelVersion process = processes.deploy("credit-approval.bpmn20.xml", read("bpmn/credit-approval.bpmn20.xml"), "test");

        assertThat(rules.changes()).hasSize(4);
        assertThat(process.key()).isEqualTo("creditApproval");

        start(75_000_000, "AA");
        start(20_000_000, "A");
        start(2_000_000, "BBB");

        assertThat(queue("CREDIT_COMMITTEE")).hasSize(1);
        assertThat(queue("MANAGING_DIRECTOR")).hasSize(1);
        assertThat(queue("DIRECTOR")).hasSize(1);

        assertThat(registry.list()).extracting(ModelVersion::key).contains("approvalAuthority", "creditApproval");
    }

    private void start(double amount, String rating) {
        runtimeService.startProcessInstanceByKeyAndTenantId("creditApproval",
                Map.of("exposureAmount", amount, "internalRating", rating, "borrower", "Test Corp"), "demo");
    }

    private List<Task> queue(String group) {
        return taskService.createTaskQuery().taskCandidateGroup(group).list();
    }

    private static String read(String relative) throws IOException {
        return Files.readString(USE_CASE.resolve(relative), StandardCharsets.UTF_8);
    }
}
