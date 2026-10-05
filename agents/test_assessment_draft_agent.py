import unittest

from assessment_draft_agent import draft_section

FACTS = {
    "legalName": "Thames Asset Management Ltd",
    "requestedExposure": 3000000, "tenorMonths": 36, "facilityType": "TERM",
    "ratios": {"netDebtToEbitda": 0.8, "interestCover": 18.0, "currentRatio": 2.1, "revenueGrowth": 0.07, "ebitdaMargin": 0.31, "source": "Financial data service"},
    "outlook": {"outlook": "STABLE", "score": 65, "summary": "Capital ratios remain comfortable.", "asOf": "2026-09-30"},
    "extractedDocuments": [{"name": "Annual accounts 2025.pdf", "pages": 47, "passages": [
        {"page": 4, "text": "Thames is a leading provider in its home market; the top ten clients account for 31% of revenue."},
        {"page": 13, "text": "Revenue grew 7% to 412m; EBITDA margin improved to 14.2%."},
        {"page": 28, "text": "Net debt stood at 2.6x EBITDA at year end; the revolving facility was undrawn."},
        {"page": 32, "text": "Covenants were met with headroom of at least 25% on every test date."}]}],
}


class AssessmentDraftAgentTest(unittest.TestCase):
    def test_each_section_gets_a_narrative_a_rating_and_matching_evidence(self):
        for sid in ["businessProfile", "industryOutlook", "financialStrength", "cashFlowLeverage", "managementGovernance", "facilityStructure"]:
            out = draft_section({**FACTS, "section": {"id": sid, "label": sid}})
            suffix = sid[:1].upper() + sid[1:]
            narrative, rating, evidence = out[f"narrative{suffix}"], out[f"rating{suffix}"], out[f"evidence{suffix}"]
            self.assertIn(rating, "ABCDE", sid)
            self.assertTrue(narrative, sid)
            for e in evidence:
                self.assertIn(f"[{e['n']}]", narrative, f"{sid}: marker {e['n']} missing from the narrative")

    def test_strong_ratios_rate_well_and_weak_ones_poorly(self):
        strong = draft_section({**FACTS, "section": {"id": "cashFlowLeverage"}})["ratingCashFlowLeverage"]
        weak_facts = {**FACTS, "ratios": {**FACTS["ratios"], "netDebtToEbitda": 6.2, "interestCover": 1.4}}
        weak = draft_section({**weak_facts, "section": {"id": "cashFlowLeverage"}})["ratingCashFlowLeverage"]
        self.assertEqual(strong, "A")
        self.assertIn(weak, "DE")

    def test_missing_documents_still_produce_a_draft(self):
        out = draft_section({"section": {"id": "managementGovernance"}})
        self.assertIn("analyst should cover", out["narrativeManagementGovernance"])
        self.assertEqual(out["ratingManagementGovernance"], "D")


if __name__ == "__main__":
    unittest.main()
