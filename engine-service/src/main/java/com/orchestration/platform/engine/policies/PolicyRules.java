package com.orchestration.platform.engine.policies;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The rules read out of a policy document, before they are a DMN file: the facts a trade or loan is
 * judged on ({@link Input}), the tables ({@link Decision}) with the clause each rule comes from, and
 * examples of what the tables must answer ({@link Test}). This is the shape the language model is asked
 * for and the shape of the sample files; {@link #toDmn} turns it into the DMN file that is reviewed,
 * edited and deployed.
 *
 * <p>A table's input is either one of the facts or the result of another table: {@code clientRegion}
 * for a table with one output, {@code regulatoryRegime.regime} for one output of several. That is what
 * links the tables into the decision graph.
 */
public record PolicyRules(String title, String reference, String documentVersion, String effectiveDate, String summary,
                          List<Input> inputs, List<Decision> decisions, List<Test> tests) {

    public record Input(String name, String label, String type, String description) {
    }

    public record Column(String expression, String name, String label, String type) {
    }

    /** {@code when}: one FEEL test per input ("-" for any); {@code then}: one FEEL value per output */
    public record Rule(String clause, List<String> when, List<String> then, String note) {
    }

    public record Decision(String id, String name, String section, String hitPolicy, List<Column> inputs, List<Column> outputs, List<Rule> rules) {
    }

    public record Test(String name, String decision, Map<String, Object> inputs, Map<String, Object> expected) {
    }

    /** What is wrong with the rules as a whole, in words a reviewer can act on; empty when they hang together */
    public List<String> problems() {
        List<String> problems = new ArrayList<>();
        if (decisions == null || decisions.isEmpty()) {
            problems.add("No rules table was found in the document.");
            return problems;
        }
        Set<String> ids = new LinkedHashSet<>();
        Set<String> facts = new LinkedHashSet<>();
        (inputs == null ? List.<Input>of() : inputs).forEach(input -> facts.add(input.name()));
        for (Decision decision : decisions) {
            if (decision.id() == null || !decision.id().matches("[A-Za-z_][A-Za-z0-9_]*")) {
                problems.add("Table \"" + decision.name() + "\" needs an id of letters and digits, not \"" + decision.id() + "\".");
                continue;
            }
            if (!ids.add(decision.id())) {
                problems.add("Two tables share the id " + decision.id() + ".");
            }
        }
        for (Decision decision : decisions) {
            int width = decision.inputs() == null ? 0 : decision.inputs().size();
            int outputs = decision.outputs() == null ? 0 : decision.outputs().size();
            if (width == 0 || outputs == 0) {
                problems.add("Table " + decision.id() + " needs at least one input and one output.");
            }
            for (Column input : decision.inputs() == null ? List.<Column>of() : decision.inputs()) {
                String root = root(input.expression());
                if (!facts.contains(root) && !ids.contains(root)) {
                    problems.add("Table " + decision.id() + " reads \"" + input.expression() + "\", which is neither a listed input nor another table.");
                }
            }
            int number = 0;
            for (Rule rule : decision.rules() == null ? List.<Rule>of() : decision.rules()) {
                number++;
                if (rule.when() == null || rule.when().size() != width || rule.then() == null || rule.then().size() != outputs) {
                    problems.add("Rule " + number + " of table " + decision.id() + " does not have one entry per column.");
                }
            }
        }
        return problems;
    }

    /** The tables each table needs the answer of first */
    public Map<String, Set<String>> requirements() {
        Set<String> ids = new LinkedHashSet<>();
        decisions.forEach(d -> ids.add(d.id()));
        Map<String, Set<String>> required = new LinkedHashMap<>();
        for (Decision decision : decisions) {
            Set<String> needs = new LinkedHashSet<>();
            for (Column input : decision.inputs()) {
                String root = root(input.expression());
                if (ids.contains(root) && !root.equals(decision.id())) {
                    needs.add(root);
                }
            }
            required.put(decision.id(), needs);
        }
        return required;
    }

    static String root(String expression) {
        String text = expression == null ? "" : expression.trim();
        int dot = text.indexOf('.');
        return dot < 0 ? text : text.substring(0, dot);
    }

    /**
     * The rules as one DMN 1.3 file: a decision per table, the links between them, the facts as input
     * data, and a diagram laid out in layers (facts at the bottom, the final answer at the top), so the
     * file opens as a graph in any DMN tool. Each rule carries its clause as its annotation.
     *
     * @param fileId     the id of the file as a whole (the policy's key): versions of the same policy replace each other on the engine
     * @param versionTag what the engine shows next to its own version number, for example "NCM-MKT-014 v2"
     */
    public String toDmn(String fileId, String versionTag) {
        Map<String, Set<String>> required = requirements();
        Map<String, Set<String>> facts = new LinkedHashMap<>();
        Set<String> known = new LinkedHashSet<>();
        (inputs == null ? List.<Input>of() : inputs).forEach(input -> known.add(input.name()));
        for (Decision decision : decisions) {
            Set<String> uses = new LinkedHashSet<>();
            decision.inputs().forEach(column -> {
                if (known.contains(root(column.expression()))) {
                    uses.add(root(column.expression()));
                }
            });
            facts.put(decision.id(), uses);
        }
        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        xml.append("<definitions xmlns=\"https://www.omg.org/spec/DMN/20191111/MODEL/\" xmlns:dmndi=\"https://www.omg.org/spec/DMN/20191111/DMNDI/\"")
                .append(" xmlns:dc=\"http://www.omg.org/spec/DMN/20180521/DC/\" xmlns:di=\"http://www.omg.org/spec/DMN/20180521/DI/\"")
                .append(" xmlns:zeebe=\"http://camunda.org/schema/zeebe/1.0\" xmlns:modeler=\"http://camunda.org/schema/modeler/1.0\"")
                .append(" id=\"").append(esc(fileId)).append("\" name=\"").append(esc(title == null ? fileId : title)).append("\"")
                .append(" namespace=\"http://orchestration.platform/policies\" modeler:executionPlatform=\"Camunda Cloud\" modeler:executionPlatformVersion=\"8.6.0\">\n");
        for (Decision decision : decisions) {
            xml.append("  <decision id=\"").append(decision.id()).append("\" name=\"").append(esc(decision.name())).append("\">\n");
            if (decision.section() != null && !decision.section().isBlank()) {
                xml.append("    <description>Section ").append(esc(decision.section())).append(" of ").append(esc(reference == null ? title : reference)).append("</description>\n");
            }
            if (versionTag != null && !versionTag.isBlank()) {
                xml.append("    <extensionElements><zeebe:versionTag value=\"").append(esc(versionTag)).append("\" /></extensionElements>\n");
            }
            for (String other : required.get(decision.id())) {
                xml.append("    <informationRequirement id=\"req_").append(decision.id()).append("_").append(other).append("\"><requiredDecision href=\"#").append(other).append("\" /></informationRequirement>\n");
            }
            for (String fact : facts.get(decision.id())) {
                xml.append("    <informationRequirement id=\"req_").append(decision.id()).append("_in_").append(fact).append("\"><requiredInput href=\"#in_").append(fact).append("\" /></informationRequirement>\n");
            }
            xml.append("    <decisionTable id=\"").append(decision.id()).append("_table\" hitPolicy=\"").append(decision.hitPolicy() == null ? "FIRST" : decision.hitPolicy().toUpperCase()).append("\">\n");
            int column = 0;
            for (Column input : decision.inputs()) {
                column++;
                xml.append("      <input id=\"").append(decision.id()).append("_i").append(column).append("\" label=\"").append(esc(label(input))).append("\">")
                        .append("<inputExpression id=\"").append(decision.id()).append("_ie").append(column).append("\" typeRef=\"").append(type(input.type())).append("\">")
                        .append("<text>").append(esc(input.expression())).append("</text></inputExpression></input>\n");
            }
            column = 0;
            for (Column output : decision.outputs()) {
                column++;
                xml.append("      <output id=\"").append(decision.id()).append("_o").append(column).append("\" label=\"").append(esc(label(output))).append("\" name=\"")
                        .append(esc(output.name())).append("\" typeRef=\"").append(type(output.type())).append("\" />\n");
            }
            int number = 0;
            for (Rule rule : decision.rules()) {
                number++;
                String id = decision.id() + "_r" + number;
                xml.append("      <rule id=\"").append(id).append("\">\n");
                String annotation = annotation(rule);
                if (!annotation.isBlank()) {
                    xml.append("        <description>").append(esc(annotation)).append("</description>\n");
                }
                int entry = 0;
                for (String test : rule.when()) {
                    entry++;
                    // "-" means any value, which DMN writes as an empty cell
                    xml.append("        <inputEntry id=\"").append(id).append("_i").append(entry).append("\"><text>").append(esc(isAny(test) ? "" : test.trim())).append("</text></inputEntry>\n");
                }
                entry = 0;
                for (String value : rule.then()) {
                    entry++;
                    xml.append("        <outputEntry id=\"").append(id).append("_o").append(entry).append("\"><text>").append(esc(value == null ? "" : value.trim())).append("</text></outputEntry>\n");
                }
                xml.append("      </rule>\n");
            }
            xml.append("    </decisionTable>\n  </decision>\n");
        }
        for (Input input : inputs == null ? List.<Input>of() : inputs) {
            xml.append("  <inputData id=\"in_").append(input.name()).append("\" name=\"").append(esc(input.label() == null ? input.name() : input.label())).append("\" />\n");
        }
        diagram(xml, required, facts);
        xml.append("</definitions>\n");
        return xml.toString();
    }

    /** Layers: a table sits one row above the highest table it needs; facts sit below the lowest table that reads them */
    private void diagram(StringBuilder xml, Map<String, Set<String>> required, Map<String, Set<String>> facts) {
        final int width = 180;
        final int height = 80;
        final int gapX = 60;
        final int gapY = 90;
        Map<String, Integer> layer = new LinkedHashMap<>();
        for (int pass = 0; pass <= decisions.size(); pass++) {
            for (Decision decision : decisions) {
                int depth = 0;
                for (String other : required.get(decision.id())) {
                    depth = Math.max(depth, layer.getOrDefault(other, 0) + 1);
                }
                layer.put(decision.id(), depth);
            }
        }
        int top = layer.values().stream().mapToInt(Integer::intValue).max().orElse(0);
        // facts in the order the tables that read them stand, lowest row first, so their links cross as little as possible
        List<String> factOrder = new ArrayList<>();
        decisions.stream().sorted(java.util.Comparator.comparingInt((Decision d) -> layer.get(d.id())))
                .forEach(d -> facts.get(d.id()).stream().filter(f -> !factOrder.contains(f)).forEach(factOrder::add));
        (inputs == null ? List.<Input>of() : inputs).stream().map(Input::name).filter(f -> !factOrder.contains(f)).forEach(factOrder::add);
        Map<Integer, Integer> perRow = new LinkedHashMap<>();
        decisions.forEach(d -> perRow.merge(top - layer.get(d.id()), 1, Integer::sum));
        int factsWidth = factOrder.size() * 150 + Math.max(0, factOrder.size() - 1) * 30;
        int widest = Math.max(factsWidth, perRow.values().stream().mapToInt(n -> n * width + (n - 1) * gapX).max().orElse(width));
        Map<String, int[]> position = new LinkedHashMap<>();
        Map<Integer, Integer> used = new LinkedHashMap<>();
        for (Decision decision : decisions) {
            int row = top - layer.get(decision.id());
            int inRow = perRow.get(row);
            int slot = used.merge(row, 1, Integer::sum) - 1;
            // each row is centred on the widest one
            int left = 160 + (widest - (inRow * width + (inRow - 1) * gapX)) / 2;
            position.put(decision.id(), new int[] {left + slot * (width + gapX), 80 + row * (height + gapY)});
        }
        int factsY = 80 + (top + 1) * (height + gapY);
        int slot = 0;
        for (String fact : factOrder) {
            position.put("in_" + fact, new int[] {160 + (widest - factsWidth) / 2 + slot * (150 + 30), factsY});
            slot++;
        }
        xml.append("  <dmndi:DMNDI>\n    <dmndi:DMNDiagram id=\"diagram\">\n");
        for (Decision decision : decisions) {
            int[] at = position.get(decision.id());
            xml.append("      <dmndi:DMNShape id=\"shape_").append(decision.id()).append("\" dmnElementRef=\"").append(decision.id()).append("\"><dc:Bounds x=\"").append(at[0])
                    .append("\" y=\"").append(at[1]).append("\" width=\"").append(width).append("\" height=\"").append(height).append("\" /></dmndi:DMNShape>\n");
        }
        for (Input input : inputs == null ? List.<Input>of() : inputs) {
            int[] at = position.get("in_" + input.name());
            xml.append("      <dmndi:DMNShape id=\"shape_in_").append(input.name()).append("\" dmnElementRef=\"in_").append(input.name()).append("\"><dc:Bounds x=\"").append(at[0])
                    .append("\" y=\"").append(at[1]).append("\" width=\"150\" height=\"45\" /></dmndi:DMNShape>\n");
        }
        for (Decision decision : decisions) {
            int[] to = position.get(decision.id());
            for (String other : required.get(decision.id())) {
                int[] from = position.get(other);
                edge(xml, "req_" + decision.id() + "_" + other, from[0] + width / 2, from[1], to[0] + width / 2, to[1] + height);
            }
            for (String fact : facts.get(decision.id())) {
                int[] from = position.get("in_" + fact);
                edge(xml, "req_" + decision.id() + "_in_" + fact, from[0] + 75, from[1], to[0] + width / 2, to[1] + height);
            }
        }
        xml.append("    </dmndi:DMNDiagram>\n  </dmndi:DMNDI>\n");
    }

    private static void edge(StringBuilder xml, String ref, int fromX, int fromY, int toX, int toY) {
        xml.append("      <dmndi:DMNEdge id=\"edge_").append(ref).append("\" dmnElementRef=\"").append(ref).append("\"><di:waypoint x=\"").append(fromX).append("\" y=\"").append(fromY)
                .append("\" /><di:waypoint x=\"").append(toX).append("\" y=\"").append(toY).append("\" /></dmndi:DMNEdge>\n");
    }

    private static String annotation(Rule rule) {
        String clause = rule.clause() == null || rule.clause().isBlank() ? "" : "§" + rule.clause().trim();
        String note = rule.note() == null ? "" : rule.note().trim();
        return clause.isEmpty() ? note : note.isEmpty() ? clause : clause + " · " + note;
    }

    private static boolean isAny(String test) {
        return test == null || test.isBlank() || test.trim().equals("-");
    }

    private static String label(Column column) {
        return column.label() != null && !column.label().isBlank() ? column.label() : column.name() != null ? column.name() : column.expression();
    }

    private static String type(String type) {
        return type == null || type.isBlank() ? "string" : type;
    }

    private static String esc(String text) {
        return text == null ? "" : text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
