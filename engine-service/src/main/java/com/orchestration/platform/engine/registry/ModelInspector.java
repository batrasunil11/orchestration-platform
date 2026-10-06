package com.orchestration.platform.engine.registry;

import java.io.StringReader;
import java.util.Map;
import javax.xml.XMLConstants;
import tools.jackson.databind.json.JsonMapper;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/** Works out what an uploaded file is (BPMN, DMN, a JSON form or dashboard settings) and which model key and name it carries. */
public final class ModelInspector {

    public record Info(ModelVersion.ModelType type, String key, String name) {
    }

    private ModelInspector() {
    }

    /**
     * JSON models: a form definition { "key", "title", "schema", ... } or a dashboard's settings
     * { "kind": "dashboard", "processKey", ... } (keyed by the process they describe).
     */
    @SuppressWarnings("unchecked")
    private static Info inspectForm(String json) {
        Map<String, Object> form;
        try {
            form = JsonMapper.builder().build().readValue(json, Map.class);
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable form definition: " + e.getMessage(), e);
        }
        if ("dashboard".equals(form.get("kind"))) {
            if (!(form.get("processKey") instanceof String processKey) || processKey.isBlank()) {
                throw new IllegalArgumentException("The dashboard settings have no \"processKey\"");
            }
            Object title = form.get("title");
            return new Info(ModelVersion.ModelType.DASHBOARD, processKey, title instanceof String t && !t.isBlank() ? t : "Dashboard of " + processKey);
        }
        Object key = form.get("key");
        Object title = form.get("title");
        if (!(key instanceof String k) || k.isBlank()) {
            throw new IllegalArgumentException("The form definition has no \"key\"");
        }
        if (!(form.get("schema") instanceof Map<?, ?>)) {
            throw new IllegalArgumentException("The form definition has no \"schema\" object");
        }
        return new Info(ModelVersion.ModelType.FORM, k, title instanceof String t ? t : k);
    }

    public static Info inspect(String text) {
        if (text != null && text.stripLeading().startsWith("{")) {
            return inspectForm(text);
        }
        Document doc = parse(text);
        Element root = doc.getDocumentElement();
        String ns = root.getNamespaceURI() == null ? "" : root.getNamespaceURI();
        if (!"definitions".equals(root.getLocalName())) {
            throw new IllegalArgumentException("Not a BPMN, DMN or form file: the root element is <" + root.getTagName() + ">");
        }
        if (ns.contains("BPMN")) {
            Element process = firstExecutable(doc.getElementsByTagNameNS("*", "process"));
            if (process == null) {
                throw new IllegalArgumentException("The BPMN file contains no process");
            }
            return new Info(ModelVersion.ModelType.BPMN, require(process, "id"), process.getAttribute("name"));
        }
        if (ns.contains("DMN")) {
            NodeList decisions = doc.getElementsByTagNameNS("*", "decision");
            if (decisions.getLength() == 0) {
                throw new IllegalArgumentException("The DMN file contains no decision");
            }
            Element decision = (Element) decisions.item(0);
            return new Info(ModelVersion.ModelType.DMN, require(decision, "id"), decision.getAttribute("name"));
        }
        throw new IllegalArgumentException("Not a BPMN or DMN file (namespace " + ns + ")");
    }

    private static Element firstExecutable(NodeList processes) {
        Element fallback = null;
        for (int i = 0; i < processes.getLength(); i++) {
            Element process = (Element) processes.item(i);
            if (!"false".equals(process.getAttribute("isExecutable"))) {
                return process;
            }
            fallback = fallback == null ? process : fallback;
        }
        return fallback;
    }

    private static String require(Element element, String attribute) {
        String value = element.getAttribute(attribute);
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("<" + element.getLocalName() + "> has no " + attribute);
        }
        return value;
    }

    public static Document parse(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            return factory.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable XML file: " + e.getMessage(), e);
        }
    }
}
