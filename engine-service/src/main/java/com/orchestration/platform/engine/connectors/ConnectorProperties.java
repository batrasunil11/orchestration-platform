package com.orchestration.platform.engine.connectors;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where each connector sends its request. Defaults point at the mock systems served by this
 * application; in a real environment each URL points at the actual system.
 */
@ConfigurationProperties(prefix = "connectors")
public record ConnectorProperties(
        String baseUrl,
        String sanctionsUrl,
        String pepUrl,
        String adverseMediaUrl,
        String crmUrl,
        String tradingLimitsUrl,
        String tradeMatchingUrl,
        String settlementInstructionsUrl) {

    public ConnectorProperties {
        baseUrl = baseUrl == null ? "http://localhost:8080" : baseUrl;
        sanctionsUrl = orDefault(sanctionsUrl, baseUrl + "/mock/sanctions/screen");
        pepUrl = orDefault(pepUrl, baseUrl + "/mock/pep/check");
        adverseMediaUrl = orDefault(adverseMediaUrl, baseUrl + "/mock/adverse-media/search");
        crmUrl = orDefault(crmUrl, baseUrl + "/mock/crm/clients");
        tradingLimitsUrl = orDefault(tradingLimitsUrl, baseUrl + "/mock/limits");
        tradeMatchingUrl = orDefault(tradeMatchingUrl, baseUrl + "/mock/matching/match");
        settlementInstructionsUrl = orDefault(settlementInstructionsUrl, baseUrl + "/mock/ssi/lookup");
    }

    private static String orDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
