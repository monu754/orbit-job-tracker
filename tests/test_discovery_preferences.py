import unittest
import threading
import os
from unittest.mock import patch

from backend.discovery import discover
from backend.matching import assess


class DiscoveryPreferencesTest(unittest.TestCase):
    @patch("backend.discovery.cached_fetch")
    @patch("backend.discovery.LEVER", [])
    @patch("backend.discovery.GREENHOUSE", ["slow", "fast"])
    def test_results_publish_before_all_feeds_finish(self, fetch):
        published = threading.Event()
        def read(board, lever):
            if board == "slow":
                self.assertTrue(published.wait(3))
            return [{"company": board}]
        fetch.side_effect = read
        batches = []
        def publish(batch):
            batches.extend(batch)
            published.set()
        jobs, errors = discover(on_batch=publish)
        self.assertEqual(errors, [])
        self.assertEqual(batches[0]["company"], "fast")
        self.assertEqual(len(jobs), 2)

    @patch("backend.matching.model")
    def test_fast_scoring_skips_model(self, model):
        result = assess({"skills": "Python SQL"}, {"title": "Software Intern", "description": "Python and SQL", "location": "Pune"}, use_semantic=False)
        self.assertIsNotNone(result["score"])
        model.assert_not_called()

    def test_no_supported_overlap_is_unscored(self):
        result = assess({"skills": "Python SQL"}, {"title": "Designer", "description": "Visual design and typography"}, use_semantic=False)
        self.assertIsNone(result["score"])
        self.assertEqual(result["matched"], [])

    @patch.dict(os.environ, ORBIT_HOSTED="1")
    @patch("backend.discovery.cached_fetch", return_value=[{"company": "Example"}])
    @patch("backend.discovery.GREENHOUSE", ["example"])
    @patch("backend.discovery.LEVER", [])
    def test_hosted_discovery_streams_without_retaining_jobs(self, fetch):
        batches = []
        jobs, errors = discover(on_batch=batches.extend)
        self.assertEqual(jobs, [])
        self.assertEqual(errors, [])
        self.assertEqual(batches, [{"company": "Example"}])

    @patch.dict(os.environ, ORBIT_HOSTED="1")
    @patch("backend.matching.model")
    def test_hosted_scoring_does_not_load_model(self, model):
        result = assess({"skills": "Python"}, {"title": "Python Intern", "description": "Python development"})
        self.assertIsNotNone(result["score"])
        model.assert_not_called()

    @patch("backend.discovery.fetch")
    @patch("backend.discovery.LEVER", ["default-lever"])
    @patch("backend.discovery.GREENHOUSE", ["default-board"])
    def test_additional_boards_are_scanned_once(self, fetch):
        fetch.side_effect = lambda board, lever: [{"company": board}]
        jobs, errors = discover({"greenhouse": ["default-board", "extra-board"], "lever": ["extra-lever"]})
        self.assertEqual(errors, [])
        self.assertEqual({j["company"] for j in jobs}, {"default-board", "extra-board", "default-lever", "extra-lever"})
        self.assertEqual(fetch.call_count, 4)
