package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.orchestration.platform.engine.camunda.CamundaClient;
import com.orchestration.platform.engine.camunda.CamundaWorkflowEngine;
import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.WorkflowEngine;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The same walk as {@link WorkflowEngineIT}, on Camunda 8: the port's contract holds on the second engine.
 * Needs a local Camunda ({@code .\scripts\dev.ps1 start camunda}); skipped when none answers.
 */
class CamundaWorkflowEngineIT {

    private static final String URL = System.getProperty("camunda.url", "http://localhost:8088");

    private static final String PROCESS = """
            <?xml version="1.0" encoding="UTF-8"?>
            <bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" targetNamespace="t">
              <bpmn:message id="more" name="moreInformation">
                <bpmn:extensionElements><zeebe:subscription correlationKey="=reference" /></bpmn:extensionElements>
              </bpmn:message>
              <bpmn:process id="portWalk" name="Port walk" isExecutable="true">
                <bpmn:startEvent id="start" />
                <bpmn:sequenceFlow id="f1" sourceRef="start" targetRef="review" />
                <bpmn:userTask id="review" name="Review">
                  <bpmn:extensionElements>
                    <zeebe:userTask />
                    <zeebe:assignmentDefinition candidateGroups="CREDIT_ANALYST" />
                    <zeebe:formDefinition externalReference="reviewForm" />
                  </bpmn:extensionElements>
                </bpmn:userTask>
                <bpmn:sequenceFlow id="f2" sourceRef="review" targetRef="wait" />
                <bpmn:intermediateCatchEvent id="wait"><bpmn:messageEventDefinition messageRef="more" /></bpmn:intermediateCatchEvent>
                <bpmn:sequenceFlow id="f3" sourceRef="wait" targetRef="approve" />
                <bpmn:userTask id="approve" name="Approve">
                  <bpmn:extensionElements><zeebe:userTask /><zeebe:assignmentDefinition candidateGroups="DIRECTOR" /></bpmn:extensionElements>
                </bpmn:userTask>
                <bpmn:sequenceFlow id="f4" sourceRef="approve" targetRef="end" />
                <bpmn:endEvent id="end" />
              </bpmn:process>
            </bpmn:definitions>
            """;

    private CamundaClient camunda;
    private WorkflowEngine engine;

    @BeforeEach
    void connect() {
        camunda = new CamundaClient(JsonMapper.builder().build(), URL, "", "", "");
        engine = new CamundaWorkflowEngine(camunda);
        boolean up;
        try {
            up = "camunda".equals(engine.info().engine());
        } catch (EngineException e) {
            up = false;
        }
        assumeTrue(up, "No Camunda at " + URL);
    }

    @Test
    void aCaseWalksThroughThePortFromStartToHistory() {
        camunda.deploy(Map.of("portWalk.bpmn", PROCESS));
        // one project per run, so earlier runs do not show in this one's lists
        String project = "port" + System.currentTimeMillis();
        String reference = "ref-" + project;
        camunda.settle(() -> engine.definitions(project).stream().anyMatch(d -> d.key().equals("portWalk")));
        WorkflowEngine.Definition definition = engine.definitions(project).stream().filter(d -> d.key().equals("portWalk")).findFirst().orElseThrow();
        assertThat(definition.id()).startsWith("portWalk:");
        assertThat(engine.definitionXml(definition.id())).contains("portWalk");

        var started = engine.startCase("portWalk", Map.of("amount", 250, "reference", reference, "client", Map.of("id", "CL-1"), "tags", List.of("a", "b")), "rm", project);
        assertThat(started.initiator()).isEqualTo("rm");
        assertThat(started.processDefinitionId()).startsWith("portWalk:");
        String caseId = started.id();

        camunda.settle(() -> !engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", false, null, null, project)).isEmpty());
        var listed = engine.cases(new WorkflowEngine.CaseFilter("portWalk", project, null, 10));
        assertThat(listed).extracting(WorkflowEngine.Case::id).containsExactly(caseId);
        assertThat(listed.get(0).tenantId()).isEqualTo(project);
        assertThat(listed.get(0).variables()).extracting(WorkflowEngine.Variable::name).contains("amount", "client", "tags", "initiator");
        assertThat(listed.get(0).variables()).filteredOn(v -> v.name().equals("client")).extracting(WorkflowEngine.Variable::type).containsExactly("json");
        assertThat(engine.runningCases("portWalk", project)).hasSize(1);
        assertThat(engine.cases(new WorkflowEngine.CaseFilter(null, "another-project", null, 10))).isEmpty();

        var queue = engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", false, null, null, project));
        assertThat(queue).hasSize(1);
        WorkflowEngine.Task review = queue.get(0);
        assertThat(review.formKey()).isEqualTo("reviewForm");
        assertThat(review.taskDefinitionKey()).isEqualTo("review");
        assertThat(review.processDefinitionId()).isEqualTo(started.processDefinitionId());
        assertThat(review.createTime()).endsWith("Z");
        assertThat(engine.taskLinks(review.id())).anyMatch(l -> "candidate".equals(l.type()) && "CREDIT_ANALYST".equals(l.group()));
        assertThat(engine.taskVariables(review.id())).containsEntry("amount", 250);

        engine.claimTask(review.id(), "omar");
        assertThatThrownBy(() -> engine.claimTask(review.id(), "priya")).isInstanceOf(EngineException.Conflict.class).hasMessageContaining("omar");
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", false, null, null, project))).isEmpty();
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", true, null, null, project))).hasSize(1);
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter(null, false, "omar", null, project))).hasSize(1);
        engine.unclaimTask(review.id());

