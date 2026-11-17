package com.orchestration.platform.engine.policies;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Reads a rules file (DMN) as what a reviewer wants to see: its tables with their columns and rules, the
 * clause each rule cites, and which tables and facts each table depends on. Also says what changed
 * between two files, table by table and rule by rule. The file itself stays the single source: this is
 * a view of it, made fresh every time.
 */
public final class DmnTables {

    private DmnTables() {
    }

    public record Column(String label, String expression, String type) {
    }

    /** {@code change}: null, or ADDED / CHANGED against the file compared with */
    public record Rule(int number, String clause, String note, List<String> when, List<String> then, String change) {
    }

    /** {@code requires}: ids of the tables whose answer this one reads; {@code reads}: the facts it reads */
    public record Table(String id, String name, String description, String hitPolicy, String versionTag, List<Column> inputs, List<Column> outputs,
                        List<Rule> rules, List<String> requires, List<String> reads, String change, List<Rule> removed) {
    }

    public record Fact(String id, String name) {
    }

    public record View(String id, String name, List<Table> tables, List<Fact> facts) {
    }

    public static View read(String xml) {
        Document document = parse(xml);
        Element root = document.getDocumentElement();
        List<Table> tables = new ArrayList<>();
        List<Fact> facts = new ArrayList<>();
        for (Element child : children(root)) {
            if (child.getLocalName().equals("decision")) {
                tables.add(table(child));
            } else if (child.getLocalName().equals("inputData")) {
                facts.add(new Fact(child.getAttribute("id"), child.getAttribute("name")));
            }
        }
        return new View(root.getAttribute("id"), root.getAttribute("name"), tables, facts);
    }

    /** The ids of the decisions in a file, without reading the rest */
    public static List<String> decisionIds(String xml) {
        return read(xml).tables().stream().map(Table::id).toList();
    }

    /**
     * The newer file with every difference from the older one marked: a table that is new, a rule that is
     * new or reads differently, and the rules that are gone. Rules are matched by the clause they cite,
     * and by position where they cite none.
     */
    public static View compare(String newerXml, String olderXml) {
        View newer = read(newerXml);
        Map<String, Table> before = new LinkedHashMap<>();
        read(olderXml).tables().forEach(table -> before.put(table.id(), table));
        List<Table> marked = new ArrayList<>();
        for (Table table : newer.tables()) {
            Table old = before.get(table.id());
            if (old == null) {
                marked.add(with(table, table.rules(), "ADDED", List.of()));
                continue;
            }
            Map<String, Rule> oldRules = new LinkedHashMap<>();
            old.rules().forEach(rule -> oldRules.put(key(rule), rule));
            List<Rule> rules = new ArrayList<>();
            boolean changed = !columns(table).equals(columns(old));
            for (Rule rule : table.rules()) {
                Rule was = oldRules.remove(key(rule));
                String change = was == null ? "ADDED" : was.when().equals(rule.when()) && was.then().equals(rule.then()) ? null : "CHANGED";
                changed |= change != null;
                rules.add(new Rule(rule.number(), rule.clause(), rule.note(), rule.when(), rule.then(), change));
            }
            List<Rule> removed = List.copyOf(oldRules.values());
            marked.add(with(table, rules, changed || !removed.isEmpty() ? "CHANGED" : null, removed));
        }
        return new View(newer.id(), newer.name(), marked, newer.facts());
    }

    private static Table with(Table table, List<Rule> rules, String change, List<Rule> removed) {
        return new Table(table.id(), table.name(), table.description(), table.hitPolicy(), table.versionTag(), table.inputs(), table.outputs(), rules,
                table.requires(), table.reads(), change, removed);
    }

    private static String key(Rule rule) {
        return rule.clause() != null && !rule.clause().isBlank() ? "§" + rule.clause() : "#" + rule.number();
    }

    private static List<String> columns(Table table) {
        List<String> columns = new ArrayList<>();
        table.inputs().forEach(column -> columns.add("in:" + column.expression()));
        table.outputs().forEach(column -> columns.add("out:" + column.expression()));
        return columns;
    }

