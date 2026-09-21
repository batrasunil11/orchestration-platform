package com.orchestration.platform.engine.decisions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class FeelUnaryTestsTest {

    @ParameterizedTest
    @ValueSource(strings = {"", "  ", "-", ">= 50000000", "< 10000000", "\"AAA\"", "42", "true", "${custom == 1}", "#{x > 2}"})
    void passesThroughWhatFlowableUnderstandsNatively(String cell) {
        FeelUnaryTests.Result result = FeelUnaryTests.translate("amount", cell);
        assertThat(result.translated()).isFalse();
        assertThat(result.text()).isEqualTo(cell);
    }

    @Test
    void translatesAListOfStringsToAnOrExpression() {
        assertThat(FeelUnaryTests.translate("internalRating", "\"BB\",\"B\",\"CCC\"").text())
                .isEqualTo("${internalRating == \"BB\" || internalRating == \"B\" || internalRating == \"CCC\"}");
    }

    @Test
    void translatesAListOfNumbers() {
        assertThat(FeelUnaryTests.translate("tier", "1, 2, 3").text())
                .isEqualTo("${tier == 1 || tier == 2 || tier == 3}");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "[10000000..50000000) | ${(amount >= 10000000 && amount < 50000000)}",
            "[1..5]               | ${(amount >= 1 && amount <= 5)}",
            "(1..5)               | ${(amount > 1 && amount < 5)}",
            "]1..5[               | ${(amount > 1 && amount < 5)}",
            "[-5..5]              | ${(amount >= -5 && amount <= 5)}",
            "[0.5..1.5]           | ${(amount >= 0.5 && amount <= 1.5)}"
    })
    void translatesRanges(String cell, String expected) {
        assertThat(FeelUnaryTests.translate("amount", cell).text()).isEqualTo(expected);
    }

    @Test
    void translatesMixedListsAndRanges() {
        assertThat(FeelUnaryTests.translate("amount", "< 100, [200..300], > 1000").text())
                .isEqualTo("${amount < 100 || (amount >= 200 && amount <= 300) || amount > 1000}");
    }

    @Test
    void translatesNegation() {
        assertThat(FeelUnaryTests.translate("country", "not(\"CA\",\"US\")").text())
                .isEqualTo("${!(country == \"CA\" || country == \"US\")}");
    }

    @Test
    void translatesComparisonAgainstAnotherVariable() {
        assertThat(FeelUnaryTests.translate("exposure", "> approvedLimit").text())
                .isEqualTo("${exposure > approvedLimit}");
        assertThat(FeelUnaryTests.translate("exposure", "> client.limit").text())
                .isEqualTo("${exposure > client.limit}");
    }

    @Test
    void treatsAVariableOnItsOwnAsEquality() {
        assertThat(FeelUnaryTests.translate("bookingCountry", "riskCountry").text())
                .isEqualTo("${bookingCountry == riskCountry}");
    }

    @Test
    void wrapsCompoundInputExpressions() {
        assertThat(FeelUnaryTests.translate("amount / 1000", "[1..5]").text())
                .isEqualTo("${((amount / 1000) >= 1 && (amount / 1000) <= 5)}");
    }

    @Test
    void keepsCommasInsideStrings() {
        assertThat(FeelUnaryTests.translate("name", "\"Smith, John\",\"Doe\"").text())
                .isEqualTo("${name == \"Smith, John\" || name == \"Doe\"}");
    }

    @ParameterizedTest
    @ValueSource(strings = {"[1..", "1..5", "date(\"2026-01-01\")", ">= ", "\"unterminated", "1,,2", "not(1"})
    void rejectsWhatItCannotRead(String cell) {
        assertThatThrownBy(() -> FeelUnaryTests.translate("x", cell))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Cannot read");
    }
}
