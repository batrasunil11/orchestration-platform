package com.orchestration.platform.engine.connectors;

import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Connectors used by the KYC review and onboarding processes. Bean names match the models. */
final class KycConnectors {

    private KycConnectors() {
    }

    @Component("sanctionsScreeningConnector")
    static class SanctionsScreening extends RestConnector {
        private final ConnectorProperties props;

        SanctionsScreening(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.sanctionsUrl();
        }

        public String label() {
            return "Sanctions screening";
        }

        public List<String> reads() {
            return List.of("legalName", "countryOfIncorporation", "principalOwner");
        }

        public List<String> writes() {
            return List.of("sanctionsHit", "sanctionsMatches");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return Map.of(
                    "sanctionsHit", Boolean.TRUE.equals(reply.get("hit")),
                    "sanctionsMatches", String.join("; ", asStrings(reply.get("matches"))));
        }
    }

    @Component("pepCheckConnector")
    static class PepCheck extends RestConnector {
        private final ConnectorProperties props;

        PepCheck(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.pepUrl();
        }

        public String label() {
            return "PEP check";
        }

        public List<String> reads() {
            return List.of("legalName", "principalOwner");
        }

        public List<String> writes() {
            return List.of("pepHit", "pepDetails");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return Map.of(
                    "pepHit", Boolean.TRUE.equals(reply.get("hit")),
                    "pepDetails", String.valueOf(reply.getOrDefault("details", "")));
        }
    }

    @Component("adverseMediaConnector")
    static class AdverseMedia extends RestConnector {
        private final ConnectorProperties props;

        AdverseMedia(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.adverseMediaUrl();
        }

        public String label() {
            return "Adverse media search";
        }

        public List<String> reads() {
            return List.of("legalName");
        }

        public List<String> writes() {
            return List.of("adverseMediaScore", "adverseMediaHeadlines");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return Map.of(
                    "adverseMediaScore", ((Number) reply.getOrDefault("score", 0)).intValue(),
                    "adverseMediaHeadlines", String.join("; ", asStrings(reply.get("headlines"))));
        }
    }

    @Component("crmConnector")
    static class Crm extends RestConnector {
        private final ConnectorProperties props;

        Crm(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.crmUrl();
        }

        public String label() {
            return "Create client in CRM";
        }

        public List<String> reads() {
            return List.of("legalName", "countryOfIncorporation", "entityType", "caseReference", "riskRating");
        }

        public List<String> writes() {
            return List.of("clientId");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return pick(reply, "clientId");
        }
    }

    @Component("tradingLimitsConnector")
    static class TradingLimits extends RestConnector {
        private final ConnectorProperties props;

        TradingLimits(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.tradingLimitsUrl();
        }

        public String label() {
            return "Set up trading limits";
        }

        public List<String> reads() {
            return List.of("clientId", "expectedAnnualVolume", "riskRating");
        }

        public List<String> writes() {
            return List.of("limitId", "approvedLimit");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return pick(reply, "limitId", "approvedLimit");
        }
    }

    @SuppressWarnings("unchecked")
    private static List<String> asStrings(Object value) {
        return value instanceof List<?> list ? (List<String>) list : List.of();
    }
}
