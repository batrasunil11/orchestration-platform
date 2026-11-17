package com.orchestration.platform.engine.policies;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.orchestration.platform.engine.camunda.CamundaClient;
import com.orchestration.platform.engine.camunda.CamundaModelEngine;
import com.orchestration.platform.engine.port.ModelEngine;
import java.io.InputStream;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * The sample policies as test cases: the rules read from each document become one DMN file with several
 * linked tables, and every example in the sample must come out as expected when Camunda evaluates the
 * file. Runs the file as a draft, so nothing stays deployed. Skipped when no local Camunda answers.
 */
class SamplePoliciesOnCamundaIT {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    @ParameterizedTest
    @ValueSource(strings = {"booking-point-policy-v1", "booking-point-policy-v2", "leveraged-lending-policy-v1"})
    void everyExampleOfTheSampleComesOutAsExpected(String sample) throws Exception {
        CamundaClient camunda = new CamundaClient(MAPPER, System.getProperty("camunda.url", "http://localhost:8088"), "", "", "");
        boolean up;
        try {
            up = camunda.get("/topology").has("brokers");
        } catch (RuntimeException e) {
            up = false;
        }
        assumeTrue(up, "No Camunda running");
        PolicyRules rules;
        try (InputStream json = getClass().getResourceAsStream("/policies/samples/" + sample + ".rules.json")) {
            rules = MAPPER.readValue(json, PolicyRules.class);
        }
        assertThat(rules.problems()).isEmpty();
        assertThat(rules.decisions()).hasSizeGreaterThan(2);
        String dmn = rules.toDmn("samplePolicy", "sample v1");

        ModelEngine engine = new CamundaModelEngine(camunda);
        List<PolicyTests.Result> results = PolicyTests.run(engine, dmn, rules.tests());
        assertThat(results).isNotEmpty();
        assertThat(results).allSatisfy(result -> assertThat(result.passed()).as(result.name() + ": " + result.actual() + " " + result.error()).isTrue());
        // the last table really went through the others
        assertThat(results.get(results.size() - 1).matchedRules().keySet()).hasSizeGreaterThan(1);
    }
}
