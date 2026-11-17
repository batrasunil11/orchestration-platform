package com.orchestration.platform.engine.policies;

import com.orchestration.platform.engine.forms.FormService;
import com.orchestration.platform.engine.port.ModelEngine;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * What the policy workflow needs in place: the reader of documents, the process on the engine and the
 * two review forms. The process and forms are put there at startup; the engine and the form store keep
 * versions, so an unchanged file is not a new version.
 */
@Configuration
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class PolicySetup {

    private static final Logger log = LoggerFactory.getLogger(PolicySetup.class);

    /** {@code auto}: Claude when a key is in the environment, else the sample documents' checked-in rules */
    @Bean
    PolicyExtractor policyExtractor(ObjectMapper mapper,
                                    @Value("${platform.policies.extractor:auto}") String kind,
                                    @Value("${platform.policies.model:claude-opus-5-5}") String model,
                                    @Value("${platform.policies.base-url:}") String baseUrl) {
        boolean keyed = System.getenv("ANTHROPIC_API_KEY") != null || System.getenv("ANTHROPIC_AUTH_TOKEN") != null;
        boolean claude = kind.equalsIgnoreCase("claude") || (kind.equalsIgnoreCase("auto") && keyed);
        PolicyExtractor extractor = claude ? new ClaudePolicyExtractor(mapper, model, baseUrl) : new SamplePolicyExtractor(mapper);
        log.info("Policy documents are read by: {}", extractor.name());
        return extractor;
    }

    @Bean
    ApplicationRunner policyWorkflowOnTheEngine(ModelEngine engine, FormService forms, ObjectMapper mapper) {
        return (ApplicationArguments args) -> {
            try {
                ModelEngine.Deployment deployment = engine.deploy(Map.of("policy-to-rules.bpmn", resource("/policies/policy-to-rules.bpmn")));
                log.info("Policy workflow on the engine: {}", deployment.items());
            } catch (RuntimeException e) {
                // the engine may not be up yet; the catalogue still works, and starting a review says what is missing
                log.warn("The policy workflow could not be deployed: {}", e.getMessage());
            }
            for (String form : new String[] {"policy-maker-review", "policy-checker-review"}) {
                String json = resource("/policies/" + form + ".form.json");
                Object wanted = mapper.readValue(json, Map.class);
                Map<String, Object> current = forms.get(form).orElse(null);
                if (current != null) {
                    current.remove("version");
                }
                if (!Objects.equals(wanted, current)) {
                    forms.publish(json, "platform");
                }
            }
        };
    }

    private static String resource(String path) {
        try (InputStream in = PolicySetup.class.getResourceAsStream(path)) {
            return new String(Objects.requireNonNull(in, path).readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Could not read " + path, e);
        }
    }
}
