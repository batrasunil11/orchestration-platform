package com.orchestration.platform.engine.connectors;

import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Connectors used by the trade settlement exception process. */
final class SettlementConnectors {

    private SettlementConnectors() {
    }

    @Component("tradeMatchingConnector")
    static class TradeMatching extends RestConnector {
        private final ConnectorProperties props;

        TradeMatching(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.tradeMatchingUrl();
        }

        public String label() {
            return "Match trade";
        }

        public List<String> reads() {
            return List.of("tradeId", "counterparty", "assetClass", "notional", "currency", "ssiRepaired");
        }

        public List<String> writes() {
            return List.of("matchStatus", "matchDetails", "counterpartyTier");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return pick(reply, "matchStatus", "matchDetails", "counterpartyTier");
        }
    }

    @Component("settlementInstructionsConnector")
    static class SettlementInstructions extends RestConnector {
        private final ConnectorProperties props;

        SettlementInstructions(RestClient rest, ConnectorProperties props) {
            super(rest);
            this.props = props;
        }

        protected String url() {
            return props.settlementInstructionsUrl();
        }

        public String label() {
            return "Look up settlement instructions";
        }

        public List<String> reads() {
            return List.of("counterparty", "currency", "assetClass");
        }

        public List<String> writes() {
            return List.of("ssiRepaired", "settlementInstructions");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return Map.of(
                    "ssiRepaired", Boolean.TRUE.equals(reply.get("found")),
                    "settlementInstructions", String.valueOf(reply.getOrDefault("instructions", "")));
        }
    }
}
