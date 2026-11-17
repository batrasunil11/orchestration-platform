package com.orchestration.platform.engine.camunda;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.WorkflowEngine;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * The port on Camunda 8, over its REST API. How the platform's words map onto Camunda's:
 *
 * <ul>
 *   <li>a case is a process instance, its id the process instance key;</li>
 *   <li>a task is a Camunda user task, its id the user task key; the form key is the task's external form
 *       reference (the platform's own forms), else its Camunda form key;</li>
 *   <li>a process version's id is {@code <process id>:<version>:<definition key>}, the same three-part
 *       shape as the embedded engine's, so a screen reads the process key from it the same way;</li>
 *   <li>a project is a tag {@code project:<key>} on the process instance and its tasks (Camunda tenants
 *       need multi-tenancy switched on, which a local Camunda 8 Run does not have); definitions are
 *       shared by all projects;</li>
 *   <li>the starter is the variable {@code initiator}; a cancel reason the variable {@code cancelReason}.</li>
 * </ul>
 */
@Component
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class CamundaWorkflowEngine implements WorkflowEngine {

    private static final int TASKS = 200;
    private static final int HISTORY = 500;
    private static final int ACTIVITIES = 1000;
    private static final List<Map<String, String>> NEWEST_TASKS = List.of(Map.of("field", "creationDate", "order", "DESC"));
    private static final List<Map<String, String>> NEWEST_CASES = List.of(Map.of("field", "startDate", "order", "DESC"));

    private final CamundaClient camunda;

    public CamundaWorkflowEngine(CamundaClient camunda) {
        this.camunda = camunda;
    }

    @Override
    public Info info() {
        JsonNode topology = camunda.get("/topology");
        return new Info("camunda", topology.path("gatewayVersion").asString(""), true, true, true, true);
    }

    /* ------------------------------ tasks ------------------------------ */

    @Override
    public List<Task> tasks(TaskFilter filter) {
        Map<String, Object> query = new LinkedHashMap<>();
        query.put("state", "CREATED");
        if (present(filter.candidateGroup())) {
            query.put("candidateGroup", filter.candidateGroup());
            // a queue shows what nobody has picked up yet, unless the assignee is ignored
            if (!filter.ignoreAssignee()) {
                query.put("assignee", Map.of("$exists", false));
            }
        }
        if (present(filter.assignee())) {
            query.put("assignee", filter.assignee());
        }
        if (present(filter.processKey())) {
            query.put("processDefinitionId", filter.processKey());
        }
        if (present(filter.project())) {
            query.put("tags", List.of(projectTag(filter.project())));
        }
        return camunda.search("/user-tasks/search", query, NEWEST_TASKS, TASKS).stream().map(CamundaWorkflowEngine::task).toList();
    }

    @Override
    public Optional<Task> task(String taskId) {
        return userTask(taskId).filter(t -> "CREATED".equals(t.path("state").asString(""))).map(CamundaWorkflowEngine::task);
    }

    @Override
    public Map<String, Object> taskVariables(String taskId) {
        requireKey(taskId, "task");
        return values(camunda.search("/user-tasks/" + taskId + "/effective-variables/search", Map.of(), null, ACTIVITIES));
    }

    @Override
    public List<TaskLink> taskLinks(String taskId) {
        JsonNode task = userTask(taskId).orElseThrow(() -> new EngineException.NotFound("No task " + taskId));
        List<TaskLink> links = new ArrayList<>();
        task.path("candidateGroups").forEach(group -> links.add(new TaskLink("candidate", group.asString(), null)));
        task.path("candidateUsers").forEach(user -> links.add(new TaskLink("candidate", null, user.asString())));
        if (text(task, "assignee") != null) {
            links.add(new TaskLink("assignee", null, text(task, "assignee")));
        }
        return links;
    }

    @Override
    public void completeTask(String taskId, Map<String, Object> values) {
        requireKey(taskId, "task");
        camunda.post("/user-tasks/" + taskId + "/completion", Map.of("variables", values == null ? Map.of() : values));
        camunda.settle(() -> userTask(taskId).map(t -> !"CREATED".equals(t.path("state").asString(""))).orElse(false));
    }

    @Override
    public void claimTask(String taskId, String user) {
        Task task = task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        if (task.assignee() != null && !task.assignee().equals(user)) {
            throw new EngineException.Conflict("Already picked up by " + task.assignee());
        }
        assign(taskId, user, false);
    }

    @Override
    public void unclaimTask(String taskId) {
        task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        assign(taskId, null, true);
    }

    @Override
    public Task updateTask(String taskId, TaskChange change) {
        task(taskId).orElseThrow(() -> new EngineException.NotFound("No open task " + taskId));
        if (change.has("assignee")) {
            assign(taskId, (String) change.get("assignee"), true);
        }
        Map<String, Object> changes = new LinkedHashMap<>();
        if (change.has("dueDate")) {
            changes.put("dueDate", change.get("dueDate") == null || change.get("dueDate").toString().isBlank() ? null : instant(change.get("dueDate").toString()));
        }
        if (change.has("priority") && change.get("priority") instanceof Number priority) {
            changes.put("priority", priority.intValue());
        }
        if (!changes.isEmpty()) {
            Map<String, Object> body = new HashMap<>();
            body.put("changeset", changes);
            camunda.patch("/user-tasks/" + taskId, body);
            camunda.settle(() -> {
                Task now = task(taskId).orElseThrow();
                return (!changes.containsKey("priority") || changes.get("priority").equals(now.priority()))
                        && (!changes.containsKey("dueDate") || sameInstant((String) changes.get("dueDate"), now.dueDate()));
            });
        }
        return task(taskId).orElseThrow();
    }

    @Override
    public List<FinishedTask> finishedTasks(String processKey, String project) {
        Map<String, Object> query = new LinkedHashMap<>();
        query.put("state", "COMPLETED");
        if (present(processKey)) {
            query.put("processDefinitionId", processKey);
        }
        if (present(project)) {
            query.put("tags", List.of(projectTag(project)));
        }
        return camunda.search("/user-tasks/search", query, List.of(Map.of("field", "completionDate", "order", "DESC")), HISTORY).stream()
                .map(t -> new FinishedTask(text(t, "userTaskKey"), text(t, "name"), time(t, "creationDate"), time(t, "completionDate"), time(t, "dueDate"),
                        millis(time(t, "creationDate"), time(t, "completionDate")), definitionId(t), text(t, "assignee"), text(t, "processInstanceKey")))
                .toList();
    }

    /* ------------------------------ cases ------------------------------ */

    @Override
    public StartedCase startCase(String processKey, Map<String, Object> variables, String user, String project) {
        Map<String, Object> values = new LinkedHashMap<>(variables == null ? Map.of() : variables);
        boolean known = present(user);
        if (known) {
            values.putIfAbsent("initiator", user);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("processDefinitionId", processKey);
        body.put("variables", values);
        if (present(project)) {
            body.put("tags", List.of(projectTag(project)));
        }
        JsonNode started;
        try {
            started = camunda.post("/process-instances", body);
        } catch (EngineException.NotFound e) {
            throw new EngineException.NotFound("No process \"" + processKey + "\" is deployed on Camunda");
        }
        String id = text(started, "processInstanceKey");
        camunda.settle(() -> instance(id).isPresent());
        return new StartedCase(id, definitionId(started), known ? user : "");
    }

    @Override
    public List<RunningCase> runningCases(String processKey, String project) {
        Map<String, Object> query = caseQuery(processKey, project);
        query.put("state", Map.of("$in", List.of("ACTIVE", "SUSPENDED")));
        return camunda.search("/process-instances/search", query, NEWEST_CASES, HISTORY).stream()
                .map(p -> new RunningCase(text(p, "processInstanceKey"), definitionId(p), text(p, "processDefinitionName"), text(p, "businessId"),
                        time(p, "startDate"), false, "SUSPENDED".equals(text(p, "state")), projectOf(p)))
                .toList();
    }

    @Override
    public List<Case> cases(CaseFilter filter) {
        Map<String, Object> query = caseQuery(filter.processKey(), filter.project());
        List<Map<String, String>> sort = NEWEST_CASES;
        if (Boolean.TRUE.equals(filter.finished())) {
            query.put("state", Map.of("$in", List.of("COMPLETED", "TERMINATED")));
            sort = List.of(Map.of("field", "endDate", "order", "DESC"));
        } else if (Boolean.FALSE.equals(filter.finished())) {
            query.put("state", Map.of("$in", List.of("ACTIVE", "SUSPENDED")));
        }
        List<JsonNode> instances = camunda.search("/process-instances/search", query, sort, filter.size() > 0 ? filter.size() : HISTORY);
        Map<String, List<Variable>> variables = variablesOf(instances.stream().map(p -> text(p, "processInstanceKey")).toList());
        return instances.stream().map(p -> caseOf(p, variables.getOrDefault(text(p, "processInstanceKey"), List.of()))).toList();
    }

    @Override
    public Optional<Case> caseById(String caseId) {
        return instance(caseId).map(p -> caseOf(p, variablesOf(List.of(caseId)).getOrDefault(caseId, List.of())));
    }

    @Override
    public Map<String, Object> caseVariables(String caseId) {
        instance(caseId).orElseThrow(() -> new EngineException.NotFound("No case " + caseId));
        Map<String, Object> values = new LinkedHashMap<>();
        variablesOf(List.of(caseId)).getOrDefault(caseId, List.of()).forEach(v -> values.put(v.name(), v.value()));
        return values;
    }

    @Override
    public List<Activity> activities(String caseId) {
        if (!isKey(caseId)) {
            return List.of();
        }
        List<JsonNode> elements = camunda.search("/element-instances/search", Map.of("processInstanceKey", caseId),
                List.of(Map.of("field", "startDate", "order", "ASC")), ACTIVITIES);
        // which task belongs to a step, and which case a call step started
        Map<String, JsonNode> taskOfElement = new HashMap<>();
        camunda.search("/user-tasks/search", Map.of("processInstanceKey", caseId), null, ACTIVITIES)
                .forEach(t -> taskOfElement.put(text(t, "elementInstanceKey"), t));
        Map<String, String> calledByElement = new HashMap<>();
        camunda.search("/process-instances/search", Map.of("parentProcessInstanceKey", caseId), null, HISTORY)
                .forEach(p -> calledByElement.put(text(p, "parentElementInstanceKey"), text(p, "processInstanceKey")));
        return elements.stream().filter(CamundaWorkflowEngine::isStep).map(e -> activity(e, taskOfElement, calledByElement)).toList();
    }

    @Override
    public List<Activity> openActivities(String processKey, String project) {
        Map<String, Object> query = new LinkedHashMap<>();
        query.put("state", "ACTIVE");
        if (present(processKey)) {
            query.put("processDefinitionId", processKey);
        }
        List<JsonNode> elements = camunda.search("/element-instances/search", query, null, ACTIVITIES);
        // element instances carry no tags: a project's open steps are those of its running cases
        Set<String> ofProject = present(project) ? runningCases(processKey, project).stream().map(RunningCase::id).collect(Collectors.toSet()) : null;
        return elements.stream().filter(CamundaWorkflowEngine::isStep)
                .filter(e -> ofProject == null || ofProject.contains(text(e, "processInstanceKey")))
                .map(e -> activity(e, Map.of(), Map.of())).toList();
    }

    @Override
    public List<Definition> definitions(String project) {
        // Camunda's own "latest version" filter cannot be paged like the other searches: newest first, one per process
        Map<String, Definition> latest = new LinkedHashMap<>();
        for (JsonNode d : camunda.search("/process-definitions/search", Map.of(), List.of(Map.of("field", "version", "order", "DESC")), 5000)) {
            latest.putIfAbsent(text(d, "processDefinitionId"),
                    new Definition(definitionId(d), text(d, "processDefinitionId"), text(d, "name"), d.path("version").asInt(), project));
        }
        return latest.values().stream()
                .sorted(java.util.Comparator.comparing(d -> Optional.ofNullable(d.name()).orElse(d.key()), String.CASE_INSENSITIVE_ORDER)).toList();
    }

    @Override
    public String definitionXml(String definitionId) {
        String key = definitionId.substring(definitionId.lastIndexOf(':') + 1);
        requireKey(key, "process version");
        return camunda.text("/process-definitions/" + key + "/xml");
    }

    @Override
    public void suspendCase(String caseId, boolean suspended) {
        requireKey(caseId, "case");
        camunda.post("/process-instances/" + caseId + (suspended ? "/suspension" : "/resumption"), Map.of());
        camunda.settle(() -> instance(caseId).map(p -> suspended == "SUSPENDED".equals(text(p, "state"))).orElse(false));
    }

    @Override
    public void cancelCase(String caseId, String reason) {
        requireKey(caseId, "case");
        if (present(reason)) {
            // Camunda keeps no reason with a cancellation; the case's data does
            camunda.put("/element-instances/" + caseId + "/variables", Map.of("variables", Map.of("cancelReason", reason)));
        }
        camunda.post("/process-instances/" + caseId + "/cancellation", Map.of());
        camunda.settle(() -> instance(caseId).map(p -> "TERMINATED".equals(text(p, "state"))).orElse(false));
    }

    @Override
    public void deleteCaseHistory(String caseId) {
        requireKey(caseId, "case");
        camunda.post("/process-instances/" + caseId + "/deletion", Map.of());
        camunda.settle(() -> instance(caseId).isEmpty());
    }

    @Override
    public void moveCase(String caseId, List<String> fromActivityIds, String toActivityId) {
        requireKey(caseId, "case");
        // all current steps end, one token arrives at the target: the first move carries it, the rest only end
        List<Map<String, Object>> moves = List.of(Map.of(
                "sourceElementInstruction", Map.of("sourceType", "byId", "sourceElementId", fromActivityIds.get(0)),
                "targetElementId", toActivityId));
        List<Map<String, Object>> ends = new ArrayList<>();
        if (fromActivityIds.size() > 1) {
            Set<String> others = Set.copyOf(fromActivityIds.subList(1, fromActivityIds.size()));
            camunda.search("/element-instances/search", Map.of("processInstanceKey", caseId, "state", "ACTIVE"), null, ACTIVITIES).stream()
                    .filter(e -> others.contains(text(e, "elementId")))
                    .forEach(e -> ends.add(Map.of("elementInstanceKey", text(e, "elementInstanceKey"))));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("moveInstructions", moves);
        if (!ends.isEmpty()) {
            body.put("terminateInstructions", ends);
        }
        camunda.post("/process-instances/" + caseId + "/modification", body);
        camunda.settle(() -> camunda.search("/element-instances/search", Map.of("processInstanceKey", caseId, "state", "ACTIVE"), null, ACTIVITIES).stream()
                .anyMatch(e -> toActivityId.equals(text(e, "elementId"))));
    }

    @Override
    public List<WaitingMessage> waitingMessages(String caseId) {
        return subscriptions(caseId, null).stream().map(s -> new WaitingMessage(text(s, "messageName"), Optional.ofNullable(text(s, "elementId")).orElse(""))).toList();
    }

    @Override
    public int sendMessage(String caseId, String name, Map<String, Object> variables) {
        List<JsonNode> waiting = subscriptions(caseId, name);
        for (JsonNode subscription : waiting) {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("name", name);
            body.put("correlationKey", Optional.ofNullable(text(subscription, "correlationKey")).orElse(""));
            body.put("variables", variables == null ? Map.of() : variables);
            camunda.post("/messages/correlation", body);
        }
        if (!waiting.isEmpty()) {
            camunda.settle(() -> subscriptions(caseId, name).isEmpty());
        }
        return waiting.size();
    }

    /* ------------------------------ Camunda lookups ------------------------------ */

    private Optional<JsonNode> userTask(String taskId) {
        if (!isKey(taskId)) {
            return Optional.empty();
        }
        try {
            return Optional.of(camunda.get("/user-tasks/" + taskId));
        } catch (EngineException.NotFound e) {
            return Optional.empty();
        }
    }

    private Optional<JsonNode> instance(String caseId) {
        if (!isKey(caseId)) {
            return Optional.empty();
        }
        try {
            return Optional.of(camunda.get("/process-instances/" + caseId));
        } catch (EngineException.NotFound e) {
            return Optional.empty();
        }
    }

    private void assign(String taskId, String user, boolean override) {
        if (present(user)) {
            camunda.post("/user-tasks/" + taskId + "/assignment", Map.of("assignee", user, "allowOverride", override));
        } else {
            camunda.delete("/user-tasks/" + taskId + "/assignee");
        }
        camunda.settle(() -> userTask(taskId).map(t -> java.util.Objects.equals(present(user) ? user : null, text(t, "assignee"))).orElse(true));
    }

    private List<JsonNode> subscriptions(String caseId, String name) {
        if (!isKey(caseId)) {
            return List.of();
        }
        Map<String, Object> query = new LinkedHashMap<>();
        query.put("processInstanceKey", caseId);
        query.put("messageSubscriptionState", "CREATED");
        if (name != null) {
            query.put("messageName", name);
        }
        return camunda.search("/message-subscriptions/search", query, null, HISTORY);
    }

    /** The case-level variables of the given cases, in one search */
    private Map<String, List<Variable>> variablesOf(List<String> caseIds) {
        Map<String, List<Variable>> byCase = new HashMap<>();
        if (caseIds.isEmpty()) {
            return byCase;
        }
        Map<String, Object> query = Map.of("processInstanceKey", Map.of("$in", caseIds));
        for (JsonNode variable : camunda.search("/variables/search", query, null, 20000)) {
            // a case's own data sits in the scope of the instance itself; deeper scopes are a step's working data
            if (text(variable, "scopeKey") != null && text(variable, "scopeKey").equals(text(variable, "processInstanceKey"))) {
                Object value = value(variable);
                byCase.computeIfAbsent(text(variable, "processInstanceKey"), k -> new ArrayList<>()).add(new Variable(text(variable, "name"), typeOf(value), value));
            }
        }
        return byCase;
    }

    private Map<String, Object> values(List<JsonNode> variables) {
        Map<String, Object> values = new LinkedHashMap<>();
        variables.forEach(v -> values.put(text(v, "name"), value(v)));
        return values;
    }

    /** A variable's value arrives as JSON text, cut short when long: the full one is fetched then */
    private Object value(JsonNode variable) {
        String json = text(variable, "value");
        if (variable.path("isTruncated").asBoolean(false)) {
            json = text(camunda.get("/variables/" + text(variable, "variableKey")), "value");
        }
        if (json == null) {
            return null;
        }
        try {
            return camunda.mapper().readValue(json, Object.class);
        } catch (RuntimeException e) {
            return json;
        }
    }

    /* ------------------------------ mapping ------------------------------ */

    private static Task task(JsonNode t) {
        String form = text(t, "externalFormReference") != null ? text(t, "externalFormReference") : text(t, "formKey");
        return new Task(text(t, "userTaskKey"), text(t, "name"), null, time(t, "creationDate"), time(t, "dueDate"), t.path("priority").asInt(50), form,
                text(t, "assignee"), text(t, "processInstanceKey"), definitionId(t), text(t, "elementId"), projectOf(t));
    }

    private Case caseOf(JsonNode p, List<Variable> variables) {
        boolean cancelled = "TERMINATED".equals(text(p, "state"));
        String reason = !cancelled ? null : variables.stream().filter(v -> v.name().equals("cancelReason")).map(v -> String.valueOf(v.value())).findFirst().orElse("Cancelled");
        return new Case(text(p, "processInstanceKey"), text(p, "businessId"), definitionId(p), text(p, "processDefinitionName"), time(p, "startDate"),
                time(p, "endDate"), millis(time(p, "startDate"), time(p, "endDate")), reason, text(p, "parentProcessInstanceKey"), variables, projectOf(p));
    }

    private static Activity activity(JsonNode e, Map<String, JsonNode> taskOfElement, Map<String, String> calledByElement) {
        JsonNode task = taskOfElement.get(text(e, "elementInstanceKey"));
        return new Activity(text(e, "elementInstanceKey"), text(e, "elementId"), text(e, "elementName"), stepType(text(e, "type")), text(e, "processInstanceKey"),
                task == null ? null : text(task, "userTaskKey"), task == null ? null : text(task, "assignee"), time(e, "startDate"), time(e, "endDate"),
                millis(time(e, "startDate"), time(e, "endDate")), calledByElement.get(text(e, "elementInstanceKey")));
    }

    /** The instance itself is listed among its elements; a step is anything inside it */
    private static boolean isStep(JsonNode element) {
        return !"PROCESS".equals(text(element, "type"));
    }

    /** USER_TASK becomes userTask: the step type names the screens already know */
    private static String stepType(String type) {
        if (type == null) {
            return "unknown";
        }
        StringBuilder name = new StringBuilder();
        for (String part : type.toLowerCase().split("_")) {
            name.append(name.isEmpty() ? part : Character.toUpperCase(part.charAt(0)) + part.substring(1));
        }
        return name.toString();
    }

    private static String definitionId(JsonNode node) {
        return text(node, "processDefinitionId") + ":" + (node.has("processDefinitionVersion") ? node.path("processDefinitionVersion").asInt() : node.path("version").asInt())
                + ":" + text(node, "processDefinitionKey");
    }

    private static Map<String, Object> caseQuery(String processKey, String project) {
        Map<String, Object> query = new LinkedHashMap<>();
        if (present(processKey)) {
            query.put("processDefinitionId", processKey);
        }
        if (present(project)) {
            query.put("tags", List.of(projectTag(project)));
        }
        return query;
    }

    private static String projectTag(String project) {
        return "project:" + project;
    }

    private static String projectOf(JsonNode node) {
        for (JsonNode tag : node.path("tags")) {
            if (tag.asString("").startsWith("project:")) {
                return tag.asString().substring("project:".length());
            }
        }
        return null;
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
        if (value instanceof Integer) {
            return "integer";
        }
        if (value instanceof Long) {
            return "long";
        }
        if (value instanceof Number) {
            return "double";
        }
        return "json";
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    /** Camunda answers times with the server's offset; the port speaks UTC */
    private static String time(JsonNode node, String field) {
        String value = text(node, field);
        if (value == null) {
            return null;
        }
        try {
            return java.time.OffsetDateTime.parse(value).toInstant().toString();
        } catch (java.time.DateTimeException e) {
            return value;
        }
    }

    private static Long millis(String start, String end) {
        if (start == null || end == null) {
            return null;
        }
        try {
            return Duration.between(Instant.parse(start), Instant.parse(end)).toMillis();
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** A due date as the screens send it, as the instant Camunda wants */
    private static String instant(String text) {
        try {
            return text.length() == 10 ? java.time.LocalDate.parse(text).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toString()
                    : java.time.OffsetDateTime.parse(text).toInstant().toString();
        } catch (java.time.DateTimeException e) {
            throw new IllegalArgumentException("Not a date: " + text);
        }
    }

    private static boolean sameInstant(String a, String b) {
        if (a == null || b == null) {
            return a == null && b == null;
        }
        try {
            return java.time.OffsetDateTime.parse(a).toInstant().equals(java.time.OffsetDateTime.parse(b).toInstant());
        } catch (java.time.DateTimeException e) {
            return a.equals(b);
        }
    }

    /** Camunda's keys are numbers; anything else cannot be one of its tasks or cases */
    private static boolean isKey(String id) {
        return id != null && id.matches("\\d{1,19}");
    }

    private static void requireKey(String id, String what) {
        if (!isKey(id)) {
            throw new EngineException.NotFound("No " + what + " " + id);
        }
    }

    private static boolean present(String text) {
        return text != null && !text.isBlank();
    }
}
