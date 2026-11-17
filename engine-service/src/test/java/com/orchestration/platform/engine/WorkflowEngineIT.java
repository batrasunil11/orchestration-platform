package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.WorkflowEngine;
import java.util.List;
import java.util.Map;
import org.flowable.engine.RepositoryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * The engine port's contract, on the Flowable adapter: what the screens rely on for tasks and cases. The
 * same walk-through is what a second adapter has to pass; only the deployment below is engine-specific.
 */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:port-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class WorkflowEngineIT {

    private static final String PROCESS = """
            <?xml version="1.0" encoding="UTF-8"?>
            <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
              <message id="more" name="moreInformation" />
              <process id="portWalk" name="Port walk" isExecutable="true">
                <startEvent id="start" />
                <sequenceFlow id="f1" sourceRef="start" targetRef="review" />
                <userTask id="review" name="Review" flowable:candidateGroups="CREDIT_ANALYST" flowable:formKey="reviewForm" />
                <sequenceFlow id="f2" sourceRef="review" targetRef="wait" />
                <intermediateCatchEvent id="wait"><messageEventDefinition messageRef="more" /></intermediateCatchEvent>
                <sequenceFlow id="f3" sourceRef="wait" targetRef="approve" />
                <userTask id="approve" name="Approve" flowable:candidateGroups="DIRECTOR" />
                <sequenceFlow id="f4" sourceRef="approve" targetRef="end" />
                <endEvent id="end" />
              </process>
            </definitions>
            """;

    @Autowired WorkflowEngine engine;
    @Autowired RepositoryService repository;

    @Test
    void aCaseWalksThroughThePortFromStartToHistory() {
        repository.createDeployment().tenantId("port").addString("portWalk.bpmn20.xml", PROCESS).deploy();
        assertThat(engine.info().engine()).isEqualTo("flowable");
        assertThat(engine.definitions("port")).extracting(WorkflowEngine.Definition::key).containsExactly("portWalk");
        assertThat(engine.definitionXml(engine.definitions("port").get(0).id())).contains("portWalk");

        var started = engine.startCase("portWalk", Map.of("amount", 250, "client", Map.of("id", "CL-1"), "tags", List.of("a", "b")), "rm", "port");
        assertThat(started.initiator()).isEqualTo("rm");
        String caseId = started.id();

        // records and lists are JSON, readable again as plain values; the starter is on the case
        var listed = engine.cases(new WorkflowEngine.CaseFilter("portWalk", "port", null, 10));
        assertThat(listed).extracting(WorkflowEngine.Case::id).containsExactly(caseId);
        assertThat(listed.get(0).variables()).extracting(WorkflowEngine.Variable::name).contains("amount", "client", "tags", "initiator");
        assertThat(listed.get(0).variables()).filteredOn(v -> v.name().equals("client")).extracting(WorkflowEngine.Variable::type).containsExactly("json");
        assertThat(engine.runningCases("portWalk", "port")).hasSize(1);
        assertThat(engine.cases(new WorkflowEngine.CaseFilter(null, "another-project", null, 10))).isEmpty();

        // the queue sees the task; picking it up takes it out of the plain queue query but not out of ignoreAssignee
        var queue = engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", false, null, null, "port"));
        assertThat(queue).hasSize(1);
        WorkflowEngine.Task review = queue.get(0);
        assertThat(review.formKey()).isEqualTo("reviewForm");
        assertThat(review.taskDefinitionKey()).isEqualTo("review");
        assertThat(review.createTime()).endsWith("Z");
        assertThat(engine.taskLinks(review.id())).anyMatch(l -> "candidate".equals(l.type()) && "CREDIT_ANALYST".equals(l.group()));
        assertThat(engine.taskVariables(review.id())).containsEntry("amount", 250);

        engine.claimTask(review.id(), "omar");
        assertThatThrownBy(() -> engine.claimTask(review.id(), "priya")).isInstanceOf(EngineException.Conflict.class).hasMessageContaining("omar");
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", false, null, null, "port"))).isEmpty();
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter("CREDIT_ANALYST", true, null, null, "port"))).hasSize(1);
        assertThat(engine.tasks(new WorkflowEngine.TaskFilter(null, false, "omar", null, "port"))).hasSize(1);
        engine.unclaimTask(review.id());

        var changed = engine.updateTask(review.id(), new WorkflowEngine.TaskChange(Map.of("priority", 80, "dueDate", "2030-01-15T09:00:00Z")));
        assertThat(changed.priority()).isEqualTo(80);
        assertThat(changed.dueDate()).isEqualTo("2030-01-15T09:00:00Z");

        // suspend and resume, then complete with a record
        engine.suspendCase(caseId, true);
        assertThat(engine.runningCases("portWalk", "port").get(0).suspended()).isTrue();
        engine.suspendCase(caseId, false);
        engine.completeTask(review.id(), Map.of("decision", "REFER", "memo", Map.of("rating", "A")));
        assertThat(engine.caseVariables(caseId)).containsEntry("decision", "REFER");
        assertThat(engine.finishedTasks("portWalk", "port")).extracting(WorkflowEngine.FinishedTask::name).containsExactly("Review");

        // the case now waits for a message
        assertThat(engine.waitingMessages(caseId)).extracting(WorkflowEngine.WaitingMessage::name).containsExactly("moreInformation");
        assertThat(engine.openActivities("portWalk", "port")).extracting(WorkflowEngine.Activity::activityId).containsExactly("wait");
        assertThat(engine.sendMessage(caseId, "somethingElse", null)).isZero();
        assertThat(engine.sendMessage(caseId, "moreInformation", null)).isEqualTo(1);

        // a supervisor moves it back, then cancels it
        engine.moveCase(caseId, List.of("approve"), "review");
        assertThat(engine.openActivities("portWalk", "port")).extracting(WorkflowEngine.Activity::activityId).containsExactly("review");
        assertThat(engine.activities(caseId)).extracting(WorkflowEngine.Activity::activityId).contains("start", "review", "wait", "approve");
        engine.cancelCase(caseId, "duplicate");
        assertThat(engine.runningCases("portWalk", "port")).isEmpty();
        var cancelled = engine.caseById(caseId).orElseThrow();
        assertThat(cancelled.endTime()).isNotNull();
        assertThat(cancelled.deleteReason()).isEqualTo("duplicate");
        assertThat(engine.cases(new WorkflowEngine.CaseFilter("portWalk", "port", true, 10))).hasSize(1);

        engine.deleteCaseHistory(caseId);
        assertThat(engine.caseById(caseId)).isEmpty();
    }

    @Test
    void whatIsNotThereIsNotFound() {
        assertThatThrownBy(() -> engine.startCase("noSuchProcess", Map.of(), "rm", "port")).isInstanceOf(EngineException.NotFound.class);
        assertThatThrownBy(() -> engine.claimTask("no-such-task", "omar")).isInstanceOf(EngineException.NotFound.class);
        assertThatThrownBy(() -> engine.completeTask("no-such-task", Map.of())).isInstanceOf(EngineException.NotFound.class);
        assertThat(engine.task("no-such-task")).isEmpty();
        assertThat(engine.caseById("no-such-case")).isEmpty();
    }
}
