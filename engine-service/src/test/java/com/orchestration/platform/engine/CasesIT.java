package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.cases.CaseController;
import com.orchestration.platform.engine.directory.DirectoryController;
import java.util.Map;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** Who started a case and who picked a task up: the directory, the initiator, claim and unclaim. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:cases-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class CasesIT {

    @Autowired CaseController cases;
    @Autowired DirectoryController directory;
    @Autowired RepositoryService repository;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired HistoryService history;

    @Test
    void theDirectoryListsGroupsAndUsersAndFiltersThem() {
        assertThat(directory.groups()).extracting("id").contains("CREDIT_ANALYST", "DIRECTOR", "RELATIONSHIP_MANAGER");
        assertThat(directory.users("", "DIRECTOR")).extracting("id").containsExactlyInAnyOrder("director", "md");
        assertThat(directory.users("omar", null)).extracting("id").containsExactly("credit-analyst");
    }

    @Test
    void aCaseStartedAsAUserKnowsItsInitiatorAndATaskCanBePickedUpAndPutBack() {
        String process = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
                  <process id="whoStarted" isExecutable="true">
                    <startEvent id="start" flowable:initiator="startedBy" />
                    <sequenceFlow id="f1" sourceRef="start" targetRef="review" />
                    <userTask id="review" name="Review" flowable:candidateGroups="CREDIT_ANALYST" />
                    <sequenceFlow id="f2" sourceRef="review" targetRef="ack" />
                    <userTask id="ack" name="Acknowledge" flowable:assignee="${initiator}" />
                    <sequenceFlow id="f3" sourceRef="ack" targetRef="end" />
                    <endEvent id="end" />
                  </process>
                </definitions>
                """;
        repository.createDeployment().tenantId("demo").addString("whoStarted.bpmn20.xml", process).deploy();

        var started = cases.start(new CaseController.StartRequest("whoStarted", Map.of("subject", "x", "counterparty", Map.of("value", "CL-1", "label", "Alpenbank AG"), "amounts", java.util.List.of(1, 2))), "rm").getBody();
        String id = (String) started.get("id");
        Map<String, Object> vars = runtime.getVariables(id);
        assertThat(vars).containsEntry("initiator", "rm").containsEntry("startedBy", "rm");
        // records and lists are stored as JSON variables, readable by the monitor and the forms
        assertThat(runtime.createVariableInstanceQuery().processInstanceId(id).variableName("counterparty").singleResult().getTypeName()).isEqualTo("json");
        assertThat(String.valueOf(vars.get("counterparty"))).contains("Alpenbank AG");
        assertThat(history.createHistoricProcessInstanceQuery().processInstanceId(id).singleResult().getStartUserId()).isEqualTo("rm");

        Task review = tasks.createTaskQuery().processInstanceId(id).singleResult();
        assertThat(review.getAssignee()).isNull();
        assertThat(cases.claim(review.getId(), "credit-analyst").getStatusCode().value()).isEqualTo(200);
        assertThat(tasks.createTaskQuery().taskId(review.getId()).singleResult().getAssignee()).isEqualTo("credit-analyst");
        assertThat(cases.claim(review.getId(), "director").getStatusCode().value()).isEqualTo(409);
        assertThat(cases.unclaim(review.getId()).getStatusCode().value()).isEqualTo(200);
        assertThat(tasks.createTaskQuery().taskId(review.getId()).singleResult().getAssignee()).isNull();

        tasks.complete(review.getId());
        Task ack = tasks.createTaskQuery().processInstanceId(id).singleResult();
        assertThat(ack.getName()).isEqualTo("Acknowledge");
        assertThat(ack.getAssignee()).isEqualTo("rm");
    }

    @Test
    void aCaseWaitingForAMessageListsItAndMovesOnWhenItArrives() {
        String process = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
                  <message id="Message_documentsReceived" name="documentsReceived" />
                  <message id="Message_pause" name="pause" />
                  <process id="waitsForMessage" isExecutable="true">
                    <startEvent id="start" />
                    <sequenceFlow id="f1" sourceRef="start" targetRef="work" />
                    <userTask id="work" name="Work" flowable:candidateGroups="CREDIT_ANALYST" />
                    <boundaryEvent id="paused" attachedToRef="work" cancelActivity="true"><messageEventDefinition messageRef="Message_pause" /></boundaryEvent>
                    <sequenceFlow id="f2" sourceRef="paused" targetRef="parked" />
                    <userTask id="parked" name="Parked" flowable:candidateGroups="CREDIT_ANALYST" />
                    <sequenceFlow id="f3" sourceRef="work" targetRef="wait" />
                    <intermediateCatchEvent id="wait" name="Wait for documents"><messageEventDefinition messageRef="Message_documentsReceived" /></intermediateCatchEvent>
                    <sequenceFlow id="f4" sourceRef="wait" targetRef="end" />
                    <sequenceFlow id="f5" sourceRef="parked" targetRef="end" />
                    <endEvent id="end" />
                  </process>
                </definitions>
                """;
        repository.createDeployment().tenantId("demo").addString("waitsForMessage.bpmn20.xml", process).deploy();
        String id = (String) cases.start(new CaseController.StartRequest("waitsForMessage", Map.of()), "rm").getBody().get("id");

        assertThat(cases.waitingFor(id)).extracting(m -> m.get("name")).containsExactly("pause");
        assertThat(cases.message(id, "documentsReceived", null).getStatusCode().value()).isEqualTo(409);
        assertThat(cases.message(id, "pause", null).getStatusCode().value()).isEqualTo(200);
        assertThat(tasks.createTaskQuery().processInstanceId(id).singleResult().getName()).isEqualTo("Parked");
    }
}
