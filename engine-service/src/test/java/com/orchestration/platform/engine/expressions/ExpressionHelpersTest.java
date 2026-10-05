package com.orchestration.platform.engine.expressions;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.flowable.common.engine.impl.variable.MapDelegateVariableContainer;
import org.junit.jupiter.api.Test;

class ExpressionHelpersTest {

    @Test
    void textFillReplacesPlaceholdersWithCaseValuesIncludingPathsIntoRecords() {
        var vars = new MapDelegateVariableContainer();
        vars.setVariable("requestedAmount", 3000000.0);
        vars.setVariable("counterparty", Map.of("label", "Thames Asset Management Ltd", "value", "CL-100003"));
        String out = new ExpressionHelpers.Text().fill("Credit limit {{requestedAmount}} for {{counterparty.label}} ({{missing}})", vars);
        assertThat(out).isEqualTo("Credit limit 3000000 for Thames Asset Management Ltd ()");
    }

    @Test
    void listsAppendStartsAListAndNeverChangesTheOldOne() {
        var lists = new ExpressionHelpers.Lists();
        List<Object> first = lists.append(null, "a");
        List<Object> second = lists.append(first, "b");
        assertThat(first).containsExactly("a");
        assertThat(second).containsExactly("a", "b");
        assertThat(lists.size(second)).isEqualTo(2);
        assertThat(lists.append("single", "b")).containsExactly("single", "b");
    }

    @Test
    void datesAreIsoStrings() {
        var dates = new ExpressionHelpers.Dates();
        assertThat(dates.today()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(dates.now()).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z");
        assertThat(dates.plusDays(1)).isGreaterThan(dates.today());
    }
}
