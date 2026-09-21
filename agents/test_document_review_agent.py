"""Unit tests for the deterministic part of the review. Run: python -m pytest agents/ (or python agents/test_document_review_agent.py)."""

import unittest
from unittest import mock

import document_review_agent as agent


class DeterministicReviewTest(unittest.TestCase):

    def test_complete_corporate_file_is_confident(self):
        result = agent.deterministic_review({
            "entityType": "CORPORATE",
            "documentsProvided": "CERTIFICATE_OF_INCORPORATION,REGISTER_OF_DIRECTORS,OWNERSHIP_CHART,FINANCIAL_STATEMENTS,TAX_FORM",
        })
        self.assertEqual(result["confidence"], 0.95)
        self.assertEqual(result["missing"], [])
        self.assertIn("All 5 required documents", result["summary"])

    def test_missing_documents_lower_confidence_and_are_named(self):
        result = agent.deterministic_review({
            "entityType": "CORPORATE",
            "documentsProvided": ["CERTIFICATE_OF_INCORPORATION", "REGISTER_OF_DIRECTORS", "OWNERSHIP_CHART"],
        })
        self.assertEqual(result["confidence"], 0.57)
        self.assertEqual(result["missing"], ["FINANCIAL_STATEMENTS", "TAX_FORM"])
        self.assertIn("audited financial statements, tax form", result["summary"])

    def test_spv_needs_more_documents_than_a_corporate(self):
        docs = agent.REQUIRED_DOCUMENTS["CORPORATE"]
        result = agent.deterministic_review({"entityType": "SPV", "documentsProvided": docs})
        self.assertEqual(result["missing"], ["BOARD_RESOLUTION"])

    def test_unknown_entity_type_falls_back_to_corporate_rules(self):
        result = agent.deterministic_review({"entityType": "SOMETHING_NEW", "documentsProvided": []})
        self.assertEqual(result["confidence"], 0.0)
        self.assertEqual(len(result["missing"]), 5)


class ReviewWithLlmTest(unittest.TestCase):

    def test_without_a_provider_the_review_is_deterministic(self):
        with mock.patch.dict("os.environ", {}, clear=True):
            result = agent.review({"entityType": "CORPORATE", "documentsProvided": agent.REQUIRED_DOCUMENTS["CORPORATE"]})
        self.assertEqual(result["docConfidence"], 0.95)
        self.assertNotIn("[AI-assisted]", result["docReviewSummary"])
        self.assertEqual(result["missingDocuments"], "")

    def test_llm_can_lower_confidence_but_not_raise_it(self):
        llm_answer = {"summary": "Looks fine.", "concerns": ["Volume is high for a new entity"], "confidence_adjustment": -0.3}
        with mock.patch.object(agent, "llm_review", return_value=llm_answer):
            result = agent.review({"entityType": "CORPORATE", "documentsProvided": agent.REQUIRED_DOCUMENTS["CORPORATE"]})
        self.assertEqual(result["docConfidence"], 0.65)
        self.assertTrue(result["docReviewSummary"].startswith("[AI-assisted] Looks fine."))
        self.assertIn("Concerns: Volume is high", result["docReviewSummary"])

        optimistic = {"summary": "Perfect.", "concerns": [], "confidence_adjustment": 0.4}
        with mock.patch.object(agent, "llm_review", return_value=optimistic):
            result = agent.review({"entityType": "CORPORATE", "documentsProvided": ["TAX_FORM"]})
        self.assertEqual(result["docConfidence"], 0.19)  # the deterministic ceiling wins

    def test_parses_json_wrapped_in_a_code_fence(self):
        parsed = agent._parse_json('```json\n{"summary": "s", "concerns": [], "confidence_adjustment": 0}\n```')
        self.assertEqual(parsed["summary"], "s")


if __name__ == "__main__":
    unittest.main()
