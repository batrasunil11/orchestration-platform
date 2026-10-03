package com.orchestration.platform.engine.lookups;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.lookups.LookupService.Entry;
import com.orchestration.platform.engine.lookups.LookupService.Query;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

class LookupServiceTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** A store with nothing in it; the integration test covers saving */
    private static LookupStore emptyStore() {
        return new LookupStore(null, MAPPER) {
            @Override
            public List<LookupDefinition> all() {
                return List.of();
            }

            @Override
            public Optional<LookupDefinition> find(String name) {
                return Optional.empty();
            }
        };
    }

    private final LookupService service = new LookupService(new LookupProperties(List.of(
            new LookupDefinition("ratings", "Internal ratings", "AAA to D", "static", false,
                    List.of(new LookupDefinition.Value("AAA", "AAA – prime", null), new LookupDefinition.Value("BB", "BB – speculative", null)),
                    null, null, null, null, null, null, null, null, null, null))),
            emptyStore(), RestClient.create(), MAPPER, new DefaultListableBeanFactory().getBeanProvider(WebServerApplicationContext.class));

    @Test
    void listsBuiltInAndConfiguredLookups() {
        assertThat(service.list()).extracting(LookupDefinition.LookupInfo::name)
                .contains("countries", "currencies", "counterparties", "books", "legalEntities", "ratings");
        assertThat(service.list().stream().filter(l -> l.name().equals("books")).findFirst().orElseThrow().hierarchical()).isTrue();
        assertThat(service.list().stream().filter(l -> l.name().equals("countries")).findFirst().orElseThrow().editable()).isFalse();
        assertThat(service.list().stream().filter(l -> l.name().equals("ratings")).findFirst().orElseThrow().source()).isEqualTo("config");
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

    @Test
    void fillsUrlTemplatesAndFindsTheArrayInAReply() {
        Query q = new Query("north wind", "DESK-FI", 50, null, false, Map.of("clientId", "CL-1/2"));
        assertThat(LookupService.fill("http://crm/clients/{clientId}/accounts?q={q}&parent={parent}&x={unknown}", q))
                .isEqualTo("http://crm/clients/CL-1%2F2/accounts?q=north+wind&parent=DESK-FI&x=");
        assertThat(LookupService.itemsOf(MAPPER.readTree("[1,2]"), null).size()).isEqualTo(2);
        assertThat(LookupService.itemsOf(MAPPER.readTree("{\"data\":{\"items\":[{\"a\":1}],\"total\":1}}"), "data.items").size()).isEqualTo(1);
        assertThat(LookupService.itemsOf(MAPPER.readTree("{\"status\":\"OK\",\"results\":[{\"a\":1}]}"), null).size()).isEqualTo(1);
        assertThat(LookupService.itemsOf(MAPPER.readTree("{\"status\":\"OK\"}"), null)).isNull();
        assertThat(LookupService.env("Bearer {env:NO_SUCH_VARIABLE_XYZ}")).isEqualTo("Bearer ");
        LookupDefinition def = new LookupDefinition("x", null, null, "rest", false, null, "http://h/{clientId}?q={q}&c={currency}", null, null, null, null, null, null, null, null, null);
        assertThat(def.parameters()).containsExactly("clientId", "currency");
        assertThat(def.searchesRemotely()).isTrue();
    }

    @Test
    void refusesBadDefinitions() {
        assertThatThrownBy(() -> service.save(new LookupDefinition("countries", "x", null, "static", false, List.of(), null, null, null, null, null, null, null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("built-in");
        assertThatThrownBy(() -> service.save(new LookupDefinition("1bad", "x", null, "static", false, List.of(), null, null, null, null, null, null, null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("name");
        assertThatThrownBy(() -> service.save(new LookupDefinition("noUrl", "x", null, "rest", false, List.of(), null, null, null, null, null, null, null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("URL");
    }
}
