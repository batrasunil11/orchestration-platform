package com.orchestration.platform.engine.cases;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.WorkflowEngine;
import com.orchestration.platform.engine.projects.ProjectContext;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Cases (process instances), engine-neutral: starting as a known user, the monitor's lists, a case's
 * history and data, and the supervisor's actions. There is no login yet, so the UI sends the persona in
 * {@code X-User}; the engine records it as the case's initiator and as a task's assignee.
 * {@code scoped=true} limits a query to the request's project.
 */
@RestController
@RequestMapping("/api/cases")
public class CaseController {

    private final WorkflowEngine engine;

    public CaseController(WorkflowEngine engine) {
        this.engine = engine;
    }

    public record StartRequest(String processKey, Map<String, Object> variables) {
    }

    public record MoveRequest(List<String> from, String to) {
    }

    @PostMapping("/start")
    public ResponseEntity<Map<String, Object>> start(@RequestBody StartRequest request, @RequestHeader(value = "X-User", required = false) String user) {
        if (request.processKey() == null || request.processKey().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "processKey is required"));
        }
        // In the project's tenant: the latest version of the process deployed in this project
        WorkflowEngine.StartedCase started = engine.startCase(request.processKey(), request.variables(), user, ProjectContext.current());
        return ResponseEntity.ok(Map.of("id", started.id(), "processDefinitionId", started.processDefinitionId(), "initiator", started.initiator()));
    }

    /** Running and finished cases with their variables, newest first; {@code finished} narrows to one kind */
    @GetMapping
    public List<WorkflowEngine.Case> list(@RequestParam(required = false) String processKey,
                                          @RequestParam(required = false) Boolean finished,
                                          @RequestParam(defaultValue = "500") int size,
                                          @RequestParam(defaultValue = "false") boolean scoped) {
        return engine.cases(new WorkflowEngine.CaseFilter(processKey, TaskController.project(scoped), finished, size));
    }

    @GetMapping("/running")
    public List<WorkflowEngine.RunningCase> running(@RequestParam(required = false) String processKey, @RequestParam(defaultValue = "false") boolean scoped) {
        return engine.runningCases(processKey, TaskController.project(scoped));
    }

    /** Every step in progress right now, across cases (the "current step" column) */
    @GetMapping("/open-activities")
    public List<WorkflowEngine.Activity> openActivities(@RequestParam(required = false) String processKey, @RequestParam(defaultValue = "false") boolean scoped) {
        return engine.openActivities(processKey, TaskController.project(scoped));
    }

    /** The latest version of every deployed process */
    @GetMapping("/definitions")
    public List<WorkflowEngine.Definition> definitions(@RequestParam(defaultValue = "false") boolean scoped) {
        return engine.definitions(TaskController.project(scoped));
    }

    /** The BPMN file of the exact version a case runs on */
    @GetMapping(value = "/definitions/{definitionId}/xml", produces = MediaType.APPLICATION_XML_VALUE)
    public String definitionXml(@PathVariable String definitionId) {
        return engine.definitionXml(definitionId);
    }

    @GetMapping("/{caseId}")
    public WorkflowEngine.Case get(@PathVariable String caseId) {
        return engine.caseById(caseId).orElseThrow(() -> new EngineException.NotFound("No case " + caseId));
    }

    @GetMapping("/{caseId}/variables")
    public Map<String, Object> variables(@PathVariable String caseId) {
        return engine.caseVariables(caseId);
    }

    @GetMapping("/{caseId}/activities")
    public List<WorkflowEngine.Activity> activities(@PathVariable String caseId) {
        return engine.activities(caseId);
    }

    @PostMapping("/{caseId}/suspend")
    public void suspend(@PathVariable String caseId) {
        engine.suspendCase(caseId, true);
    }

    @PostMapping("/{caseId}/resume")
    public void resume(@PathVariable String caseId) {
        engine.suspendCase(caseId, false);
    }

    /** Stops a running case; it stays in history with the reason */
    @PostMapping("/{caseId}/cancel")
    public void cancel(@PathVariable String caseId, @RequestBody(required = false) Map<String, Object> body) {
        engine.cancelCase(caseId, body == null || body.get("reason") == null ? null : body.get("reason").toString());
    }

    /** Removes a finished case from history (tests and demos clean up with it) */
    @DeleteMapping("/{caseId}")
    public void deleteHistory(@PathVariable String caseId) {
        engine.deleteCaseHistory(caseId);
    }

    /** Moves a running case from its current step(s) to another step of the same process */
    @PostMapping("/{caseId}/move")
    public ResponseEntity<Map<String, Object>> move(@PathVariable String caseId, @RequestBody MoveRequest request) {
        if (request.from() == null || request.from().isEmpty() || request.to() == null || request.to().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "from and to are required"));
        }
        engine.moveCase(caseId, request.from(), request.to());
        return ResponseEntity.ok(Map.of());
    }

    /** The messages a case is waiting for right now (its message events), so the Dashboard can offer to send them */
    @GetMapping("/{caseId}/messages")
    public List<Map<String, String>> waitingFor(@PathVariable String caseId) {
        return engine.waitingMessages(caseId).stream().map(m -> Map.of("name", m.name(), "activityId", m.activityId())).toList();
    }

    /** Delivers a message to a case: the matching message event fires (a pause, a resume, "documents received") */
    @PostMapping("/{caseId}/messages/{name}")
    public ResponseEntity<Map<String, Object>> message(@PathVariable String caseId, @PathVariable String name, @RequestBody(required = false) Map<String, Object> variables) {
        int delivered = engine.sendMessage(caseId, name, variables);
        if (delivered == 0) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "The case is not waiting for a message named \"" + name + "\"."));
        }
        return ResponseEntity.ok(Map.of("delivered", delivered));
    }

    /** Picks a task up: it leaves the queue view of everyone else and shows under the person's name */
    @PostMapping("/tasks/{taskId}/claim")
    public ResponseEntity<Map<String, Object>> claim(@PathVariable String taskId, @RequestHeader("X-User") String user) {
        try {
            engine.claimTask(taskId, user);
        } catch (EngineException.NotFound e) {
            return ResponseEntity.notFound().build();
        } catch (EngineException.Conflict e) {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("message", e.getMessage());
            body.put("assignee", engine.task(taskId).map(WorkflowEngine.Task::assignee).orElse(null));
            return ResponseEntity.status(HttpStatus.CONFLICT).body(body);
        }
        return ResponseEntity.ok(Map.of("assignee", user));
    }

    /** Puts a task back in its queue */
    @PostMapping("/tasks/{taskId}/unclaim")
    public ResponseEntity<Map<String, Object>> unclaim(@PathVariable String taskId) {
        try {
            engine.unclaimTask(taskId);
        } catch (EngineException.NotFound e) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(Map.of("assignee", ""));
    }
}
