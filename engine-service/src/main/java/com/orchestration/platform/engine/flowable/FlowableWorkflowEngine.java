package com.orchestration.platform.engine.flowable;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.WorkflowEngine;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.flowable.common.engine.api.FlowableObjectNotFoundException;
import org.flowable.common.engine.impl.identity.Authentication;
import org.flowable.engine.HistoryService;
import org.flowable.engine.ProcessEngine;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.history.HistoricActivityInstance;
import org.flowable.engine.history.HistoricActivityInstanceQuery;
import org.flowable.engine.history.HistoricProcessInstance;
import org.flowable.engine.history.HistoricProcessInstanceQuery;
import org.flowable.engine.runtime.ProcessInstance;
import org.flowable.engine.runtime.ProcessInstanceQuery;
import org.flowable.eventsubscription.api.EventSubscription;
import org.flowable.task.api.TaskQuery;
import org.flowable.task.api.history.HistoricTaskInstanceQuery;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The port on the embedded Flowable engine, through its Java services. A project is a Flowable tenant.
 * Nothing outside this package needs a Flowable type to run cases and tasks.
 */
@Component
@ConditionalOnProperty(name = "platform.engine", havingValue = "flowable", matchIfMissing = true)
public class FlowableWorkflowEngine implements WorkflowEngine {

    private static final int TASK_PAGE = 200;
    private static final int HISTORY_PAGE = 500;
    private static final int ACTIVITY_PAGE = 1000;

    private final RuntimeService runtime;
    private final TaskService tasks;
    private final HistoryService history;
    private final RepositoryService repository;
    private final ObjectMapper mapper;

    public FlowableWorkflowEngine(RuntimeService runtime, TaskService tasks, HistoryService history, RepositoryService repository, ObjectMapper mapper) {
        this.runtime = runtime;
        this.tasks = tasks;
        this.history = history;
        this.repository = repository;
        this.mapper = mapper;
    }

    @Override
    public Info info() {
        return new Info("flowable", ProcessEngine.VERSION, true, true, true, true);
    }

    /* ------------------------------ tasks ------------------------------ */

    @Override
    public List<Task> tasks(TaskFilter filter) {
        TaskQuery query = tasks.createTaskQuery();
        if (present(filter.candidateGroup())) {
            query.taskCandidateGroup(filter.candidateGroup());
            // a picked-up task leaves the candidate-group query unless the assignee is ignored
            if (filter.ignoreAssignee()) {
                query.ignoreAssigneeValue();
            }
        }
        if (present(filter.assignee())) {
            query.taskAssignee(filter.assignee());
        }
        if (present(filter.processKey())) {
            query.processDefinitionKey(filter.processKey());
        }
        if (present(filter.project())) {
            query.taskTenantId(filter.project());
        }
        return query.orderByTaskCreateTime().desc().listPage(0, TASK_PAGE).stream().map(FlowableWorkflowEngine::task).toList();
    }

    @Override
    public Optional<Task> task(String taskId) {
        return Optional.ofNullable(tasks.createTaskQuery().taskId(taskId).singleResult()).map(FlowableWorkflowEngine::task);
    }

    @Override
    public Map<String, Object> taskVariables(String taskId) {
        return found(() -> new LinkedHashMap<>(tasks.getVariables(taskId)), "task", taskId);
    }

    @Override
    public List<TaskLink> taskLinks(String taskId) {
        return found(() -> tasks.getIdentityLinksForTask(taskId).stream()
                .map(link -> new TaskLink(link.getType(), link.getGroupId(), link.getUserId())).toList(), "task", taskId);
    }

    @Override
    public void completeTask(String taskId, Map<String, Object> values) {
        found(() -> {
            tasks.complete(taskId, engineValues(values));
            return null;
        }, "task", taskId);
    }

    @Override
    public void claimTask(String taskId, String user) {
        Task task = task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        if (task.assignee() != null && !task.assignee().equals(user)) {
            throw new EngineException.Conflict("Already picked up by " + task.assignee());
        }
        tasks.claim(taskId, user);
    }

    @Override
    public void unclaimTask(String taskId) {
        task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        tasks.unclaim(taskId);
    }

    @Override
    public Task updateTask(String taskId, TaskChange change) {
        task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        if (change.has("assignee")) {
            tasks.setAssignee(taskId, (String) change.get("assignee"));
        }
        if (change.has("dueDate")) {
            tasks.setDueDate(taskId, date(change.get("dueDate")));
        }
        if (change.has("priority") && change.get("priority") instanceof Number priority) {
            tasks.setPriority(taskId, priority.intValue());
        }
        return task(taskId).orElseThrow();
    }

    @Override
    public List<FinishedTask> finishedTasks(String processKey, String project) {
        HistoricTaskInstanceQuery query = history.createHistoricTaskInstanceQuery().finished();
        if (present(processKey)) {
            query.processDefinitionKey(processKey);
        }
        if (present(project)) {
            query.taskTenantId(project);
        }
        return query.orderByHistoricTaskInstanceEndTime().desc().listPage(0, HISTORY_PAGE).stream()
                .map(t -> new FinishedTask(t.getId(), t.getName(), iso(t.getCreateTime()), iso(t.getEndTime()), iso(t.getDueDate()),
                        t.getDurationInMillis(), t.getProcessDefinitionId(), t.getAssignee(), t.getProcessInstanceId()))
                .toList();
    }

