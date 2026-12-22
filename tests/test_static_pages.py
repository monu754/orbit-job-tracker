import re
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.hosted import attach


@unittest.skipUnless(Path("out/index.html").is_file(), "Build hosted output first")
class StaticPagesTest(unittest.TestCase):
    def test_all_workspace_pages_and_navigation_data(self):
        routes = re.findall(r': "(/[^"]*)"', Path("app/routes.ts").read_text(encoding="utf8"))
        app = attach(FastAPI(), lambda: None, "https://example.org", "out")
        with TestClient(app) as client:
            for route in routes:
                with self.subTest(route=route):
                    folder = Path("out") / route.strip("/")
                    self.assertTrue((folder / "index.html").is_file())
                    response = client.get(route.rstrip("/") + "/" if route != "/" else "/")
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.content, (folder / "index.html").read_bytes())
                    if route != "/":
                        self.assertEqual(client.get(route + "/index.txt").status_code, 200)
            self.assertEqual(client.get("/job/?job=123&tab=resume").status_code, 200)
