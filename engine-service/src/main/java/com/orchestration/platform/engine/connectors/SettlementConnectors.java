package com.orchestration.platform.engine.connectors;

import java.util.Map;
import org.flowable.engine.delegate.DelegateExecution;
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

        protected Map<String, Object> request(DelegateExecution execution) {
            return vars(execution, "tradeId", "counterparty", "assetClass", "notional", "currency", "ssiRepaired");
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

        protected Map<String, Object> request(DelegateExecution execution) {
            return vars(execution, "counterparty", "currency", "assetClass");
        }

        protected Map<String, Object> response(Map<String, Object> reply) {
            return Map.of(
                    "ssiRepaired", Boolean.TRUE.equals(reply.get("found")),
                    "settlementInstructions", String.valueOf(reply.getOrDefault("instructions", "")));
        }
    }
}