    private static Table table(Element decision) {
        List<Column> inputs = new ArrayList<>();
        List<Column> outputs = new ArrayList<>();
        List<Rule> rules = new ArrayList<>();
        List<String> requires = new ArrayList<>();
        List<String> reads = new ArrayList<>();
        String description = null;
        String hitPolicy = "UNIQUE";
        String versionTag = null;
        for (Element child : children(decision)) {
            switch (child.getLocalName()) {
                case "description" -> description = child.getTextContent().trim();
                case "extensionElements" -> {
                    for (Element extension : children(child)) {
                        if (extension.getLocalName().equals("versionTag")) {
                            versionTag = extension.getAttribute("value");
                        }
                    }
                }
                case "informationRequirement" -> {
                    for (Element requirement : children(child)) {
                        String target = requirement.getAttribute("href").replaceFirst("^#", "");
                        (requirement.getLocalName().equals("requiredDecision") ? requires : reads).add(target);
                    }
                }
                case "decisionTable" -> {
                    if (!child.getAttribute("hitPolicy").isBlank()) {
                        hitPolicy = child.getAttribute("hitPolicy");
                    }
                    int number = 0;
                    for (Element part : children(child)) {
                        switch (part.getLocalName()) {
                            case "input" -> {
                                Element expression = first(part, "inputExpression");
                                String text = expression == null ? "" : text(first(expression, "text"));
                                inputs.add(new Column(part.getAttribute("label").isBlank() ? text : part.getAttribute("label"), text,
                                        expression == null ? "" : expression.getAttribute("typeRef")));
                            }
                            case "output" -> outputs.add(new Column(part.getAttribute("label").isBlank() ? part.getAttribute("name") : part.getAttribute("label"),
                                    part.getAttribute("name"), part.getAttribute("typeRef")));
                            case "rule" -> rules.add(rule(part, ++number));
                            default -> {
                            }
                        }
                    }
                }
                default -> {
                }
            }
        }
        return new Table(decision.getAttribute("id"), decision.getAttribute("name"), description, hitPolicy, versionTag, inputs, outputs, rules, requires, reads, null, List.of());
    }

    /** A rule's annotation reads "§3.1(a) · note": the clause it comes from, then anything the author added */
    private static Rule rule(Element rule, int number) {
        List<String> when = new ArrayList<>();
        List<String> then = new ArrayList<>();
        String annotation = "";
        for (Element part : children(rule)) {
            switch (part.getLocalName()) {
                case "description" -> annotation = part.getTextContent().trim();
                case "inputEntry" -> when.add(any(text(first(part, "text"))));
                case "outputEntry" -> then.add(text(first(part, "text")));
                default -> {
                }
            }
        }
        String clause = null;
        String note = annotation;
        if (annotation.startsWith("§")) {
            int split = annotation.indexOf(" · ");
            clause = (split < 0 ? annotation : annotation.substring(0, split)).substring(1).trim();
            note = split < 0 ? "" : annotation.substring(split + 3).trim();
        }
        return new Rule(number, clause, note.isBlank() ? null : note, when, then, null);
    }

    private static String any(String test) {
        return test.isBlank() ? "-" : test;
    }

    private static String text(Element element) {
        return element == null ? "" : Objects.toString(element.getTextContent(), "").trim();
    }

    private static Element first(Element parent, String name) {
        for (Element child : children(parent)) {
            if (child.getLocalName().equals(name)) {
                return child;
            }
        }
        return null;
    }

    private static List<Element> children(Element parent) {
        List<Element> elements = new ArrayList<>();
        NodeList nodes = parent.getChildNodes();
        for (int i = 0; i < nodes.getLength(); i++) {
            if (nodes.item(i).getNodeType() == Node.ELEMENT_NODE) {
                elements.add((Element) nodes.item(i));
            }
        }
        return elements;
    }

    private static Document parse(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            // a rules file is plain XML: no document type, no outside entities
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            return factory.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable rules file: " + e.getMessage(), e);
        }
    }
}
