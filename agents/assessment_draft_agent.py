"""
Assessment draft agent (external worker, topic ``ai-draft-section``).

Drafts one criteria section of a credit assessment: a short narrative with [n] citation markers, the
evidence behind each marker (document, page, excerpt or data source), and a suggested rating A to E.
The process runs one copy of this per section ("repeat for each item"), so the agent writes its results
under names that carry the section: ``narrativeBusinessProfile``, ``ratingBusinessProfile`` (and ``ratingDraftBusinessProfile``,
the untouched suggestion), ``evidenceBusinessProfile``. The analyst then edits the narrative and confirms or overrides the rating.

Without a model configured, everything is deterministic and comes from the extracted passages, the
financial ratios and the sector outlook; with one (ANTHROPIC_API_KEY or OLLAMA_URL) the narrative is
rewritten by the model but the rating and the evidence stay as computed, so the numbers never drift.
Everything is synthetic.
"""

from __future__ import annotations

import logging
from typing import Any

from flowable_worker import FlowableWorker, ask_llm, llm_provider

log = logging.getLogger("assessment-draft-agent")

TOPIC = "ai-draft-section"
RATINGS = "ABCDE"


def _cap(section_id: str) -> str:
    return section_id[:1].upper() + section_id[1:]


def _rating(points: float) -> str:
    """100..0 -> A..E in five bands"""
    if points >= 85:
        return "A"
    if points >= 70:
        return "B"
    if points >= 55:
        return "C"
    if points >= 40:
        return "D"
    return "E"


def _passages(facts: dict[str, Any], *keywords: str) -> list[dict[str, Any]]:
    """Passages of the extracted documents mentioning any of the keywords (all of them when none is given)"""
    out: list[dict[str, Any]] = []
    for doc in facts.get("extractedDocuments") or []:
        for p in doc.get("passages") or []:
            text = str(p.get("text", ""))
            if not keywords or any(k in text.lower() for k in keywords):
                out.append({"document": doc.get("name") or p.get("document"), "page": p.get("page"), "text": text})
    return out


def draft_section(facts: dict[str, Any]) -> dict[str, Any]:
    section = facts.get("section") or {}
    sid = str(section.get("id") or "section")
    label = str(section.get("label") or sid)
    name = str(facts.get("legalName") or "The borrower")
    ratios = facts.get("ratios") or {}
    outlook = facts.get("outlook") or {}

    evidence: list[dict[str, Any]] = []

    def cite(source: str, page: Any, excerpt: str) -> str:
        # the page is text on the form's evidence table: a number for a document, a date for a data service, empty otherwise
        evidence.append({"n": len(evidence) + 1, "source": source, "page": str(page) if page is not None else "", "excerpt": excerpt})
        return f"[{len(evidence)}]"

    if sid == "businessProfile":
        hits = _passages(facts, "provider", "client", "operates", "countries")
        sentences = []
        for p in hits[:2]:
            sentences.append(f"{p['text']} {cite(p['document'], p['page'], p['text'])}")
        points = 72 if hits else 55
        narrative = f"{name} shows a sound business profile. " + " ".join(sentences) if sentences else f"Little is documented about {name}'s business profile; the analyst should describe market position and concentration."
    elif sid == "industryOutlook":
        score = float(outlook.get("score") or 55)
        marker = cite("Market data service", outlook.get("asOf"), f"Sector outlook {outlook.get('outlook', 'STABLE')} (score {int(score)}): {outlook.get('summary', '')}")
        narrative = f"The sector outlook is {str(outlook.get('outlook', 'stable')).lower()} {marker}. {outlook.get('summary', '')}"
        points = score
    elif sid == "financialStrength":
        margin = float(ratios.get("ebitdaMargin") or 0.1)
        growth = float(ratios.get("revenueGrowth") or 0.0)
        m1 = cite(str(ratios.get("source", "Financial data service")), None, f"EBITDA margin {margin:.1%}, revenue growth {growth:+.1%}")
        hits = _passages(facts, "revenue", "margin")
        extra = f" {hits[0]['text']} {cite(hits[0]['document'], hits[0]['page'], hits[0]['text'])}" if hits else ""
        narrative = f"Profitability is {'strong' if margin >= 0.2 else 'adequate' if margin >= 0.1 else 'thin'}: EBITDA margin of {margin:.1%} with revenue growth of {growth:+.1%} {m1}.{extra}"
        points = min(100, max(0, 40 + margin * 200 + growth * 100))
    elif sid == "cashFlowLeverage":
        lev = float(ratios.get("netDebtToEbitda") or 3.0)
        cover = float(ratios.get("interestCover") or 4.0)
        liq = float(ratios.get("currentRatio") or 1.2)
        m1 = cite(str(ratios.get("source", "Financial data service")), None, f"Net debt / EBITDA {lev:.1f}x, interest cover {cover:.1f}x, current ratio {liq:.1f}")
        hits = _passages(facts, "net debt", "covenant", "undrawn")
        extra = " ".join(f"{p['text']} {cite(p['document'], p['page'], p['text'])}" for p in hits[:2])
        narrative = f"Leverage of {lev:.1f}x net debt to EBITDA with interest cover of {cover:.1f}x {m1}. {extra}".strip()
        points = min(100, max(0, 110 - lev * 15 + min(cover, 10) * 2))
    elif sid == "managementGovernance":
        hits = _passages(facts, "management", "board", "independent")
        if hits:
            narrative = f"{hits[0]['text']} {cite(hits[0]['document'], hits[0]['page'], hits[0]['text'])}"
            points = 70
        else:
            narrative = "No governance information was found in the documents; the analyst should cover track record, succession and controls."
            points = 50
    else:  # facilityStructure
        amount = facts.get("requestedExposure") or facts.get("requestedAmount")
        tenor = facts.get("tenorMonths")
        facility = facts.get("facilityType") or "facility"
        m1 = cite("Request", None, f"{facility} of {amount} over {tenor} months")
        hits = _passages(facts, "covenant")
        extra = f" {hits[0]['text']} {cite(hits[0]['document'], hits[0]['page'], hits[0]['text'])}" if hits else ""
        narrative = f"A {str(facility).lower()} of {amount} with a {tenor}-month tenor is proposed {m1}.{extra} Security and covenant package to be confirmed by the analyst."
        points = 60 if tenor and float(tenor) > 60 else 68

    rating = _rating(points)
    if llm_provider() != "none":
        prompt = (
            f"Rewrite this credit assessment paragraph for the section '{label}' in a crisp, professional tone. "
            f"Keep every [n] citation marker exactly where it is and do not add facts.\n\n{narrative}"
        )
        rewritten = ask_llm("You are a credit analyst.", prompt)
        if rewritten and all(f"[{e['n']}]" in rewritten for e in evidence):
            narrative = rewritten.strip()

    suffix = _cap(sid)
    # the draft rating is kept apart so the review form can ask why when the analyst changes it
    return {f"narrative{suffix}": narrative, f"rating{suffix}": rating, f"ratingDraft{suffix}": rating, f"evidence{suffix}": evidence}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    FlowableWorker(TOPIC, draft_section, worker_id="assessment-draft-agent-1").run()
