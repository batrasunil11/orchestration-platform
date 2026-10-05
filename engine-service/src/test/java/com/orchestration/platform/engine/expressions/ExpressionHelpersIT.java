package com.orchestration.platform.engine.expressions;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.runtime.ProcessInstance;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** The Set case data kinds the panel offers, evaluated by the engine itself. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:expr-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class ExpressionHelpersIT {

    @Autowired RepositoryService repository;
    @Autowired RuntimeService runtime;

    private static final String PROCESS = """
            <?xml version="1.0" encoding="UTF-8"?>
            <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
              <process id="setData" isExecutable="true">
                <startEvent id="start" />
                <sequenceFlow id="f1" sourceRef="start" targetRef="ref" />
                <serviceTask id="ref" name="Generate a reference" flowable:expression="${execution.setVariable('caseReference', 'CR-'.concat(execution.getProcessInstanceId().substring(0, 8).toUpperCase()))}" />
                <sequenceFlow id="f2" sourceRef="ref" targetRef="today" />
                <serviceTask id="today" name="Today" flowable:expression="${execution.setVariable('receivedOn', dates.today())}" />
                <sequenceFlow id="f3" sourceRef="today" targetRef="join" />
                <serviceTask id="join" name="Join text" flowable:expression="${execution.setVariable('subject', text.fill('Credit {{requestedAmount}} for {{counterparty.label}}', execution))}" />
                <sequenceFlow id="f4" sourceRef="join" targetRef="append" />
                <serviceTask id="append" name="Append" flowable:expression="${execution.setVariable('notes', lists.append(execution.getVariable('notes'), subject))}" />
                <sequenceFlow id="f5" sourceRef="append" targetRef="append2" />
                <serviceTask id="append2" name="Append again" flowable:expression="${execution.setVariable('notes', lists.append(execution.getVariable('notes'), caseReference))}" />
                <sequenceFlow id="f6" sourceRef="append2" targetRef="wait" />
                <userTask id="wait" name="Wait" flowable:candidateGroups="X" />
                <sequenceFlow id="f7" sourceRef="wait" targetRef="end" />
                <endEvent id="end" />
              </process>
            </definitions>
            """;

    @Test
    void referenceTodayJoinAndAppendAreEvaluatedByTheEngine() {
        repository.createDeployment().addString("setData.bpmn20.xml", PROCESS).deploy();
        ProcessInstance pi = runtime.startProcessInstanceByKey("setData",
                Map.of("requestedAmount", 3_000_000.0, "counterparty", Map.of("label", "Thames Asset Management Ltd", "value", "CL-100003")));
        Map<String, Object> vars = runtime.getVariables(pi.getId());
        String ref = (String) vars.get("caseReference");
        assertThat(ref).startsWith("CR-").hasSize(11).isEqualTo(ref.toUpperCase());
        assertThat((String) vars.get("receivedOn")).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(vars.get("subject")).isEqualTo("Credit 3000000 for Thames Asset Management Ltd");
        assertThat((List<Object>) vars.get("notes")).containsExactly("Credit 3000000 for Thames Asset Management Ltd", ref);
    }
}
