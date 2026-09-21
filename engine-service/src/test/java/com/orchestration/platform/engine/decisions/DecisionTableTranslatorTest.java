package com.orchestration.platform.engine.decisions;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class DecisionTableTranslatorTest {

    private static final Path APPROVAL_TABLE =
            Path.of("../usecases/credit-approval-routing/dmn/approval-authority.dmn");

    @Test
    void translatesOnlyTheCellsThatNeedIt() throws IOException {
        String xml = Files.readString(APPROVAL_TABLE, StandardCharsets.UTF_8);

        DecisionTableTranslator.Outcome outcome = DecisionTableTranslator.translate(xml);

        assertThat(outcome.ok()).isTrue();
        assertThat(outcome.decisionKey()).isEqualTo("approvalAuthority");
        assertThat(outcome.decisionName()).isEqualTo("Approval Authority");
        assertThat(outcome.changes())
                .extracting(DecisionTableTranslator.CellChange::from)
                .containsExactly("\"BB\",\"B\",\"CCC\"", "[10000000..50000000)", "\"AAA\",\"AA\",\"A\",\"BBB\"",
                        "\"AAA\",\"AA\",\"A\",\"BBB\"");
        assertThat(outcome.changes().get(0).rule()).isEqualTo(2);
        assertThat(outcome.changes().get(0).column()).isEqualTo("Internal rating");
        assertThat(outcome.changes().get(1).to()).isEqualTo("${(exposureAmount >= 10000000 && exposureAmount < 50000000)}");
        assertThat(outcome.xml())
                .contains("${internalRating == \"BB\" || internalRating == \"B\" || internalRating == \"CCC\"}")
                .contains("${(exposureAmount &gt;= 10000000 &amp;&amp; exposureAmount &lt; 50000000)}")
                .contains("&gt;= 50000000"); // native comparison left alone
    }

    @Test
    void reportsEveryUnreadableCellWithItsLocation() {
        String xml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="t">
                  <decision id="broken" name="Broken">
                    <decisionTable id="t" hitPolicy="FIRST">
                      <input id="i1" label="Amount"><inputExpression id="e1" typeRef="number"><text>amount</text></inputExpression></input>
                      <input id="i2" label="When"><inputExpression id="e2" typeRef="date"><text>when</text></inputExpression></input>
                      <output id="o1" name="out" typeRef="string"/>
                      <rule id="r1"><inputEntry id="a"><text>[1..</text></inputEntry><inputEntry id="b"><text>date("2026-01-01")</text></inputEntry><outputEntry id="c"><text>"x"</text></outputEntry></rule>
                      <rule id="r2"><inputEntry id="d"><text>&gt; 5</text></inputEntry><inputEntry id="e"><text>-</text></inputEntry><outputEntry id="f"><text>"y"</text></outputEntry></rule>
                    </decisionTable>
                  </decision>
                </definitions>
                """;

        DecisionTableTranslator.Outcome outcome = DecisionTableTranslator.translate(xml);

        assertThat(outcome.ok()).isFalse();
        assertThat(outcome.errors()).hasSize(2);
        assertThat(outcome.errors().get(0).rule()).isEqualTo(1);
        assertThat(outcome.errors().get(0).column()).isEqualTo("Amount");
        assertThat(outcome.errors().get(1).column()).isEqualTo("When");
        assertThat(outcome.errors().get(1).reason()).contains("not supported");
    }
}
