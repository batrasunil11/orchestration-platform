package com.orchestration.platform.engine.expressions;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.flowable.common.engine.api.variable.VariableContainer;
import org.springframework.stereotype.Component;

/**
 * Small helpers an analyst-facing "Set case data" step can call from a {@code ${...}} expression, so the
 * panel can offer "today's date", "a text with case values in it" or "append to a list" without anyone
 * writing Java-looking code. Spring beans are visible to the engine's expressions by name:
 * {@code ${execution.setVariable('subject', text.fill('Credit {{requestedAmount}} for {{legalName}}', execution))}}.
 */
public final class ExpressionHelpers {

    private ExpressionHelpers() {
    }

    /** {@code dates.today()}, {@code dates.now()}, {@code dates.plusDays(5)}: ISO strings a form shows as dates */
    @Component("dates")
    public static class Dates {
        public String today() {
            return LocalDate.now().toString();
        }

        public String now() {
            return OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.SECONDS).toString();
        }

        public String plusDays(long days) {
            return LocalDate.now().plusDays(days).toString();
        }
    }

    /** {@code text.fill('Hello {{name}}', execution)} replaces {{field}} with the case value; {@code text.upper}, {@code text.lower} */
    @Component("text")
    public static class Text {
        private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{\\s*([A-Za-z_][\\w.]*)\\s*}}");

        public String fill(String template, VariableContainer variables) {
            if (template == null) {
                return "";
            }
            Matcher m = PLACEHOLDER.matcher(template);
            StringBuilder out = new StringBuilder();
            while (m.find()) {
                m.appendReplacement(out, Matcher.quoteReplacement(show(resolve(variables, m.group(1)))));
            }
            m.appendTail(out);
            return out.toString();
        }

        public String upper(Object value) {
            return show(value).toUpperCase();
        }

        public String lower(Object value) {
            return show(value).toLowerCase();
        }

        /** "counterparty.label" reads into a stored record */
        private static Object resolve(VariableContainer variables, String path) {
            String[] parts = path.split("\\.");
            Object value = variables.getVariable(parts[0]);
            for (int i = 1; i < parts.length && value != null; i++) {
                value = value instanceof Map<?, ?> map ? map.get(parts[i]) : null;
            }
            return value;
        }

        private static String show(Object value) {
            if (value == null) {
                return "";
            }
            if (value instanceof Double d && d == Math.rint(d) && Math.abs(d) < 1e15) {
                return String.valueOf(d.longValue());
            }
            return String.valueOf(value);
        }
    }

    /** {@code lists.append(execution.getVariable('results'), item)}: a new list with the item added (the first call starts the list) */
    @Component("lists")
    public static class Lists {
        public List<Object> append(Object list, Object item) {
            List<Object> out = new ArrayList<>();
            if (list instanceof Collection<?> c) {
                out.addAll(c);
            } else if (list != null) {
                out.add(list);
            }
            out.add(item);
            return out;
        }

        public int size(Object list) {
            return list instanceof Collection<?> c ? c.size() : list == null ? 0 : 1;
        }
    }
}
