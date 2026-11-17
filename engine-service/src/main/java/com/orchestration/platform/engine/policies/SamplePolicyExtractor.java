package com.orchestration.platform.engine.policies;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import tools.jackson.databind.ObjectMapper;

/**
 * Answers the rules of the sample policy documents (usecases/policy-to-rules/policies) from the files
 * checked in next to this class, matched by the document's file name. It reads nothing from the PDF:
 * it exists so the workflow, the screens and the tests run without a language model.
 */
public class SamplePolicyExtractor implements PolicyExtractor {

    private final ObjectMapper mapper;

    public SamplePolicyExtractor(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public String name() {
        return "sample";
    }

    @Override
    public PolicyRules extract(Path document, String fileName, String guidance) {
        String base = fileName == null ? "" : fileName.replaceFirst("(?i)\\.pdf$", "").replaceAll("[^A-Za-z0-9-]", "");
        try (InputStream json = getClass().getResourceAsStream("/policies/samples/" + base + ".rules.json")) {
            if (json == null) {
                throw new ExtractionFailed("No language model is configured, and \"" + fileName + "\" is not one of the sample policies. "
                        + "Set ANTHROPIC_API_KEY (or platform.policies.extractor=claude) to read your own documents, "
                        + "or upload a sample from usecases/policy-to-rules/policies.");
            }
            return mapper.readValue(json, PolicyRules.class);
        } catch (IOException e) {
            throw new ExtractionFailed("Could not read the sample rules for " + fileName, e);
        }
    }
}
