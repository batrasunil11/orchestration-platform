package com.orchestration.platform.engine.decisions;

import java.io.StringReader;
import java.io.StringWriter;
import java.util.ArrayList;
import java.util.List;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Walks every decision table in a DMN file and rewrites input cells with {@link FeelUnaryTests}.
 * The analyst's file is never modified; the returned XML is what the engine receives.
 */
public final class DecisionTableTranslator {

    private DecisionTableTranslator() {
    }

    public record CellChange(String decisionId, int rule, String column, String from, String to) {
    }

    public record CellError(String decisionId, int rule, String column, String cell, String reason) {
    }

    public record Outcome(String xml, String decisionKey, String decisionName, List<CellChange> changes, List<CellError> errors) {
        public boolean ok() {
            return errors.isEmpty();
        }
    }

    public static Outcome translate(String dmnXml) {
        Document doc = parse(dmnXml);
        List<CellChange> changes = new ArrayList<>();
        List<CellError> errors = new ArrayList<>();
        String key = null;
        String name = null;

        for (Element decision : children(doc.getDocumentElement(), "decision")) {
            if (key == null) {
                key = decision.getAttribute("id");
                name = decision.getAttribute("name");
            }
            for (Element table : children(decision, "decisionTable")) {
                translateTable(decision.getAttribute("id"), table, changes, errors);
            }
        }
        return new Outcome(serialize(doc), key, name, changes, errors);
    }

    private static void translateTable(String decisionId, Element table, List<CellChange> changes, List<CellError> errors) {
        List<Element> inputs = children(table, "input");
        List<String> expressions = new ArrayList<>();
        List<String> labels = new ArrayList<>();
        for (Element input : inputs) {
            String expression = children(input, "inputExpression").stream()
                    .flatMap(ie -> children(ie, "text").stream())
                    .map(Node::getTextContent)
                    .findFirst()
                    .orElse("");
            expressions.add(expression);
            String label = input.getAttribute("label");
            labels.add(label.isEmpty() ? expression : label);
        }

        int ruleNumber = 0;
        for (Element rule : children(table, "rule")) {
            ruleNumber++;
            List<Element> entries = children(rule, "inputEntry");
            for (int i = 0; i < entries.size() && i < expressions.size(); i++) {
                Element text = children(entries.get(i), "text").stream().findFirst().orElse(null);
                if (text == null) {
                    continue;
                }
                String cell = text.getTextContent();
                try {
                    FeelUnaryTests.Result result = FeelUnaryTests.translate(expressions.get(i), cell);
                    if (result.translated()) {
                        text.setTextContent(result.text());
                        changes.add(new CellChange(decisionId, ruleNumber, labels.get(i), cell, result.text()));
                    }
                } catch (IllegalArgumentException e) {
                    errors.add(new CellError(decisionId, ruleNumber, labels.get(i), cell, e.getMessage()));
                }
            }
        }
    }

    private static List<Element> children(Element parent, String localName) {
        List<Element> result = new ArrayList<>();
        NodeList nodes = parent.getChildNodes();
        for (int i = 0; i < nodes.getLength(); i++) {
            Node node = nodes.item(i);
            if (node instanceof Element element && localName.equals(element.getLocalName())) {
                result.add(element);
            }
        }
        return result;
    }

    private static Document parse(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            DocumentBuilder builder = factory.newDocumentBuilder();
            return builder.parse(new InputSource(new StringReader(xml)));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable DMN file: " + e.getMessage(), e);
        }
    }

    private static String serialize(Document doc) {
        try {
            TransformerFactory factory = TransformerFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            Transformer transformer = factory.newTransformer();
            transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
            StringWriter out = new StringWriter();
            transformer.transform(new DOMSource(doc), new StreamResult(out));
            return out.toString();
        } catch (Exception e) {
            throw new IllegalStateException("Could not write DMN", e);
        }
    }
}
