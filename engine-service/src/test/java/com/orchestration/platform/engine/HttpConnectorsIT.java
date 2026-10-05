package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.catalog.CatalogController;
import com.orchestration.platform.engine.connectors.HttpConnectorController;
import com.orchestration.platform.engine.connectors.HttpConnectorDefinition;
import java.util.List;
import java.util.Map;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.runtime.ProcessInstance;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** HTTP connectors defined without code: listed with the Java ones, tried, saved, run by a process, fallen back on failure. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:http-connectors-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
@SuppressWarnings("unchecked")
class HttpConnectorsIT {

    @Autowired HttpConnectorController controller;
    @Autowired CatalogController catalog;
    @Autowired RepositoryService repository;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;

    @Test
    void aConfiguredConnectorIsListedTriedAndRunByAProcess() {
        assertThat(catalog.connectors()).anySatisfy(c -> {
            assertThat(c.name()).isEqualTo("crmClientRecord");
            assertThat(c.kind()).isEqualTo("http");
            assertThat(c.reads()).containsExactly("clientId");
            assertThat(c.writes()).containsExactly("crmSector", "crmRating", "crmExposure");
        });
        assertThat(catalog.connectors()).anySatisfy(c -> assertThat(c.kind()).isEqualTo("java"));

        var preview = controller.preview(new HttpConnectorController.PreviewRequest(controller.get("crmClientRecord").getBody(), Map.of("clientId", "CL-100003"))).getBody();
        assertThat(preview).doesNotContainKey("error");
        assertThat((Map<String, Object>) preview.get("writes")).containsEntry("crmSector", "FINANCIALS").containsEntry("crmRating", "AA").containsEntry("crmExposure", 8000000L);
        assertThat(preview.get("reply")).isInstanceOf(List.class);

        String process = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
                  <process id="httpConn" isExecutable="true">
                    <startEvent id="start" />
                    <sequenceFlow id="f1" sourceRef="start" targetRef="fetch" />
                    <serviceTask id="fetch" name="Fetch the client record" flowable:delegateExpression="${httpConnector}">
                      <extensionElements><flowable:field name="connector"><flowable:string>crmClientRecord</flowable:string></flowable:field></extensionElements>
                    </serviceTask>
                    <sequenceFlow id="f2" sourceRef="fetch" targetRef="wait" />
                    <userTask id="wait" name="Wait" flowable:candidateGroups="X" />
                    <sequenceFlow id="f3" sourceRef="wait" targetRef="end" />
                    <endEvent id="end" />
                  </process>
                </definitions>
                """;
        repository.createDeployment().addString("httpConn.bpmn20.xml", process).deploy();
        ProcessInstance pi = runtime.startProcessInstanceByKey("httpConn", Map.of("clientId", "CL-100002"));
        Map<String, Object> vars = runtime.getVariables(pi.getId());
        assertThat(vars).containsEntry("crmSector", "FINANCIALS").containsEntry("crmRating", "A").containsEntry("crmExposure", 45000000L);
    }

    @Test
    void aSavedConnectorPostsABodyAndFailuresFollowTheOnErrorSetting() {
        HttpConnectorDefinition screening = new HttpConnectorDefinition("sanctionsCheck", "Sanctions check (HTTP)", null, "POST",
                "{self}/mock/sanctions/screen", Map.of("X-Api-Key", "{env:NO_SUCH_KEY}"),
                "{\"legalName\": \"{legalName}\", \"countryOfIncorporation\": \"{country}\"}",
                Map.of("hit", "hit", "matches", "matches"), 10, "fail", null);
        assertThat(controller.save("sanctionsCheck", screening, null).getStatusCode().value()).isEqualTo(200);
        assertThat(controller.list()).extracting(HttpConnectorDefinition::name).contains("sanctionsCheck", "crmClientRecord");

        var clean = controller.preview(new HttpConnectorController.PreviewRequest(screening, Map.of("legalName", "Alpenbank AG", "country", "CH"))).getBody();
        assertThat((Map<String, Object>) clean.get("writes")).containsEntry("hit", false);
        var hit = controller.preview(new HttpConnectorController.PreviewRequest(screening, Map.of("legalName", "Sanction Trading Co", "country", "IR"))).getBody();
        assertThat((Map<String, Object>) hit.get("writes")).containsEntry("hit", true);

        HttpConnectorDefinition broken = new HttpConnectorDefinition("broken", "Broken", null, "GET", "http://localhost:9/none", null, null, Map.of("x", "x"), 2, "fail", null);
        var failed = controller.preview(new HttpConnectorController.PreviewRequest(broken, Map.of())).getBody();
        assertThat(failed).containsKey("error");

        controller.save("broken", broken, null);
        String process = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
                  <process id="httpFail" isExecutable="true">
                    <startEvent id="start" />
                    <sequenceFlow id="f1" sourceRef="start" targetRef="call" />
                    <serviceTask id="call" name="Call a dead system" flowable:delegateExpression="${httpConnector}">
                      <extensionElements><flowable:field name="connector"><flowable:string>broken</flowable:string></flowable:field></extensionElements>
                    </serviceTask>
                    <boundaryEvent id="failed" attachedToRef="call"><errorEventDefinition /></boundaryEvent>
                    <sequenceFlow id="f2" sourceRef="failed" targetRef="fallback" />
                    <userTask id="fallback" name="Handle by hand" flowable:candidateGroups="X" />
                    <sequenceFlow id="f3" sourceRef="call" targetRef="end" />
                    <sequenceFlow id="f4" sourceRef="fallback" targetRef="end" />
                    <endEvent id="end" />
                  </process>
                </definitions>
                """;
        repository.createDeployment().addString("httpFail.bpmn20.xml", process).deploy();
        ProcessInstance pi = runtime.startProcessInstanceByKey("httpFail");
        assertThat(tasks.createTaskQuery().processInstanceId(pi.getId()).singleResult().getName()).isEqualTo("Handle by hand");

        assertThat(controller.delete("broken", null).getStatusCode().value()).isEqualTo(204);
        assertThat(controller.get("broken").getStatusCode().value()).isEqualTo(404);
    }
}
