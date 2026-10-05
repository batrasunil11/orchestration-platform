package com.orchestration.platform.engine.processes;

import com.orchestration.platform.engine.projects.ProjectContext;
import com.orchestration.platform.engine.registry.ModelInspector;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.io.StringReader;
import java.util.List;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.repository.Deployment;
import org.springframework.stereotype.Service;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/** Deploys BPMN files and records each version in the registry. */
@Service
public class ProcessModelService {

    private final RepositoryService repositoryService;
    private final ModelRegistry registry;

    public ProcessModelService(RepositoryService repositoryService, ModelRegistry registry) {
        this.repositoryService = repositoryService;
        this.registry = registry;
    }

    public ModelVersion deploy(String fileName, String xml, String author) {
        Element process = firstExecutableProcess(xml);
        String resourceName = fileName.endsWith(".bpmn20.xml") || fileName.endsWith(".bpmn") ? fileName : fileName + ".bpmn20.xml";
        // The project is the tenant: cases started from this version carry it, and the inbox filters by it
        Deployment deployment = repositoryService.createDeployment()
                .name(fileName)
                .tenantId(ProjectContext.current())
                .addString(resourceName, xml)
                .deploy();
        return registry.record(ModelVersion.ModelType.BPMN, process.getAttribute("id"), process.getAttribute("name"),
                fileName, xml, xml, deployment.getId(), author);
    }

    private static Element firstExecutableProcess(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            NodeList processes = factory.newDocumentBuilder()
                    .parse(new InputSource(new StringReader(xml)))
                    .getElementsByTagNameNS("*", "process");
            Element fallback = null;
            for (int i = 0; i < processes.getLength(); i++) {
                Element process = (Element) processes.item(i);
                if (!"false".equals(process.getAttribute("isExecutable"))) {
                    return process;
                }
                fallback = fallback == null ? process : fallback;
            }
            if (fallback == null) {
                throw new IllegalArgumentException("The file contains no process");
            }
            return fallback;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable BPMN file: " + e.getMessage(), e);
        }
    }

    public List<ModelVersion> list() {
        return registry.list();
    }

    /** A deployed process that people can start through a form. */
    public record StartForm(String processKey, String processName, String formKey) {
    }

    /** Start forms of the newest deployed version of every process, read from the start events. */
    public List<StartForm> startForms() {
        return registry.latestDeployed(ModelVersion.ModelType.BPMN).stream()
                .map(v -> registry.sourceXml(v.id()).map(xml -> new StartForm(v.key(), v.name(), startFormKey(xml))).orElse(null))
                .filter(s -> s != null && s.formKey() != null)
                .toList();
    }

    private static String startFormKey(String xml) {
        try {
            NodeList starts = ModelInspector.parse(xml).getElementsByTagNameNS("*", "startEvent");
            for (int i = 0; i < starts.getLength(); i++) {
                Element start = (Element) starts.item(i);
                String formKey = start.getAttributeNS("http://flowable.org/bpmn", "formKey");
                if (formKey != null && !formKey.isBlank()) {
                    return formKey;
                }
            }
            return null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
