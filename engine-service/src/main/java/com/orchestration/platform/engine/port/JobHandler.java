package com.orchestration.platform.engine.port;

import java.util.Map;

/**
 * A step of a process done by the platform's own Java code: the process reaches a service step of this
 * {@link #type()}, the engine hands the job to the handler, and the case goes on with what it returns.
 * Any Spring bean of this type is picked up; the engine adapter does the polling, retries and reporting.
 */
public interface JobHandler {

    /** The job type the step names (Camunda: {@code zeebe:taskDefinition type}) */
    String type();

    /** How long the engine waits for this handler before it gives the job to someone else */
    default java.time.Duration timeout() {
        return java.time.Duration.ofMinutes(5);
    }

    /** Does the work; the returned values become case data. Throwing fails the job (it is retried, then raised as an incident). */
    Map<String, Object> handle(Job job);

    /** {@code headers}: the step's own settings from the diagram */
    record Job(String id, String type, String caseId, String stepId, Map<String, Object> variables, Map<String, String> headers) {

        public String text(String name) {
            Object value = variables.get(name);
            return value == null ? null : value.toString();
        }
    }
}
