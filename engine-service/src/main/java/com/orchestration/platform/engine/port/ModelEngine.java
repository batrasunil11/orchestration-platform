package com.orchestration.platform.engine.port;

import java.util.List;
import java.util.Map;

/**
 * Putting models on the engine and asking a rules table for its answer, in the platform's words. The
 * second half of the engine contract, next to {@link WorkflowEngine}; an adapter per engine fulfils it.
 */
public interface ModelEngine {

    /** Deploys files together (BPMN, DMN): all of them or none. Answers what the engine now holds. */
    Deployment deploy(Map<String, String> files);

    /** The answer of the latest deployed version of a decision for the given inputs */
    Evaluation evaluate(String decisionId, Map<String, Object> inputs);

    /**
     * Runs a rules file that is not deployed: every decision in it is evaluated under a throwaway name
     * and removed again, so nothing a running case could use changes.
     */
    List<Evaluation> evaluateDraft(String dmnXml, List<DraftCall> calls);

    record Deployment(String id, List<Deployed> items) {
    }

    /** {@code kind}: PROCESS, DECISION or REQUIREMENTS (a rules file as a whole) */
    record Deployed(String kind, String id, String name, int version, String key) {
    }

    record DraftCall(String decisionId, Map<String, Object> inputs) {
    }

    /**
     * {@code output}: the decision's result (a record for several outputs, a list for a collecting table,
     * null when no rule matched); {@code matchedRules}: per decision evaluated on the way, the rule
     * numbers (1-based) that fired; {@code error}: why it could not be evaluated, else null.
     */
    record Evaluation(String decisionId, Object output, Map<String, List<Integer>> matchedRules, String error) {
    }
}
