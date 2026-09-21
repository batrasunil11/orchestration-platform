package com.orchestration.platform.engine.connectors;

import java.util.LinkedHashMap;
import java.util.Map;
import org.flowable.engine.delegate.BpmnError;
import org.flowable.engine.delegate.DelegateExecution;
import org.flowable.engine.delegate.JavaDelegate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Base for connectors that post process data to a system over REST and copy the reply into process
 * variables. A failing call raises a BPMN error ({@code CONNECTOR_FAILED}) that a model can catch.
 */
abstract class RestConnector implements JavaDelegate {

    private static final Logger log = LoggerFactory.getLogger(RestConnector.class);

    private final RestClient rest;

    protected RestConnector(RestClient rest) {
        this.rest = rest;
    }

    protected abstract String url();

    /** Variables to send, taken from the execution. */
    protected abstract Map<String, Object> request(DelegateExecution execution);

    /** Variables to set from the reply. */
    protected abstract Map<String, Object> response(Map<String, Object> reply);

    @Override
    @SuppressWarnings("unchecked")
    public void execute(DelegateExecution execution) {
        Map<String, Object> request = request(execution);
        Map<String, Object> reply;
        try {
            reply = rest.post().uri(url()).body(request).retrieve().body(Map.class);
        } catch (RestClientException e) {
            log.warn("{} call to {} failed: {}", getClass().getSimpleName(), url(), e.getMessage());
            throw new BpmnError("CONNECTOR_FAILED", getClass().getSimpleName() + ": " + e.getMessage());
        }
        Map<String, Object> variables = response(reply == null ? Map.of() : reply);
        variables.forEach(execution::setVariable);
        log.info("{} -> {}", getClass().getSimpleName(), variables);
    }

    protected static Map<String, Object> vars(DelegateExecution execution, String... names) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (String name : names) {
            map.put(name, execution.getVariable(name));
        }
        return map;
    }

    protected static Map<String, Object> pick(Map<String, Object> reply, String... names) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (String name : names) {
            map.put(name, reply.get(name));
        }
        return map;
    }
}
