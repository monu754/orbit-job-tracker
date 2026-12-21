import io
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url

from backend.hosted import attach, configure


class HostedTest(unittest.TestCase):
    @patch.dict(os.environ, clear=True)
    def test_configuration_fails_closed(self):
        with self.assertRaises(RuntimeError):
            configure()
        os.environ["RENDER_EXTERNAL_URL"] = "https://orbit.example.org"
        os.environ["DATABASE_URL"] = "sqlite:///orbit.db"
        with self.assertRaises(RuntimeError):
            configure()
        os.environ.update(
            ORBIT_LOCAL_APPLY="1", SECURE_COOKIE="0",
            DATABASE_URL="postgresql://example:placeholder@db.example.org/orbit",
        )
        self.assertEqual(configure(), "https://orbit.example.org")
        self.assertEqual(os.environ["ALLOW_SIGNUP"], "0")
        self.assertEqual(os.environ["ORBIT_LOCAL_APPLY"], "0")
        self.assertEqual(os.environ["SECURE_COOKIE"], "1")
        self.assertEqual(os.environ["ORIGINS"], "https://orbit.example.org")
        self.assertEqual(make_url(os.environ["DATABASE_URL"]).query["sslmode"], "verify-full")
        self.assertTrue(Path(make_url(os.environ["DATABASE_URL"]).query["sslrootcert"]).is_file())
        os.environ["ALLOW_SIGNUP"] = "1"
        configure()
        self.assertEqual(os.environ["ALLOW_SIGNUP"], "1")
        self.assertEqual(os.environ["ORBIT_LOCAL_APPLY"], "0")
        self.assertEqual(os.environ["SECURE_COOKIE"], "1")

    def test_static_mount_and_private_extension(self):
        def require_account():
            raise HTTPException(401, "Sign in")

        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "index.html").write_text("Orbit")
            app = attach(FastAPI(), require_account, "https://orbit.example.org", tmp)
            with TestClient(app) as client:
                self.assertEqual(client.get("/").text, "Orbit")
                self.assertEqual(client.get("/healthz").json(), {"ok": True})
                self.assertEqual(client.get("/api/extension").status_code, 401)
                self.assertEqual(client.get("/.env").status_code, 404)
                app.dependency_overrides[require_account] = lambda: True
                with zipfile.ZipFile(io.BytesIO(client.get("/api/extension").content)) as z:
                    popup = z.read("popup.js").decode()
                    self.assertIn('["https://orbit.example.org"]', popup)
                    self.assertNotIn("localhost", popup)
                    self.assertNotIn("127.0.0.1", popup)
                    config = json.loads(z.read("manifest.json"))
                    self.assertEqual(config["version"], "3.0.0")
                    self.assertEqual(config["content_scripts"][0]["matches"],["https://orbit.example.org/*"])
                    self.assertEqual(set(config["host_permissions"]),{
                        "https://job-boards.greenhouse.io/*","https://jobs.lever.co/*"
                    })
                    self.assertTrue({"autofill.js", "fields.js", "bridge.js"} <= set(z.namelist()))
