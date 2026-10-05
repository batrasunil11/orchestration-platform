package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.lookups.LookupController;
import com.orchestration.platform.engine.lookups.LookupDefinition;
import com.orchestration.platform.engine.lookups.LookupService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * Data sources end to end: the configured REST lookups call this service's own mock APIs (a plain array,
 * a dependent list with a parameter, an enveloped reply), a definition is tried before it is saved, and
 * a saved one is listed, searched and deleted.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:lookups-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class LookupsIT {

    @Autowired LookupController lookups;

    @Test
    void configuredRestLookupsCallTheMockApis() {
        List<LookupService.Entry> clients = lookups.search("crmClients", "alpen", null, null, 50, false, Map.of()).getBody();
        assertThat(clients).extracting(LookupService.Entry::value).containsExactly("CL-100002");
        assertThat(clients.get(0).label()).isEqualTo("Alpenbank AG");
        assertThat(clients.get(0).data()).containsEntry("country", "CH");

        // The dependent lookup takes its parameter from p.clientId
        List<LookupService.Entry> accounts = lookups.search("clientAccounts", null, null, null, 50, false, Map.of("p.clientId", "CL-100001")).getBody();
        assertThat(accounts).extracting(LookupService.Entry::value).containsExactly("ACC-1001-USD", "ACC-1001-EUR", "ACC-1001-SEC");
        assertThat(lookups.search("clientAccounts", null, null, null, 50, false, Map.of()).getBody()).isEmpty();
        assertThat(lookups.list().stream().filter(l -> l.name().equals("clientAccounts")).findFirst().orElseThrow().parameters()).containsExactly("clientId");

        // The enveloped reply is unwrapped at data.items; stored values resolve to their labels
        List<LookupService.Entry> issuers = lookups.search("issuers", "treasury", null, null, 50, false, Map.of()).getBody();
        assertThat(issuers).extracting(LookupService.Entry::label).containsExactly("United States Treasury", "United Kingdom Treasury");
        assertThat(lookups.search("issuers", null, null, List.of("ISS-SAP"), 50, false, Map.of()).getBody()).extracting(LookupService.Entry::label).containsExactly("SAP SE");
    }

    @Test
    void definitionsAreTriedSavedSearchedAndDeleted() {
        LookupDefinition people = new LookupDefinition("kycAnalysts", "KYC analysts", "People with the KYC analyst role", "rest", false, null,
                "{self}/mock/hr/people?role=KYC_ANALYST&q={q}", "GET", Map.of(), null, null, "userId", "displayName", null, 0, null);

        LookupService.Preview preview = lookups.preview(new LookupController.PreviewRequest(people, "", null, Map.of()));
        assertThat(preview.error()).isNull();
        assertThat(preview.keys()).contains("userId", "displayName", "role", "location");
        assertThat(preview.raw()).contains("Marco Bellini");
        assertThat(preview.entries()).extracting(LookupService.Entry::label).containsExactly("Marco Bellini");

        // A wrong items path says so instead of failing silently
        LookupDefinition wrongPath = new LookupDefinition("x", null, null, "rest", false, null, "{self}/mock/refdata/issuers?q={q}", null, null, null, "data.rows", null, null, null, 0, null);
        assertThat(lookups.preview(new LookupController.PreviewRequest(wrongPath, "", null, Map.of())).error()).contains("data.rows");

        lookups.save("kycAnalysts", people, null);
        assertThat(lookups.list()).anySatisfy(l -> {
            assertThat(l.name()).isEqualTo("kycAnalysts");
            assertThat(l.source()).isEqualTo("saved");
            assertThat(l.editable()).isTrue();
        });
        assertThat(lookups.search("kycAnalysts", "mar", null, null, 50, false, Map.of()).getBody()).extracting(LookupService.Entry::value).containsExactly("marco");
        assertThat(lookups.definition("kycAnalysts").getBody().labelField()).isEqualTo("displayName");

        assertThat(lookups.delete("kycAnalysts", null).getStatusCode().value()).isEqualTo(204);
        assertThat(lookups.search("kycAnalysts", null, null, null, 50, false, Map.of()).getStatusCode().value()).isEqualTo(404);
    }
}
