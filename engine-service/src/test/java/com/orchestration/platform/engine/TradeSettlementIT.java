package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.processes.ProcessModelService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.flowable.engine.HistoryService;
import org.flowable.engine.ManagementService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.history.HistoricProcessInstance;
import org.flowable.engine.runtime.ProcessInstance;
import org.flowable.job.api.AcquiredExternalWorkerJob;
import org.flowable.job.api.Job;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** Settlement exceptions end to end: straight-through, automatic SSI repair, and a routed break. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.DEFINED_PORT)
@TestPropertySource(properties = {
        "server.port=18081",
        "connectors.base-url=http://localhost:18081",
        "spring.datasource.url=jdbc:h2:mem:settlement-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class TradeSettlementIT {

    private static final Path USE_CASE = Path.of("../usecases/trade-settlement");

    @Autowired DecisionService decisions;
    @Autowired ProcessModelService processes;
    @Autowired RuntimeService runtimeService;
    @Autowired TaskService taskService;
    @Autowired ManagementService managementService;
    @Autowired HistoryService historyService;

    private static boolean deployed;

    @BeforeAll
    static void resetFlag() {
        deployed = false;
    }

    void deployModels() throws IOException {
        if (!deployed) {
            decisions.deploy("settlement-break-routing.dmn", read("dmn/settlement-break-routing.dmn"), "test");
            processes.deploy("settlement-exception.bpmn20.xml", read("bpmn/settlement-exception.bpmn20.xml"), "test");
            deployed = true;
        }
    }

    @Test
    void matchedTradeSettlesStraightThrough() throws IOException {
        deployModels();
        // Trade IDs whose hash lands outside the "unconfirmed" bucket match in the mock
        ProcessInstance trade = start("T-STP-1", "Global Bank plc", 10_000_000, 6);

        HistoricProcessInstance history = historyService.createHistoricProcessInstanceQuery().processInstanceId(trade.getId()).singleResult();
        assertThat(history.getEndTime()).as("ended straight through").isNotNull();
        assertThat(history.getEndActivityId()).isEqualTo("stpEnd");
    }

    @Test
    void missingInstructionsAreRepairedAutomatically() throws IOException {
        deployModels();
        ProcessInstance trade = start("T-SSI-1", "Zenith Capital", 25_000_000, 6);

        HistoricProcessInstance history = historyService.createHistoricProcessInstanceQuery().processInstanceId(trade.getId()).singleResult();
        assertThat(history.getEndActivityId()).isEqualTo("repairedEnd");
        Map<String, Object> vars = historyService.createHistoricVariableInstanceQuery().processInstanceId(trade.getId()).list()
                .stream().collect(java.util.stream.Collectors.toMap(v -> v.getVariableName(), v -> v.getValue() == null ? "" : v.getValue()));
        assertThat(vars).containsEntry("opsQueue", "OPS_SSI").containsEntry("autoRepair", true)
                .containsEntry("ssiRepaired", true).containsEntry("matchStatus", "MATCHED");
    }

    @Test
    void amountMismatchGoesToTheDeskWithAnAiSuggestion() throws IOException {
        deployModels();
        ProcessInstance trade = start("T-AMT-1", "Meridian Securities", 75_000_500, 6);

        // Agent proposes a repair
        List<AcquiredExternalWorkerJob> jobs = managementService.createExternalWorkerJobAcquireBuilder()
                .topic("ai-settlement-repair", Duration.ofMinutes(1)).acquireAndLock(5, "test-agent");
        AcquiredExternalWorkerJob job = jobs.stream().filter(j -> trade.getId().equals(j.getProcessInstanceId())).findFirst().orElseThrow();
        assertThat(job.getVariables()).containsEntry("matchStatus", "AMOUNT_MISMATCH");
        managementService.createExternalWorkerCompletionBuilder(job.getId(), "test-agent")
                .variable("repairSuggestion", "Confirmation differs by 500; likely rounding on counterparty side. Propose accepting our amount.")
                .variable("repairConfidence", 0.8)
                .complete();
        runPendingJobs();

        Task task = taskService.createTaskQuery().processInstanceId(trade.getId()).singleResult();
        assertThat(task.getName()).isEqualTo("Resolve settlement break");
        assertThat(task.getPriority()).isEqualTo(90); // large mismatch
        assertThat(task.getDueDate()).isNotNull();
        assertThat(taskService.createTaskQuery().taskId(task.getId()).taskCandidateGroup("OPS_SETTLEMENTS").count()).isEqualTo(1);
        assertThat(runtimeService.getVariable(trade.getId(), "repairSuggestion").toString()).contains("rounding");

        taskService.complete(task.getId(), Map.of("resolution", "COUNTERPARTY_TO_AMEND"));
        assertThat(historyService.createHistoricProcessInstanceQuery().processInstanceId(trade.getId()).singleResult().getEndActivityId()).isEqualTo("end");
    }

    @Test
    void unknownCounterpartyNearCutoffIsUrgentAndFallsBackWithoutTheAgent() throws IOException {
        deployModels();
        ProcessInstance trade = start("T-UNK-1", "Unknown Newco Ltd", 3_000_000, 1);

        Job timer = managementService.createTimerJobQuery().processInstanceId(trade.getId()).list().stream()
                .filter(j -> "aiTimeout".equals(j.getElementId())).findFirst().orElseThrow();
        managementService.moveTimerToExecutableJob(timer.getId());
        managementService.executeJob(timer.getId());

        Task task = taskService.createTaskQuery().processInstanceId(trade.getId()).singleResult();
        assertThat(task.getPriority()).isEqualTo(95); // the cutoff rule wins over the counterparty rule
        assertThat(taskService.createTaskQuery().taskId(task.getId()).taskCandidateGroup("OPS_SETTLEMENTS").count()).isEqualTo(1);
        assertThat(runtimeService.getVariable(trade.getId(), "repairSuggestion").toString()).contains("No AI suggestion");
    }

    private ProcessInstance start(String tradeId, String counterparty, double notional, double hoursToCutoff) {
        return runtimeService.startProcessInstanceByKeyAndTenantId("settlementException", Map.of(
                "tradeId", tradeId, "counterparty", counterparty, "assetClass", "CORPORATE_BOND",
                "notional", notional, "currency", "USD", "hoursToCutoff", hoursToCutoff), "demo");
    }

    private void runPendingJobs() {
        List<Job> jobs;
        while (!(jobs = managementService.createJobQuery().list()).isEmpty()) {
            jobs.forEach(job -> managementService.executeJob(job.getId()));
        }
    }

    private static String read(String relative) throws IOException {
        return Files.readString(USE_CASE.resolve(relative), StandardCharsets.UTF_8);
    }
}
