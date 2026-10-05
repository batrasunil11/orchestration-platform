package com.orchestration.platform.engine.connectors;

import org.flowable.bpmn.model.FieldExtension;
import org.flowable.bpmn.model.ServiceTask;
import org.flowable.engine.delegate.BpmnError;
import org.flowable.engine.delegate.DelegateExecution;
import org.flowable.engine.delegate.JavaDelegate;
import org.springframework.stereotype.Component;

/**
 * The one delegate behind every HTTP connector defined without code. A process step says
 * {@code flowable:delegateExpression="${httpConnector}"} and names the definition in
 * {@code <flowable:field name="connector"><flowable:string>crmLookup</flowable:string></flowable:field>},
 * the same way a rules task names its table. Failures raise CONNECTOR_FAILED unless the definition says skip.
 */
@Component("httpConnector")
public class HttpConnectorDelegate implements JavaDelegate {

    private final HttpConnectorService service;

    public HttpConnectorDelegate(HttpConnectorService service) {
        this.service = service;
    }

    /** The definition's name is read from the step's own field, so this singleton keeps no per-step state */
    static String connectorName(DelegateExecution execution) {
        if (execution.getCurrentFlowElement() instanceof ServiceTask task) {
            for (FieldExtension field : task.getFieldExtensions()) {
                if ("connector".equals(field.getFieldName())) {
                    String value = field.getStringValue() != null ? field.getStringValue() : field.getExpression();
                    return value == null ? null : value.trim();
                }
            }
        }
        return null;
    }

    @Override
    public void execute(DelegateExecution execution) {
        String name = connectorName(execution);
        HttpConnectorDefinition definition = name == null ? null : service.find(name).orElse(null);
        if (definition == null) {
            throw new BpmnError("CONNECTOR_FAILED", "No HTTP connector named \"" + name + "\" is defined (Data → Connectors).");
        }
        HttpConnectorService.Outcome outcome = service.run(definition, execution);
        if (outcome.error() != null) {
            if ("skip".equals(definition.onError())) {
                return;
            }
            throw new BpmnError("CONNECTOR_FAILED", definition.label() + ": " + outcome.error());
        }
        outcome.variables().forEach(execution::setVariable);
    }
}
