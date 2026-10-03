package com.orchestration.platform.engine.lookups;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.lookups.LookupService.Entry;
import com.orchestration.platform.engine.lookups.LookupService.Query;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

class LookupServiceTest {

    private final LookupService service = new LookupService(new LookupProperties(List.of(
            new LookupProperties.LookupConfig("ratings", "Internal ratings", "AAA to D", null, null, null, null,
                    List.of(new LookupProperties.Value("AAA", "AAA – prime", null), new LookupProperties.Value("BB", "BB – speculative", null))))),
            RestClient.create());

    @Test
    void listsBuiltInAndConfiguredLookups() {
        assertThat(service.list()).extracting(LookupService.LookupInfo::name)
                .contains("countries", "currencies", "counterparties", "books", "legalEntities", "ratings");
        assertThat(service.list().stream().filter(l -> l.name().equals("books")).findFirst().orElseThrow().hierarchical()).isTrue();
    }

    @Test
    void searchesByTextWithPrefixMatchesFirst() {
        List<Entry> hits = service.search("countries", new Query("ge", null, 50, null)).orElseThrow();
        assertThat(hits).isNotEmpty();
        assertThat(hits.get(0).value()).isEqualTo("DE"); // "Germany" starts with the text
        assertThat(hits).extracting(Entry::value).contains("AR"); // "Argentina" contains it
        assertThat(service.search("currencies", new Query("usd", null, 50, null)).orElseThrow()).extracting(Entry::value).containsExactly("USD");
        assertThat(service.search("nope", new Query("x", null, 50, null))).isEmpty();
    }

    @Test
    void hierarchiesGiveRootsThenChildren() {
        List<Entry> roots = service.search("books", new Query(null, null, 50, null)).orElseThrow();
        assertThat(roots).extracting(Entry::value).containsExactly("DESK-EQ", "DESK-FI", "DESK-FX", "DESK-TRSY");
        List<Entry> children = service.search("books", new Query(null, "DESK-FI", 50, null)).orElseThrow();
        assertThat(children).extracting(Entry::value).contains("FI-GOVT", "FI-CREDIT-IG");
        assertThat(children).allMatch(e -> "DESK-FI".equals(e.parent()));
        assertThat(service.search("books", new Query(null, null, 500, null, true)).orElseThrow()).hasSizeGreaterThan(roots.size() + children.size());
    }

    @Test
    void resolvesStoredValuesAndCarriesExtraData() {
        List<Entry> some = service.search("counterparties", new Query(null, null, 50, List.of("CP-1002", "CP-1005"))).orElseThrow();
        assertThat(some).extracting(Entry::label).containsExactly("Alpenbank AG", "Lion City Securities Pte");
        assertThat(some.get(0).data()).containsEntry("country", "CH");
        assertThat(service.search("ratings", new Query("prime", null, 50, null)).orElseThrow()).extracting(Entry::value).containsExactly("AAA");
    }
}
