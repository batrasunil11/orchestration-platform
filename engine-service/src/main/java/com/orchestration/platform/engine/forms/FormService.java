package com.orchestration.platform.engine.forms;

import com.orchestration.platform.engine.registry.ModelInspector;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/**
 * Forms are JSON Schema definitions ({ key, title, processKey?, context, schema, uiSchema }) versioned
 * in the registry like models. Publishing a form makes it the one the inbox and start screens use;
 * drafts go through the same draft endpoint as processes and rules tables.
 */
@Service
public class FormService {

    private final ModelRegistry registry;
    private final ObjectMapper mapper;

    public FormService(ModelRegistry registry, ObjectMapper mapper) {
        this.registry = registry;
        this.mapper = mapper;
    }

    /** The newest published version of every form, with its definition and version number. */
    public List<Map<String, Object>> list() {
        return registry.latestDeployed(ModelVersion.ModelType.FORM).stream()
                .map(v -> registry.sourceXml(v.id()).map(json -> withVersion(parse(json), v.version())).orElse(null))
                .filter(f -> f != null)
                .toList();
    }

    public Optional<Map<String, Object>> get(String key) {
        return registry.latestSourceXml(ModelVersion.ModelType.FORM, key).map(this::parse);
    }

    public ModelVersion publish(String json, String author) {
        ModelInspector.Info info = ModelInspector.inspect(json);
        if (info.type() != ModelVersion.ModelType.FORM) {
            throw new IllegalArgumentException("Not a form definition");
        }
        // Store it normalised so every version reads the same way
        String normalised;
        try {
            normalised = mapper.writeValueAsString(parse(json));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable form definition: " + e.getMessage(), e);
        }
        return registry.record(ModelVersion.ModelType.FORM, info.key(), info.name(), info.key() + ".form.json",
                normalised, normalised, null, author);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parse(String json) {
        try {
            return mapper.readValue(json, LinkedHashMap.class);
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a readable form definition: " + e.getMessage(), e);
        }
    }

    private static Map<String, Object> withVersion(Map<String, Object> form, int version) {
        form.put("version", version);
        return form;
    }
}