        var changed = engine.updateTask(review.id(), new WorkflowEngine.TaskChange(Map.of("priority", 80, "dueDate", "2030-01-15T09:00:00Z")));
        assertThat(changed.priority()).isEqualTo(80);
        assertThat(changed.dueDate()).startsWith("2030-01-15T09:00:00");

        engine.suspendCase(caseId, true);
        assertThat(engine.runningCases("portWalk", project).get(0).suspended()).isTrue();
        engine.suspendCase(caseId, false);
        engine.completeTask(review.id(), Map.of("decision", "REFER", "memo", Map.of("rating", "A")));
        camunda.settle(() -> engine.caseVariables(caseId).containsKey("decision"));
        assertThat(engine.caseVariables(caseId)).containsEntry("decision", "REFER");
        assertThat(engine.finishedTasks("portWalk", project)).extracting(WorkflowEngine.FinishedTask::name).containsExactly("Review");

        camunda.settle(() -> !engine.waitingMessages(caseId).isEmpty());
        assertThat(engine.waitingMessages(caseId)).extracting(WorkflowEngine.WaitingMessage::name).containsExactly("moreInformation");
        assertThat(engine.openActivities("portWalk", project)).extracting(WorkflowEngine.Activity::activityId).containsExactly("wait");
        assertThat(engine.sendMessage(caseId, "somethingElse", null)).isZero();
        assertThat(engine.sendMessage(caseId, "moreInformation", null)).isEqualTo(1);

        camunda.settle(() -> engine.openActivities("portWalk", project).stream().anyMatch(a -> a.activityId().equals("approve")));
        engine.moveCase(caseId, List.of("approve"), "review");
        camunda.settle(() -> engine.openActivities("portWalk", project).stream().noneMatch(a -> a.activityId().equals("approve")));
        assertThat(engine.openActivities("portWalk", project)).extracting(WorkflowEngine.Activity::activityId).containsExactly("review");
        var steps = engine.activities(caseId);
        assertThat(steps).extracting(WorkflowEngine.Activity::activityId).contains("start", "review", "wait", "approve");
        assertThat(steps).filteredOn(a -> a.activityId().equals("review")).extracting(WorkflowEngine.Activity::activityType).containsOnly("userTask");
        assertThat(steps).filteredOn(a -> a.activityId().equals("review")).extracting(WorkflowEngine.Activity::taskId).doesNotContainNull();

        engine.cancelCase(caseId, "duplicate");
        assertThat(engine.runningCases("portWalk", project)).isEmpty();
        camunda.settle(() -> engine.caseById(caseId).map(c -> c.endTime() != null && "duplicate".equals(c.deleteReason())).orElse(false));
        var cancelled = engine.caseById(caseId).orElseThrow();
        assertThat(cancelled.endTime()).isNotNull();
        assertThat(cancelled.deleteReason()).isEqualTo("duplicate");
        assertThat(engine.cases(new WorkflowEngine.CaseFilter("portWalk", project, true, 10))).hasSize(1);

        // Camunda removes history in the background; it is gone within its next clean-up round
        engine.deleteCaseHistory(caseId);
        for (int i = 0; i < 10 && engine.caseById(caseId).isPresent(); i++) {
            camunda.settle(() -> engine.caseById(caseId).isEmpty());
        }
        assertThat(engine.caseById(caseId)).isEmpty();
    }

    @Test
    void whatIsNotThereIsNotFound() {
        assertThatThrownBy(() -> engine.startCase("noSuchProcess", Map.of(), "rm", "port")).isInstanceOf(EngineException.NotFound.class);
        assertThatThrownBy(() -> engine.claimTask("no-such-task", "omar")).isInstanceOf(EngineException.NotFound.class);
        assertThatThrownBy(() -> engine.completeTask("no-such-task", Map.of())).isInstanceOf(EngineException.NotFound.class);
        assertThatThrownBy(() -> engine.claimTask("4503599627370999", "omar")).isInstanceOf(EngineException.NotFound.class);
        assertThat(engine.task("no-such-task")).isEmpty();
        assertThat(engine.caseById("no-such-case")).isEmpty();
    }
}
