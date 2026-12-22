import unittest
from unittest.mock import patch

from backend.discovery import discover


class DiscoveryPreferencesTest(unittest.TestCase):
    @patch("backend.discovery.fetch")
    @patch("backend.discovery.LEVER", ["default-lever"])
    @patch("backend.discovery.GREENHOUSE", ["default-board"])
    def test_additional_boards_are_scanned_once(self, fetch):
        fetch.side_effect = lambda board, lever: [{"company": board}]
        jobs, errors = discover({"greenhouse": ["default-board", "extra-board"], "lever": ["extra-lever"]})
        self.assertEqual(errors, [])
        self.assertEqual({j["company"] for j in jobs}, {"default-board", "extra-board", "default-lever", "extra-lever"})
        self.assertEqual(fetch.call_count, 4)
