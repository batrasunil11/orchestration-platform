package com.orchestration.platform.engine.policies;

import com.orchestration.platform.engine.port.ModelEngine;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Runs a policy's examples against its rules file as it stands, deployed or not. */
public final class PolicyTests {

    private PolicyTests() {
    }

    /** {@code matchedRules}: per table evaluated on the way, the rule numbers that fired (which clause decided) */
    public record Result(String name, String decision, boolean passed, Map<String, Object> inputs, Map<String, Object> expected, Map<String, Object> actual,
                         Map<String, List<Integer>> matchedRules, String error) {
    }

    public static List<Result> run(ModelEngine engine, String dmn, List<PolicyRules.Test> tests) {
        if (tests == null || tests.isEmpty()) {
            return List.of();
        }
        List<ModelEngine.Evaluation> answers = engine.evaluateDraft(dmn, tests.stream().map(t -> new ModelEngine.DraftCall(t.decision(), t.inputs())).toList());
        return java.util.stream.IntStream.range(0, tests.size()).mapToObj(i -> result(tests.get(i), answers.get(i))).toList();
    }

    private static Result result(PolicyRules.Test test, ModelEngine.Evaluation answer) {
        Map<String, Object> expected = test.expected() == null ? Map.of() : test.expected();
        Map<String, Object> actual = actual(answer.output(), expected);
        boolean passed = answer.error() == null && expected.entrySet().stream().allMatch(e -> same(e.getValue(), actual.get(e.getKey())));
        return new Result(test.name(), test.decision(), passed, test.inputs(), expected, actual, answer.matchedRules(), answer.error());
    }

    /** A table with one output answers the bare value; it is shown under the one name the example expects */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> actual(Object output, Map<String, Object> expected) {
        Map<String, Object> actual = new LinkedHashMap<>();
        if (output instanceof Map<?, ?> record) {
            actual.putAll((Map<String, Object>) record);
        } else if (output != null) {
            actual.put(expected.size() == 1 ? expected.keySet().iterator().next() : "result", output);
        }
        return actual;
    }

    private static boolean same(Object expected, Object actual) {
        if (expected instanceof Number a && actual instanceof Number b) {
            return new BigDecimal(a.toString()).compareTo(new BigDecimal(b.toString())) == 0;
        }
        return Objects.equals(expected, actual);
    }
}
