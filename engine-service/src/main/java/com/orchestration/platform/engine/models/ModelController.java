package com.orchestration.platform.engine.models;

import com.orchestration.platform.engine.decisions.DecisionService;
import com.orchestration.platform.engine.decisions.DecisionTableTranslator;
import com.orchestration.platform.engine.decisions.DecisionValidationException;
import com.orchestration.platform.engine.processes.ProcessModelService;
import com.orchestration.platform.engine.projects.ProjectContext;
import com.orchestration.platform.engine.registry.ModelInspector;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import com.orchestration.platform.engine.security.Permission;
import com.orchestration.platform.engine.security.PermissionService;
import org.flowable.dmn.api.DmnRepositoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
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
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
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
    private final RepositoryService processRepository;
    private final DmnRepositoryService decisionRepository;
    private final RuntimeService runtime;
    private final PermissionService permissions;

    public ModelController(DecisionService decisions, ProcessModelService processes, ModelRegistry registry,
                           RepositoryService processRepository, DmnRepositoryService decisionRepository, RuntimeService runtime,
                           PermissionService permissions) {
        this.decisions = decisions;
        this.processes = processes;
        this.registry = registry;
        this.processRepository = processRepository;
        this.decisionRepository = decisionRepository;
        this.runtime = runtime;
        this.permissions = permissions;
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
    public ModelVersion saveDraft(@RequestBody ModelUpload upload, @RequestHeader(value = "X-User", required = false) String user) {
        ModelInspector.Info info = ModelInspector.inspect(upload.xml());
        permissions.require(user, PermissionService.toEdit(info.type()));
        String fileName = upload.fileName() != null && !upload.fileName().isBlank()
                ? upload.fileName()
                : info.key() + switch (info.type()) {
                    case DMN -> ".dmn";
                    case FORM -> ".form.json";
                    case DASHBOARD -> ".dashboard.json";
                    default -> ".bpmn20.xml";
                };
        return registry.saveDraft(info.type(), info.key(), info.name(), fileName, upload.xml(), author(upload, user));
    }

    @DeleteMapping("/drafts/{id}")
    public ResponseEntity<Void> deleteDraft(@PathVariable String id, @RequestHeader(value = "X-User", required = false) String user) {
        registry.find(id).ifPresent(draft -> permissions.require(user, PermissionService.toEdit(draft.type())));
        return registry.deleteDraft(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /**
     * Deletes a model with all its versions and its draft, and removes its deployments from the engine.
     * A process that still has running cases is refused (409) unless {@code cascade} is set, which also
     * removes those cases and their history (used by the test scripts to clean up after themselves).
     */
    @DeleteMapping("/{type}/{key}")
    public ResponseEntity<Map<String, Object>> delete(@PathVariable ModelVersion.ModelType type, @PathVariable String key,
                                                      @RequestParam(defaultValue = "false") boolean cascade,
                                                      @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.DELETE_MODELS);
        if (type == ModelVersion.ModelType.BPMN && !cascade) {
            long running = runtime.createProcessInstanceQuery().processDefinitionKey(key).processInstanceTenantId(ProjectContext.current()).count();
            if (running > 0) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message",
                        "\"" + key + "\" has " + running + " running case(s); finish or cancel them first."));
            }
        }
        for (String id : registry.deploymentIds(type, key)) {
            switch (type) {
                case BPMN -> processRepository.deleteDeployment(id, cascade);
                case DMN -> decisionRepository.deleteDeployment(id);
                default -> { }
            }
        }
        int removed = registry.deleteAll(type, key);
        if (removed == 0) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(Map.of("deleted", removed));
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
    public DecisionService.Deployed deployDecision(@RequestBody ModelUpload upload, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_RULES);
        return decisions.deploy(upload.fileName(), upload.xml(), author(upload, user));
    }

    @PostMapping("/processes")
    public ModelVersion deployProcess(@RequestBody ModelUpload upload, @RequestHeader(value = "X-User", required = false) String user) {
        permissions.require(user, Permission.EDIT_PROCESSES);
        return processes.deploy(upload.fileName(), upload.xml(), author(upload, user));
    }

    /** The author recorded on a version: what the upload says, else the calling user */
    private static String author(ModelUpload upload, String user) {
        return upload.author() != null && !upload.author().isBlank() ? upload.author() : user;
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
