"""
Settlement repair agent (external worker, topic ``ai-settlement-repair``).

For a trade that failed to match, proposes what operations should do next and how confident
it is. The proposal is advisory: it appears on the ops task; a person decides. Without a model
configured, the suggestion comes from a deterministic playbook keyed on the break type.
"""

from __future__ import annotations

import logging
from typing import Any

from flowable_worker import FlowableWorker, ask_llm, llm_provider, parse_json

log = logging.getLogger("settlement-repair-agent")

PLAYBOOK: dict[str, tuple[str, float]] = {
    "UNMATCHED": ("No confirmation received. Chase the counterparty's confirmations desk; if the trade is "
                  "within two hours of cutoff, pre-advise the custodian so settlement is not held up.", 0.7),
    "AMOUNT_MISMATCH": ("Compare our notional with the counterparty confirmation. A difference below 0.01% is "
                        "usually rounding: propose accepting our amount and ask them to re-confirm. Larger "
                        "differences need the trader to confirm the economics.", 0.75),
    "MISSING_SSI": ("Standing settlement instructions could not be enriched automatically. Request SSIs from the "
                    "counterparty via the reference-data desk and hold the trade.", 0.7),
    "UNKNOWN_COUNTERPARTY": ("Counterparty is not in static data. Check for a recent rename or a new legal entity "
                             "under an existing client; if genuinely new, client service must set it up before "
                             "the trade can settle.", 0.65),
}


def playbook_suggestion(facts: dict[str, Any]) -> tuple[str, float]:
    status = str(facts.get("matchStatus") or "UNMATCHED")
    suggestion, confidence = PLAYBOOK.get(status, PLAYBOOK["UNMATCHED"])
    notional = float(facts.get("notional") or 0)
    details = str(facts.get("matchDetails") or "")
    if status == "AMOUNT_MISMATCH" and notional:
        # The mock and most real systems quote the two amounts in the details text; size the gap when we can
        digits = [int(p.replace(",", "")) for p in details.replace(" vs ", " ").split() if p.replace(",", "").isdigit()]
        if len(digits) >= 2:
            gap = abs(digits[0] - digits[1])
            if gap / max(notional, 1) < 0.0001:
                suggestion = (f"Confirmation differs by {gap:,} on {notional:,.0f} (under 0.01%): almost certainly "
                              f"rounding on the counterparty side. Propose accepting our amount and ask them to re-confirm.")
                confidence = 0.85
            else:
                suggestion = (f"Confirmation differs by {gap:,} on {notional:,.0f}: an economic difference, not rounding. "
                              f"Ask the trader to confirm the notional before contacting the counterparty.")
                confidence = 0.6
    hours = float(facts.get("hoursToCutoff") or 0)
    if hours and hours < 2:
        suggestion += " Cutoff is under two hours away: pre-advise the custodian now."
    return suggestion, confidence


def suggest(facts: dict[str, Any]) -> dict[str, Any]:
    suggestion, confidence = playbook_suggestion(facts)
    if llm_provider() != "none":
        prompt = (
            "A trade failed to match for settlement. Using only these facts, write a 2-3 sentence recommendation "
            "for the operations analyst working the break, and rate your confidence 0-1 that following it settles "
            "the trade today. Reply with JSON only: {\"suggestion\": \"...\", \"confidence\": 0.0}.\n\n"
            f"Trade: {facts.get('tradeId')} {facts.get('assetClass')} {facts.get('notional')} {facts.get('currency')}\n"
            f"Counterparty: {facts.get('counterparty')} (tier {facts.get('counterpartyTier')})\n"
            f"Break type: {facts.get('matchStatus')}\nMatching system says: {facts.get('matchDetails')}\n"
            f"Hours to settlement cutoff: {facts.get('hoursToCutoff')}\n"
            f"Playbook says: {suggestion}\n"
        )
        try:
            answer = parse_json(ask_llm("You are a senior settlements operations specialist. Be concrete and brief.", prompt) or "")
            suggestion = "[AI] " + str(answer.get("suggestion") or suggestion)
            confidence = min(confidence, float(answer.get("confidence") or confidence))
        except Exception as e:  # keep the playbook answer
            log.warning("LLM unavailable (%s); using playbook", e)
    return {"repairSuggestion": suggestion, "repairConfidence": round(float(confidence), 2)}


if __name__ == "__main__":
    FlowableWorker("ai-settlement-repair", suggest).run()