    /* ------------------------------ cases ------------------------------ */

    @Override
    public StartedCase startCase(String processKey, Map<String, Object> variables, String user, String project) {
        Map<String, Object> values = engineValues(variables);
        boolean known = present(user);
        if (known) {
            values.putIfAbsent("initiator", user);
        }
        try {
            // the engine records the authenticated user as the case's starter (flowable:initiator)
            Authentication.setAuthenticatedUserId(known ? user : null);
            ProcessInstance instance = runtime.startProcessInstanceByKeyAndTenantId(processKey, values, project);
            return new StartedCase(instance.getId(), instance.getProcessDefinitionId(), known ? user : "");
        } catch (FlowableObjectNotFoundException e) {
            throw new EngineException.NotFound("No process \"" + processKey + "\" is deployed in project " + project);
        } finally {
            Authentication.setAuthenticatedUserId(null);
        }
    }

    @Override
    public List<RunningCase> runningCases(String processKey, String project) {
        ProcessInstanceQuery query = runtime.createProcessInstanceQuery();
        if (present(processKey)) {
            query.processDefinitionKey(processKey);
        }
        if (present(project)) {
            query.processInstanceTenantId(project);
        }
        return query.orderByStartTime().desc().listPage(0, HISTORY_PAGE).stream()
                .map(p -> new RunningCase(p.getId(), p.getProcessDefinitionId(), p.getProcessDefinitionName(), p.getBusinessKey(),
                        iso(p.getStartTime()), p.isEnded(), p.isSuspended(), p.getTenantId()))
                .toList();
    }

    @Override
    public List<Case> cases(CaseFilter filter) {
        HistoricProcessInstanceQuery query = history.createHistoricProcessInstanceQuery().includeProcessVariables();
        if (present(filter.processKey())) {
            query.processDefinitionKey(filter.processKey());
        }
        if (present(filter.project())) {
            query.processInstanceTenantId(filter.project());
        }
        if (Boolean.TRUE.equals(filter.finished())) {
            query.finished().orderByProcessInstanceEndTime().desc();
        } else {
            if (Boolean.FALSE.equals(filter.finished())) {
                query.unfinished();
            }
            query.orderByProcessInstanceStartTime().desc();
        }
        return query.listPage(0, filter.size() > 0 ? filter.size() : HISTORY_PAGE).stream().map(this::caseOf).toList();
    }

    @Override
    public Optional<Case> caseById(String caseId) {
        return Optional.ofNullable(history.createHistoricProcessInstanceQuery().processInstanceId(caseId).includeProcessVariables().singleResult())
                .map(this::caseOf);
    }

    @Override
    public Map<String, Object> caseVariables(String caseId) {
        return found(() -> new LinkedHashMap<>(runtime.getVariables(caseId)), "running case", caseId);
    }

    @Override
    public List<Activity> activities(String caseId) {
        return history.createHistoricActivityInstanceQuery().processInstanceId(caseId)
                .orderByHistoricActivityInstanceStartTime().asc().listPage(0, HISTORY_PAGE).stream()
                .map(FlowableWorkflowEngine::activity).toList();
    }

    @Override
    public List<Activity> openActivities(String processKey, String project) {
        HistoricActivityInstanceQuery query = history.createHistoricActivityInstanceQuery().unfinished();
        if (present(project)) {
            query.activityTenantId(project);
        }
        // the engine cannot filter activities by process key; a definition id starts with it
        return query.listPage(0, ACTIVITY_PAGE).stream()
                .filter(a -> !present(processKey) || (a.getProcessDefinitionId() != null && a.getProcessDefinitionId().startsWith(processKey + ":")))
                .map(FlowableWorkflowEngine::activity).toList();
    }

    @Override
    public List<Definition> definitions(String project) {
        var query = repository.createProcessDefinitionQuery().latestVersion();
        if (present(project)) {
            query.processDefinitionTenantId(project);
        }
        return query.orderByProcessDefinitionName().asc().listPage(0, HISTORY_PAGE).stream()
                .map(d -> new Definition(d.getId(), d.getKey(), d.getName(), d.getVersion(), d.getTenantId())).toList();
    }

