package com.orchestration.platform.engine.camunda;

import com.orchestration.platform.engine.port.EngineException;
import com.orchestration.platform.engine.port.ModelEngine;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Deploying and evaluating on Camunda 8. Rules tables go up exactly as written: Camunda evaluates FEEL
 * and understands a file with several tables that feed each other.
 */
@Component
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class CamundaModelEngine implements ModelEngine {

    /** The ids a rules file declares (its own and each decision's) and the references between them */
    private static final Pattern DECLARED_ID = Pattern.compile("(<(?:\\w+:)?(?:definitions|decision)\\b[^>]*?\\sid=\")([^\"]+)(\")");
    private static final Pattern REQUIRED = Pattern.compile("(<(?:\\w+:)?requiredDecision\\b[^>]*?\\shref=\"#)([^\"]+)(\")");

    private static final Pattern DECISION_ID = Pattern.compile("<(?:\\w+:)?decision\\b[^>]*?\\sid=\"([^\"]+)\"");
    private static final Pattern INPUT_EXPRESSION = Pattern.compile("(<(?:\\w+:)?inputExpression\\b[^>]*>\\s*<(?:\\w+:)?text>)([^<]*)(</)");

    private final CamundaClient camunda;

    public CamundaModelEngine(CamundaClient camunda) {
        this.camunda = camunda;
    }

    @Override
    public Deployment deploy(Map<String, String> files) {
        JsonNode answer = camunda.deploy(files);
        List<Deployed> items = new ArrayList<>();
        for (JsonNode item : answer.path("deployments")) {
            JsonNode process = item.path("processDefinition");
            JsonNode decision = item.path("decisionDefinition");
            JsonNode requirements = item.path("decisionRequirements");
            if (process.isObject()) {
                items.add(new Deployed("PROCESS", process.path("processDefinitionId").asString(), process.path("processDefinitionId").asString(),
                        process.path("processDefinitionVersion").asInt(), process.path("processDefinitionKey").asString()));
            } else if (decision.isObject()) {
                items.add(new Deployed("DECISION", decision.path("decisionDefinitionId").asString(), decision.path("name").asString(),
                        decision.path("version").asInt(), decision.path("decisionDefinitionKey").asString()));
            } else if (requirements.isObject()) {
                items.add(new Deployed("REQUIREMENTS", requirements.path("decisionRequirementsId").asString(), requirements.path("decisionRequirementsName").asString(),
                        requirements.path("version").asInt(), requirements.path("decisionRequirementsKey").asString()));
            }
        }
        return new Deployment(answer.path("deploymentKey").asString(), items);
    }

    @Override
    public Evaluation evaluate(String decisionId, Map<String, Object> inputs) {
        return evaluate(decisionId, decisionId, inputs, "");
    }

    @Override
    public List<Evaluation> evaluateDraft(String dmnXml, List<DraftCall> calls) {
        // the same file under names no case refers to; removed again whatever happens
        String prefix = "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12) + "_";
        // a table reads another table's answer by that table's id, so those references are renamed with it
        java.util.Set<String> decisions = new java.util.HashSet<>();
        Matcher declared = DECISION_ID.matcher(dmnXml);
        while (declared.find()) {
            decisions.add(declared.group(1));
        }
        String renamed = DECLARED_ID.matcher(dmnXml).replaceAll(m -> Matcher.quoteReplacement(m.group(1) + prefix + m.group(2) + m.group(3)));
        renamed = REQUIRED.matcher(renamed).replaceAll(m -> Matcher.quoteReplacement(m.group(1) + prefix + m.group(2) + m.group(3)));
        String draft = INPUT_EXPRESSION.matcher(renamed).replaceAll(m -> {
            String expression = m.group(2).trim();
            String root = expression.contains(".") ? expression.substring(0, expression.indexOf('.')) : expression;
            return Matcher.quoteReplacement(m.group(1) + (decisions.contains(root) ? prefix + expression : m.group(2)) + m.group(3));
        });
        Deployment deployment = deploy(Map.of(prefix + "rules.dmn", draft));
        try {
            return calls.stream().map(call -> evaluate(prefix + call.decisionId(), call.decisionId(), call.inputs(), prefix)).toList();
        } finally {
            deployment.items().stream().filter(item -> item.kind().equals("REQUIREMENTS")).forEach(item -> {
                try {
                    camunda.post("/resources/" + item.key() + "/deletion", Map.of());
                } catch (RuntimeException e) {
                    // a leftover draft is harmless: nothing refers to its name
                }
            });
        }
    }

    private Evaluation evaluate(String deployedId, String decisionId, Map<String, Object> inputs, String prefix) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("decisionDefinitionId", deployedId);
        body.put("variables", inputs == null ? Map.of() : inputs);
        JsonNode answer;
        try {
            answer = camunda.post("/decision-definitions/evaluation", body);
        } catch (EngineException | IllegalArgumentException e) {
            return new Evaluation(decisionId, null, Map.of(), e.getMessage());
        }
        Map<String, List<Integer>> matched = new LinkedHashMap<>();
        for (JsonNode evaluated : answer.path("evaluatedDecisions")) {
            List<Integer> rules = new ArrayList<>();
            evaluated.path("matchedRules").forEach(rule -> rules.add(rule.path("ruleIndex").asInt()));
            String id = evaluated.path("decisionDefinitionId").asString("");
            matched.put(id.startsWith(prefix) ? id.substring(prefix.length()) : id, rules);
        }
        String failure = answer.path("failureMessage").isString() && !answer.path("failureMessage").asString().isBlank() ? answer.path("failureMessage").asString() : null;
        Object output = null;
        String raw = answer.path("output").isString() ? answer.path("output").asString() : null;
        if (raw != null) {
            try {
                output = camunda.mapper().readValue(raw, Object.class);
            } catch (RuntimeException e) {
                output = raw;
            }
        }
        return new Evaluation(decisionId, output, matched, failure);
    }
}
