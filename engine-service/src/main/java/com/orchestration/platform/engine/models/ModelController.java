package com.orchestration.platform.engine.models;

import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.decisions.DecisionTableTranslator;
import com.orchestration.platform.engine.decisions.DecisionValidationException;
import com.orchestration.platform.engine.processes.ProcessModelService;
import com.orchestration.platform.engine.registry.ModelInspector;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The platform's own model API. The UI talks to this, not to the engine's REST API directly, so
 * validation, translation and the registry always sit in the path.
 */
@RestController
@RequestMapping("/api/models")
public class ModelController {

    private final DecisionService decisions;
    private final ProcessModelService processes;
    private final ModelRegistry registry;

    public ModelController(DecisionService decisions, ProcessModelService processes, ModelRegistry registry) {
        this.decisions = decisions;
        this.processes = processes;
        this.registry = registry;
    }

    public record ModelUpload(String fileName, String xml, String author) {
    }

    public record DecisionTestRequest(String xml, List<DecisionService.TestCase> cases) {
    }

    @GetMapping
    public List<ModelVersion> list() {
        return registry.list();
    }

    @GetMapping("/{id}")
    public ModelVersion get(@PathVariable String id) {
        return registry.find(id).orElseThrow(() -> new NotFound("model " + id));
    }

    @GetMapping(value = "/{id}/source", produces = MediaType.APPLICATION_XML_VALUE)
    public String source(@PathVariable String id) {
        return registry.sourceXml(id).orElseThrow(() -> new NotFound("model " + id));
    }

    /** The author's latest deployed file for a model key. */
    @GetMapping(value = "/{type}/{key}/latest-source", produces = MediaType.APPLICATION_XML_VALUE)
    public String latestSource(@PathVariable ModelVersion.ModelType type, @PathVariable String key) {
        return registry.latestSourceXml(type, key).orElseThrow(() -> new NotFound(type + " " + key));
    }

    /**
     * What an editor should open: the draft if there is one, otherwise the latest deployed file.
     * Status NONE (not a 404) when the model has never been saved, so editors of new models stay quiet.
     */
    @GetMapping("/{type}/{key}/working-copy")
    public ModelRegistry.WorkingCopy workingCopy(@PathVariable ModelVersion.ModelType type, @PathVariable String key) {
        return registry.workingCopy(type, key).orElse(new ModelRegistry.WorkingCopy("NONE", 0, null));
    }

    /**
     * Saves a BPMN or DMN file as a draft without deploying it. The kind of model, its key and its
     * name are read from the file, so an analyst can upload a file made in another tool.
     */
    @PostMapping("/drafts")
    public ModelVersion saveDraft(@RequestBody ModelUpload upload) {
        ModelInspector.Info info = ModelInspector.inspect(upload.xml());
        String fileName = upload.fileName() != null && !upload.fileName().isBlank()
                ? upload.fileName()
                : info.key() + switch (info.type()) {
                    case DMN -> ".dmn";
                    case FORM -> ".form.json";
                    default -> ".bpmn20.xml";
                };
        return registry.saveDraft(info.type(), info.key(), info.name(), fileName, upload.xml(), upload.author());
    }

    @DeleteMapping("/drafts/{id}")
    public ResponseEntity<Void> deleteDraft(@PathVariable String id) {
        return registry.deleteDraft(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /** Which deployed processes can be started through a form, and with which form. */
    @GetMapping("/start-forms")
    public List<ProcessModelService.StartForm> startForms() {
        return processes.startForms();
    }

    @PostMapping("/decisions/validate")
    public Map<String, Object> validateDecision(@RequestBody ModelUpload upload) {
        DecisionTableTranslator.Outcome outcome = decisions.validate(upload.xml());
        return Map.of("ok", outcome.ok(), "key", String.valueOf(outcome.decisionKey()),
                "changes", outcome.changes(), "errors", outcome.errors());
    }

    @PostMapping("/decisions/test")
    public List<DecisionService.TestResult> testDecision(@RequestBody DecisionTestRequest request) {
        return decisions.test(request.xml(), request.cases());
    }

    @PostMapping("/decisions")
    public DecisionService.Deployed deployDecision(@RequestBody ModelUpload upload) {
        return decisions.deploy(upload.fileName(), upload.xml(), upload.author());
    }

    @PostMapping("/processes")
    public ModelVersion deployProcess(@RequestBody ModelUpload upload) {
        return processes.deploy(upload.fileName(), upload.xml(), upload.author());
    }

    // ---- error mapping -----------------------------------------------------------------------------

    static class NotFound extends RuntimeException {
        NotFound(String what) {
            super(what + " not found");
        }
    }

    @ExceptionHandler(NotFound.class)
    ResponseEntity<Map<String, Object>> notFound(NotFound e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
    }

    @ExceptionHandler(DecisionValidationException.class)
    ResponseEntity<Map<String, Object>> invalidDecision(DecisionValidationException e) {
        return ResponseEntity.badRequest().body(Map.of("message", e.getMessage(), "errors", e.getErrors()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String, Object>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
    }

    /** Deployment failures from the engine (for example an unparseable file) as 400 with the reason. */
    @ExceptionHandler(org.flowable.common.engine.api.FlowableException.class)
    ResponseEntity<Map<String, Object>> engineRejected(org.flowable.common.engine.api.FlowableException e) {
        return ResponseEntity.badRequest().body(Map.of("message", "The engine rejected the model: " + e.getMessage()));
    }
}