    @Override
    public String definitionXml(String definitionId) {
        return found(() -> {
            try (InputStream xml = repository.getProcessModel(definitionId)) {
                return new String(xml.readAllBytes(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new EngineException("Could not read the process file of " + definitionId, e);
            }
        }, "process version", definitionId);
    }

    @Override
    public void suspendCase(String caseId, boolean suspended) {
        found(() -> {
            if (suspended) {
                runtime.suspendProcessInstanceById(caseId);
            } else {
                runtime.activateProcessInstanceById(caseId);
            }
            return null;
        }, "running case", caseId);
    }

    @Override
    public void cancelCase(String caseId, String reason) {
        found(() -> {
            runtime.deleteProcessInstance(caseId, reason);
            return null;
        }, "running case", caseId);
    }

    @Override
    public void deleteCaseHistory(String caseId) {
        found(() -> {
            history.deleteHistoricProcessInstance(caseId);
            return null;
        }, "finished case", caseId);
    }

    @Override
    public void moveCase(String caseId, List<String> fromActivityIds, String toActivityId) {
        found(() -> {
            var change = runtime.createChangeActivityStateBuilder().processInstanceId(caseId);
            if (fromActivityIds.size() == 1) {
                change.moveActivityIdTo(fromActivityIds.get(0), toActivityId);
            } else {
                change.moveActivityIdsToSingleActivityId(fromActivityIds, toActivityId);
            }
            change.changeState();
            return null;
        }, "running case", caseId);
    }

    @Override
    public List<WaitingMessage> waitingMessages(String caseId) {
        return runtime.createEventSubscriptionQuery().processInstanceId(caseId).eventType("message").list().stream()
                .map(s -> new WaitingMessage(s.getEventName(), s.getActivityId() == null ? "" : s.getActivityId())).toList();
    }

    @Override
    public int sendMessage(String caseId, String name, Map<String, Object> variables) {
        List<EventSubscription> waiting = runtime.createEventSubscriptionQuery().processInstanceId(caseId).eventType("message").eventName(name).list();
        for (EventSubscription subscription : waiting) {
            runtime.messageEventReceived(name, subscription.getExecutionId(), variables == null ? Map.of() : variables);
        }
        return waiting.size();
    }

    /* ------------------------------ mapping ------------------------------ */

    private static Task task(org.flowable.task.api.Task t) {
        return new Task(t.getId(), t.getName(), t.getDescription(), iso(t.getCreateTime()), iso(t.getDueDate()), t.getPriority(),
                t.getFormKey(), t.getAssignee(), t.getProcessInstanceId(), t.getProcessDefinitionId(), t.getTaskDefinitionKey(), t.getTenantId());
    }

    private Case caseOf(HistoricProcessInstance p) {
        List<Variable> variables = new ArrayList<>();
        Map<String, Object> values = p.getProcessVariables();
        if (values != null) {
            values.forEach((name, value) -> variables.add(new Variable(name, typeOf(value), value)));
        }
        return new Case(p.getId(), p.getBusinessKey(), p.getProcessDefinitionId(), p.getProcessDefinitionName(), iso(p.getStartTime()),
                iso(p.getEndTime()), p.getDurationInMillis(), p.getDeleteReason(), p.getSuperProcessInstanceId(), variables, p.getTenantId());
    }

    private static Activity activity(HistoricActivityInstance a) {
        return new Activity(a.getId(), a.getActivityId(), a.getActivityName(), a.getActivityType(), a.getProcessInstanceId(), a.getTaskId(),
                a.getAssignee(), iso(a.getStartTime()), iso(a.getEndTime()), a.getDurationInMillis(), a.getCalledProcessInstanceId());
    }

    /** Records and lists are stored as JSON variables (readable in the monitor and by forms), not as Java-serialised blobs */
    private Map<String, Object> engineValues(Map<String, Object> values) {
        Map<String, Object> result = new LinkedHashMap<>();
        if (values != null) {
            values.forEach((name, value) -> result.put(name, value instanceof Map<?, ?> || value instanceof Collection<?> ? mapper.valueToTree(value) : value));
        }
        return result;
    }

    private static String typeOf(Object value) {
        if (value == null) {
            return "null";
        }
        if (value instanceof String) {
            return "string";
        }
        if (value instanceof Boolean) {
            return "boolean";
        }
        if (value instanceof Integer || value instanceof Short) {
            return "integer";
        }
        if (value instanceof Long) {
            return "long";
        }
        if (value instanceof Number) {
            return "double";
        }
        if (value instanceof Date || value instanceof java.time.temporal.Temporal) {
            return "date";
        }
        if (value instanceof JsonNode || value instanceof Map<?, ?> || value instanceof Collection<?>) {
            return "json";
        }
        return "object";
    }

    private static String iso(Date date) {
        return date == null ? null : date.toInstant().toString();
    }

    /** A due date as the screens send it: an ISO instant, with or without an offset, or a plain day */
    private static Date date(Object value) {
        if (value == null || value.toString().isBlank()) {
            return null;
        }
        String text = value.toString();
        try {
            return Date.from(text.length() == 10 ? java.time.LocalDate.parse(text).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant()
                    : text.endsWith("Z") ? Instant.parse(text) : OffsetDateTime.parse(text).toInstant());
        } catch (java.time.DateTimeException e) {
            throw new IllegalArgumentException("Not a date: " + text);
        }
    }

    private static boolean present(String text) {
        return text != null && !text.isBlank();
    }

    private static <T> T found(java.util.function.Supplier<T> work, String what, String id) {
        try {
            return work.get();
        } catch (FlowableObjectNotFoundException e) {
            throw new EngineException.NotFound("No " + what + " " + id);
        }
    }
}
