package com.orchestration.platform.engine.cases;

import com.orchestration.platform.engine.projects.ProjectContext;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.flowable.common.engine.impl.identity.Authentication;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.runtime.ProcessInstance;
import org.flowable.task.api.Task;
import tools.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.flowable.eventsubscription.api.EventSubscription;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Starting cases and picking up tasks as a known user. The engine's own REST API has no notion of who is
 * calling (there is no login yet), so the UI sends the persona in {@code X-User}; the engine then records
 * it as the case's initiator (the start event's {@code flowable:initiator} variable, plus a plain
 * {@code initiator} variable) and as the task's assignee when someone picks a task up.
 */
@RestController
@RequestMapping("/api/cases")
public class CaseController {

    private final RuntimeService runtime;
    private final TaskService tasks;
    private final ObjectMapper mapper;

    public CaseController(RuntimeService runtime, TaskService tasks, ObjectMapper mapper) {
        this.runtime = runtime;
        this.tasks = tasks;
        this.mapper = mapper;
    }

    public record StartRequest(String processKey, Map<String, Object> variables) {
    }

    @PostMapping("/start")
    public ResponseEntity<Map<String, Object>> start(@RequestBody StartRequest request, @RequestHeader(value = "X-User", required = false) String user) {
        if (request.processKey() == null || request.processKey().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "processKey is required"));
        }
        Map<String, Object> variables = new LinkedHashMap<>();
        // Records and lists travel as JSON variables (readable in the monitor and by forms), not as Java-serialised blobs
        (request.variables() == null ? Map.<String, Object>of() : request.variables()).forEach((name, value) ->
                variables.put(name, value instanceof Map<?, ?> || value instanceof java.util.List<?> ? mapper.valueToTree(value) : value));
        boolean known = user != null && !user.isBlank();
        if (known) {
            variables.putIfAbsent("initiator", user);
        }
        try {
            Authentication.setAuthenticatedUserId(known ? user : null);
            // In the project's tenant: the latest version of the process deployed in this project
            ProcessInstance instance = runtime.startProcessInstanceByKeyAndTenantId(request.processKey(), variables, ProjectContext.current());
            return ResponseEntity.ok(Map.of("id", instance.getId(), "processDefinitionId", instance.getProcessDefinitionId(), "initiator", known ? user : ""));
        } finally {
            Authentication.setAuthenticatedUserId(null);
        }
    }

    /** The messages a case is waiting for right now (its message events), so the Dashboard can offer to send them */
    @GetMapping("/{caseId}/messages")
    public List<Map<String, String>> waitingFor(@PathVariable String caseId) {
        return runtime.createEventSubscriptionQuery().processInstanceId(caseId).eventType("message").list().stream()
                .map(s -> Map.of("name", s.getEventName(), "activityId", s.getActivityId() == null ? "" : s.getActivityId()))
                .toList();
    }

    /** Delivers a message to a case: the matching message event fires (a pause, a resume, "documents received") */
    @PostMapping("/{caseId}/messages/{name}")
    public ResponseEntity<Map<String, Object>> message(@PathVariable String caseId, @PathVariable String name, @RequestBody(required = false) Map<String, Object> variables) {
        List<EventSubscription> waiting = runtime.createEventSubscriptionQuery().processInstanceId(caseId).eventType("message").eventName(name).list();
        if (waiting.isEmpty()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "The case is not waiting for a message named \"" + name + "\"."));
        }
        for (EventSubscription subscription : waiting) {
            runtime.messageEventReceived(name, subscription.getExecutionId(), variables == null ? Map.of() : variables);
        }
        return ResponseEntity.ok(Map.of("delivered", waiting.size()));
    }

    /** Picks a task up: it leaves the queue view of everyone else and shows under the person's name */
    @PostMapping("/tasks/{taskId}/claim")
    public ResponseEntity<Map<String, Object>> claim(@PathVariable String taskId, @RequestHeader("X-User") String user) {
        Task task = tasks.createTaskQuery().taskId(taskId).singleResult();
        if (task == null) {
            return ResponseEntity.notFound().build();
        }
        if (task.getAssignee() != null && !task.getAssignee().equals(user)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "Already picked up by " + task.getAssignee(), "assignee", task.getAssignee()));
        }
        tasks.claim(taskId, user);
        return ResponseEntity.ok(Map.of("assignee", user));
    }

    /** Puts a task back in its queue */
    @PostMapping("/tasks/{taskId}/unclaim")
    public ResponseEntity<Map<String, Object>> unclaim(@PathVariable String taskId) {
        Task task = tasks.createTaskQuery().taskId(taskId).singleResult();
        if (task == null) {
            return ResponseEntity.notFound().build();
        }
        tasks.unclaim(taskId);
        return ResponseEntity.ok(Map.of("assignee", ""));
    }
}
