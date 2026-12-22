import unittest

from backend.cover_letter import draft


class CoverLetterTest(unittest.TestCase):
    def test_uses_only_supported_skills_and_example(self):
        result = draft(
            {"name": "Test Person", "skills": "Python, SQL", "projects": "Built a Python service for reporting."},
            {"title": "Software Intern", "company": "Example", "description": "Python and Kubernetes required."},
            "Recruiting Team",
        )
        self.assertEqual(result["matched"], ["Python"])
        self.assertIn("Dear Recruiting Team", result["text"])
        self.assertIn("Built a Python service for reporting", result["text"])
        self.assertNotIn("Kubernetes", result["text"])
        self.assertIn("Software Intern position at Example", result["text"])

    def test_missing_evidence_does_not_invent_credentials(self):
        result = draft({}, {"title": "Analyst", "company": "Example", "description": "SQL"})
        self.assertEqual(result["matched"], [])
        self.assertIn("[Your name]", result["text"])
        self.assertNotIn("SQL", result["text"])
