package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.cases.CaseController;
import com.orchestration.platform.engine.directory.DirectoryController;
import com.orchestration.platform.engine.forms.FormController;
import com.orchestration.platform.engine.models.ModelController;
import com.orchestration.platform.engine.projects.ProjectContext;
import com.orchestration.platform.engine.projects.ProjectController;
import com.orchestration.platform.engine.projects.ProjectMigration;
import com.orchestration.platform.engine.projects.ProjectStore;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import com.orchestration.platform.engine.security.ForbiddenException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.flowable.dmn.api.DmnRepositoryService;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

/**
 * Projects are Flowable tenants: what one project deploys and starts, another does not see; a database
 * from before projects is moved into the demo project; roles decide who may change what.
 */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:projects-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class ProjectsIT {

    private static final String PROCESS = """
            <?xml version="1.0" encoding="UTF-8"?>
            <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
              <process id="%s" name="%s" isExecutable="true">
                <startEvent id="start" flowable:formKey="aForm" />
                <sequenceFlow id="f1" sourceRef="start" targetRef="review" />
                <userTask id="review" name="Review" flowable:candidateGroups="CREDIT_ANALYST" />
                <sequenceFlow id="f2" sourceRef="review" targetRef="end" />
                <endEvent id="end" />
              </process>
            </definitions>
            """;

    @Autowired ProjectController projectController;
    @Autowired ProjectStore projects;
    @Autowired ProjectMigration migration;
    @Autowired ModelController models;
    @Autowired FormController forms;
    @Autowired CaseController cases;
    @Autowired DirectoryController directory;
    @Autowired ModelRegistry registry;
    @Autowired RepositoryService repository;
    @Autowired DmnRepositoryService dmnRepository;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired HistoryService history;
    @Autowired JdbcClient jdbc;

    private static String read(String path) throws Exception {
        return Files.readString(Path.of("..", "usecases", path), StandardCharsets.UTF_8);
    }

    @Test
    void theDemoProjectExistsAndProjectsAreCreatedByAdministratorsWithValidKeys() {
        assertThat(projects.find("demo")).isPresent();
        assertThat(projectController.create(new ProjectController.ProjectRequest("Bad Key", "x", null), null).getStatusCode().value()).isEqualTo(400);
        assertThat(projectController.create(new ProjectController.ProjectRequest("alpha-it", "", null), null).getStatusCode().value()).isEqualTo(400);
        assertThat(projectController.create(new ProjectController.ProjectRequest("alpha-it", "Alpha", "First project"), "md").getStatusCode().value()).isEqualTo(200);
        assertThat(projectController.create(new ProjectController.ProjectRequest("alpha-it", "Alpha again", null), "md").getStatusCode().value()).isEqualTo(409);
        // a viewer and an author may not; an unknown caller (no header) may
        assertThatThrownBy(() -> projectController.create(new ProjectController.ProjectRequest("beta-it", "Beta", null), "credit-analyst")).isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> projectController.create(new ProjectController.ProjectRequest("beta-it", "Beta", null), "rm")).isInstanceOf(ForbiddenException.class);
        assertThat(projectController.list()).extracting("key").contains("demo", "alpha-it");
        assertThat(projectController.delete("demo", "md").getStatusCode().value()).isEqualTo(409);
        assertThat(projectController.delete("alpha-it", "md").getStatusCode().value()).isEqualTo(204);
    }

    @Test
    void whatOneProjectDeploysAndStartsAnotherDoesNotSee() throws Exception {
        projects.ensure("blue-it", "Blue", null);
        projects.ensure("green-it", "Green", null);
        String form = "{\"key\":\"aForm\",\"title\":\"A form\",\"context\":[],\"schema\":{\"type\":\"object\",\"properties\":{}},\"uiSchema\":{}}";
        AtomicReference<String> blueCase = new AtomicReference<>();
        ProjectContext.runAs("blue-it", () -> {
            models.deployProcess(new ModelController.ModelUpload("blue.bpmn20.xml", PROCESS.formatted("sharedKey", "Blue process"), "t"), null);
            models.deployProcess(new ModelController.ModelUpload("blue.bpmn20.xml", PROCESS.formatted("sharedKey", "Blue process v2"), "t"), null);
            forms.publish(form, null, null);
            blueCase.set((String) cases.start(new CaseController.StartRequest("sharedKey", Map.of("colour", "blue")), "rm").getBody().get("id"));
        });
        ProjectContext.runAs("green-it", () -> {
            // the same key in another project is another model, starting at version 1
            ModelVersion v = models.deployProcess(new ModelController.ModelUpload("green.bpmn20.xml", PROCESS.formatted("sharedKey", "Green process"), "t"), null);
            assertThat(v.version()).isEqualTo(1);
            assertThat(v.project()).isEqualTo("green-it");
            assertThat(models.list()).extracting("name").containsExactly("Green process");
            assertThat(forms.list()).isEmpty();
            assertThat(models.startForms()).extracting("processName").containsExactly("Green process");
            cases.start(new CaseController.StartRequest("sharedKey", Map.of("colour", "green")), "rm");
        });
        ProjectContext.runAs("blue-it", () -> {
            assertThat(models.list()).extracting("name").containsExactlyInAnyOrder("Blue process", "Blue process v2", "A form");
            assertThat(forms.list()).extracting(f -> f.get("key")).containsExactly("aForm");
        });
        // the engine carries the project as tenant on definitions, cases and tasks
        assertThat(repository.createProcessDefinitionQuery().processDefinitionKey("sharedKey").processDefinitionTenantId("blue-it").list()).hasSize(2);
        assertThat(repository.createProcessDefinitionQuery().processDefinitionKey("sharedKey").processDefinitionTenantId("green-it").list()).hasSize(1);
        assertThat(runtime.createProcessInstanceQuery().processInstanceTenantId("blue-it").list()).extracting("id").containsExactly(blueCase.get());
        List<Task> blueTasks = tasks.createTaskQuery().taskTenantId("blue-it").list();
        assertThat(blueTasks).hasSize(1);
        assertThat(runtime.getVariable(blueTasks.get(0).getProcessInstanceId(), "colour")).isEqualTo("blue");
        assertThat(tasks.createTaskQuery().taskTenantId("green-it").list()).hasSize(1);
        assertThat(history.createHistoricProcessInstanceQuery().processInstanceTenantId("green-it").list()).hasSize(1);
        // a project with deployed models cannot be deleted
        assertThat(projectController.delete("blue-it", "md").getStatusCode().value()).isEqualTo(409);
    }

    @Test
    void aDatabaseFromBeforeProjectsIsMovedIntoTheDemoProjectWithItsRunningCases() throws Exception {
        // what an older engine left behind: a deployment without a tenant, a running case, a registry row without a project
        repository.createDeployment().addString("old.bpmn20.xml", PROCESS.formatted("oldProcess", "Old process")).deploy();
        String oldCase = runtime.startProcessInstanceByKey("oldProcess", Map.of("legacy", true)).getId();
        dmnRepository.createDeployment().addString("approval-authority.dmn", com.orchestration.platform.engine.decisions.DecisionTableTranslator.translate(read("credit-approval-routing/dmn/approval-authority.dmn")).xml()).deploy();
        ModelVersion row = registry.record(ModelVersion.ModelType.BPMN, "oldProcess", "Old process", "old.bpmn20.xml", "<x/>", "<x/>", null, "t");
        registry.adoptUnassigned("nowhere");
        jdbc.sql("UPDATE platform_model_version SET project = NULL WHERE id = ?").param(row.id()).update();
        assertThat(tasks.createTaskQuery().processInstanceId(oldCase).singleResult().getTenantId()).isIn(null, "");

        migration.run(null);

        assertThat(registry.find(row.id()).orElseThrow().project()).isEqualTo("demo");
        assertThat(repository.createDeploymentQuery().deploymentWithoutTenantId().count()).isZero();
        assertThat(dmnRepository.createDeploymentQuery().deploymentWithoutTenantId().count()).isZero();
        assertThat(repository.createProcessDefinitionQuery().processDefinitionKey("oldProcess").singleResult().getTenantId()).isEqualTo("demo");
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(oldCase).singleResult().getTenantId()).isEqualTo("demo");
        assertThat(tasks.createTaskQuery().processInstanceId(oldCase).singleResult().getTenantId()).isEqualTo("demo");
        assertThat(history.createHistoricProcessInstanceQuery().processInstanceId(oldCase).singleResult().getTenantId()).isEqualTo("demo");
        // running it again moves nothing
        migration.run(null);
        assertThat(repository.createProcessDefinitionQuery().processDefinitionKey("oldProcess").list()).hasSize(1);
        // and the migrated case can still be worked and its process started again in the project
        tasks.complete(tasks.createTaskQuery().processInstanceId(oldCase).singleResult().getId());
        assertThat(cases.start(new CaseController.StartRequest("oldProcess", Map.of()), "rm").getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void rolesDecideWhoMayChangeWhat() {
        String dmn = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="Roles table" namespace="http://x">
                  <decision id="rolesTable" name="Roles table">
                    <decisionTable id="t" hitPolicy="FIRST">
                      <input id="i1" label="score"><inputExpression id="ie1" typeRef="number"><text>score</text></inputExpression></input>
                      <output id="o1" label="band" name="band" typeRef="string" />
                      <rule id="r1"><inputEntry id="ie11"><text>&gt; 50</text></inputEntry><outputEntry id="oe11"><text>"HIGH"</text></outputEntry></rule>
                    </decisionTable>
                  </decision>
                </definitions>
                """;
        ModelController.ModelUpload table = new ModelController.ModelUpload("roles.dmn", dmn, null);
        ModelController.ModelUpload process = new ModelController.ModelUpload("roles.bpmn20.xml", PROCESS.formatted("rolesProcess", "Roles process"), null);
        // viewer: nothing
        assertThatThrownBy(() -> models.deployDecision(table, "credit-analyst")).isInstanceOf(ForbiddenException.class).hasMessageContaining("Omar Haddad").hasMessageContaining("viewer");
        // rules: tables yes, processes no
        assertThat(models.deployDecision(table, "analyst").model().author()).isEqualTo("analyst");
        assertThatThrownBy(() -> models.deployProcess(process, "analyst")).isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> models.saveDraft(process, "analyst")).isInstanceOf(ForbiddenException.class);
        // author: processes and forms yes, deleting no
        assertThat(models.deployProcess(process, "rm").author()).isEqualTo("rm");
        assertThatThrownBy(() -> models.delete(ModelVersion.ModelType.BPMN, "rolesProcess", true, "rm")).isInstanceOf(ForbiddenException.class);
        // admin and no header: everything
        assertThat(models.delete(ModelVersion.ModelType.BPMN, "rolesProcess", true, "md").getStatusCode().value()).isEqualTo(200);
        assertThat(models.delete(ModelVersion.ModelType.DMN, "rolesTable", false, null).getStatusCode().value()).isEqualTo(200);
        // what the UI asks to decide what to show
        Map<String, Object> me = directory.me("analyst");
        assertThat(me).containsEntry("role", "rules").containsEntry("name", "Priya Nair");
        assertThat(me.get("permissions")).isEqualTo(List.of("EDIT_RULES"));
        assertThat(directory.me(null)).containsEntry("role", "admin");
        assertThat(directory.me("stranger")).containsEntry("role", "viewer");
    }
}
