package com.orchestration.platform.engine.cases;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.TaskGuard;
import com.orchestration.platform.engine.port.WorkflowEngine;
import com.orchestration.platform.engine.projects.ProjectContext;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Tasks, engine-neutral: the inbox's queries, a task's data and candidates, picking up, completing.
 * {@code scoped=true} limits a query to the request's project.
 */
@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final WorkflowEngine engine;
    private final List<TaskGuard> guards;

    public TaskController(WorkflowEngine engine, List<TaskGuard> guards) {
        this.engine = engine;
        this.guards = guards;
    }

    @GetMapping
    public List<WorkflowEngine.Task> list(@RequestParam(required = false) String candidateGroup,
                                          @RequestParam(defaultValue = "false") boolean ignoreAssignee,
                                          @RequestParam(required = false) String assignee,
                                          @RequestParam(required = false) String processKey,
                                          @RequestParam(defaultValue = "false") boolean scoped) {
        return engine.tasks(new WorkflowEngine.TaskFilter(candidateGroup, ignoreAssignee, assignee, processKey, project(scoped)));
    }

    @GetMapping("/finished")
    public List<WorkflowEngine.FinishedTask> finished(@RequestParam(required = false) String processKey, @RequestParam(defaultValue = "false") boolean scoped) {
        return engine.finishedTasks(processKey, project(scoped));
    }

    @GetMapping("/{taskId}")
    public WorkflowEngine.Task get(@PathVariable String taskId) {
        return engine.task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
    }

    @GetMapping("/{taskId}/variables")
    public Map<String, Object> variables(@PathVariable String taskId) {
        return engine.taskVariables(taskId);
    }

    @GetMapping("/{taskId}/links")
    public List<WorkflowEngine.TaskLink> links(@PathVariable String taskId) {
        return engine.taskLinks(taskId);
    }

    @PostMapping("/{taskId}/complete")
    public void complete(@PathVariable String taskId, @RequestBody(required = false) Map<String, Object> values,
                         @RequestHeader(value = "X-User", required = false) String user) {
        Map<String, Object> answer = values == null ? Map.of() : values;
        if (guards.isEmpty()) {
            engine.completeTask(taskId, answer);
            return;
        }
        // the platform's own rules about this task (who may decide, what a decision needs) come before the engine
        WorkflowEngine.Task task = engine.task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        for (TaskGuard guard : guards) {
            answer = guard.beforeComplete(task, user, answer);
        }
        engine.completeTask(taskId, answer);
        for (TaskGuard guard : guards) {
            guard.afterComplete(task, user, answer);
        }
    }

    @PostMapping("/{taskId}/claim")
    public Map<String, Object> claim(@PathVariable String taskId, @RequestHeader("X-User") String user) {
        engine.claimTask(taskId, user);
        return Map.of("assignee", user);
    }

    @PostMapping("/{taskId}/unclaim")
    public Map<String, Object> unclaim(@PathVariable String taskId) {
        engine.unclaimTask(taskId);
        return Map.of("assignee", "");
    }

    /** Assignee, due date, priority: only the fields sent are changed; null clears one */
    @PutMapping("/{taskId}")
    public WorkflowEngine.Task update(@PathVariable String taskId, @RequestBody Map<String, Object> changes) {
        return engine.updateTask(taskId, new WorkflowEngine.TaskChange(changes));
    }

    static String project(boolean scoped) {
        return scoped ? ProjectContext.current() : null;
    }
}
