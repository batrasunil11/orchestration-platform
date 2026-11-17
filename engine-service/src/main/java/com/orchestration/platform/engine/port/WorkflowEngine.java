package com.orchestration.platform.engine.port;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * What the platform needs from a process engine to run cases and tasks, in the platform's own words.
 * The screens, the client library and the end-user applications only ever see this contract (served
 * under {@code /api/cases}, {@code /api/tasks} and {@code /api/engine}); an adapter per engine fulfils
 * it. {@code platform.engine} picks the adapter: {@code flowable} (the default, embedded) or
 * {@code camunda} (Camunda 8 over its REST API).
 *
 * <p>Rules for adapters: ids are opaque strings; times are ISO-8601 in UTC; variables are plain JSON
 * values; a {@code project} of {@code null} means "every project". An operation the engine does not
 * have throws {@link EngineException.Unsupported} and is switched off in {@link #info()}, so screens
 * can hide it instead of failing.
 */
public interface WorkflowEngine {

    /** Which engine this is and what it can do */
    Info info();

    /* ------------------------------ tasks ------------------------------ */

    /** Open tasks, newest first */
    List<Task> tasks(TaskFilter filter);

    Optional<Task> task(String taskId);

    /** Everything a task's form may read: the case's variables plus the task's own */
    Map<String, Object> taskVariables(String taskId);

    /** Who may work on the task: its candidate groups and users, and its assignee */
    List<TaskLink> taskLinks(String taskId);

    void completeTask(String taskId, Map<String, Object> values);

    /** Picks the task up for the user; {@link EngineException.Conflict} when someone else has it */
    void claimTask(String taskId, String user);

    void unclaimTask(String taskId);

    /** Changes only the fields that are present in the change */
    Task updateTask(String taskId, TaskChange change);

    /** Completed tasks, most recently finished first */
    List<FinishedTask> finishedTasks(String processKey, String project);

    /* ------------------------------ cases ------------------------------ */

    StartedCase startCase(String processKey, Map<String, Object> variables, String user, String project);

    List<RunningCase> runningCases(String processKey, String project);

    /** Running and finished cases with their variables, newest first */
    List<Case> cases(CaseFilter filter);

    Optional<Case> caseById(String caseId);

    Map<String, Object> caseVariables(String caseId);

    /** The steps a case went through, oldest first */
    List<Activity> activities(String caseId);

    /** Every step in progress right now, across cases */
    List<Activity> openActivities(String processKey, String project);

    /** The latest version of every deployed process */
    List<Definition> definitions(String project);

    /** The BPMN file of one exact version, as deployed */
    String definitionXml(String definitionId);

    void suspendCase(String caseId, boolean suspended);

    void cancelCase(String caseId, String reason);

    /** Removes a finished case from history */
    void deleteCaseHistory(String caseId);

    /** Moves a running case from its current step(s) to another step of the same process */
    void moveCase(String caseId, List<String> fromActivityIds, String toActivityId);

    /** The messages a case is waiting for */
    List<WaitingMessage> waitingMessages(String caseId);

    /** Delivers a message to a case; answers how many waiting events fired (0: it was not waiting for it) */
    int sendMessage(String caseId, String name, Map<String, Object> variables);

    /* ------------------------------ shapes ------------------------------ */

    record Info(String engine, String version, boolean suspend, boolean move, boolean deleteHistory, boolean projects) {
    }

    record TaskFilter(String candidateGroup, boolean ignoreAssignee, String assignee, String processKey, String project) {
    }

    record Task(String id, String name, String description, String createTime, String dueDate, int priority, String formKey,
                String assignee, String processInstanceId, String processDefinitionId, String taskDefinitionKey, String tenantId) {
    }

    /** {@code type}: candidate, assignee, owner or participant */
    record TaskLink(String type, String group, String user) {
    }

    /** A field left out of the request is not in {@code fields}; one sent as null clears the value */
    record TaskChange(Map<String, Object> fields) {
        public boolean has(String field) {
            return fields != null && fields.containsKey(field);
        }

        public Object get(String field) {
            return fields.get(field);
        }
    }

    record FinishedTask(String id, String name, String startTime, String endTime, String dueDate, Long durationInMillis,
                        String processDefinitionId, String assignee, String processInstanceId) {
    }

    record StartedCase(String id, String processDefinitionId, String initiator) {
    }

    record RunningCase(String id, String processDefinitionId, String processDefinitionName, String businessKey, String startTime,
                       boolean ended, boolean suspended, String tenantId) {
    }

    record CaseFilter(String processKey, String project, Boolean finished, int size) {
    }

    record Variable(String name, String type, Object value) {
    }

    record Case(String id, String businessKey, String processDefinitionId, String processDefinitionName, String startTime,
                String endTime, Long durationInMillis, String deleteReason, String superProcessInstanceId, List<Variable> variables,
                String tenantId) {
    }

    record Activity(String id, String activityId, String activityName, String activityType, String processInstanceId, String taskId,
                    String assignee, String startTime, String endTime, Long durationInMillis, String calledProcessInstanceId) {
    }

    record Definition(String id, String key, String name, int version, String tenantId) {
    }

    record WaitingMessage(String name, String activityId) {
    }
}
