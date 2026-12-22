import unittest
from unittest.mock import patch

from backend.external_jobs import details, search


class ExternalJobsTest(unittest.TestCase):
    @patch("backend.external_jobs.call_tool")
    def test_search_filters_location_and_preserves_source(self, call):
        call.return_value = {"_meta": {"hiringcafe.com/job-cards": {"jobs": [
            {"id": "abcdefgh1234", "title": "Engineer", "company": "Example",
             "url": "https://hiringcafe.com/job/example-abcdefgh1234", "meta": ["Pune, India"]},
            {"id": "abcdefgh5678", "title": "Engineer", "company": "Other",
             "url": "https://hiringcafe.com/job/other-abcdefgh5678", "meta": ["United States"]},
        ]}}}
        self.assertEqual([r["company"] for r in search("Engineer", "India")], ["Example"])
        self.assertEqual(len(search("Engineer", "")), 2)

    @patch("backend.external_jobs.call_tool")
    def test_details_preserves_description_and_source(self, call):
        call.return_value = {"content": [{"type": "text", "text":
            "# [Engineer](https://hiringcafe.com/job/example-abcdefgh1234)\n"
            "**Example**\n\n- **Location:** Pune, India\n"
            "- **Compensation:** INR 100\n\n## Full description\nBuild Python services."}]}
        result = details("abcdefgh1234")
        self.assertEqual(result["source"], "HiringCafe")
        self.assertEqual(result["description"], "Build Python services.")
        self.assertEqual(result["status"], "Saved")
