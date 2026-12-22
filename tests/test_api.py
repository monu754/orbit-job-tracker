import io
import os
import tempfile
import unittest
import zipfile
from unittest.mock import patch

tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + tmp.name.replace("\\", "/") + "/test.db"
os.environ["ALLOW_SIGNUP"] = "1"
os.environ["ORBIT_AUTH_URL"] = ""
os.environ["ORBIT_HOSTED"] = "0"
from fastapi.testclient import TestClient

from backend.answers import application_profile
from backend.apply import destination
from backend.db import Session, User, engine
from backend.discovery import SALES, fetch, import_url
from backend.main import app
from backend.matching import assess
from backend.resume import extract, parse, render
from backend.service import scan
from backend.tailoring import build_plan, pdf_bytes, revision
from backend.verification import TTL, closing_date, proof, status

profile = dict(
    name="Test Person",
    year="2027",
    email="test@example.com",
    skills="Python, SQL, FastAPI",
    experience="Software Development Intern\nBuilt a reporting tool using Python and SQL.",
    education="Bachelor of Engineering expected 2027",
    projects="Data services | FastAPI",
)
job = dict(
    title="Python Developer Intern",
    company="Sample",
    url="https://example.org/jobs/1",
    description="Python and SQL with Kubernetes",
    location="Bengaluru",
    status="Saved",
)
auth = dict(email=profile["email"], password="test-password-1234")


class TestWorkspace(unittest.TestCase):
    def test_tailoring_combines_original_projects_and_skills(self):
        with TestClient(app, headers={"x-orbit": "1"}) as client:
            client.post("/api/auth/register", json=dict(auth, email="merge@example.org")).raise_for_status()
            client.post("/api/profile", json=dict(profile, projects="", skills="", summary="")).raise_for_status()
            for name, skill, project in [
                ("one.pdf", "Python", "Report Builder | Python"),
                ("two.pdf", "SQL", "Query Dashboard | SQL"),
            ]:
                data = render(dict(name=profile["name"], skills=skill, projects=project), "")
                client.post("/api/parse", files={"file": (name, data)}).raise_for_status()
            job_id = client.post("/api/jobs/0", json=dict(job, description="Python and SQL reporting")).json()
            preview = client.post(f"/api/tailor/{job_id}/preview", json={}).json()
            self.assertEqual(set(preview["highlights"]["sources"]), {"one.pdf", "two.pdf"})
            self.assertTrue(preview["highlights"]["generatedSummary"])
            self.assertIn("Python", preview["highlights"]["skills"])
            self.assertIn("SQL", preview["highlights"]["skills"])
            self.assertTrue(any("Report Builder" in p for p in preview["highlights"]["projects"]))
            self.assertTrue(any("Query Dashboard" in p for p in preview["highlights"]["projects"]))
            self.assertEqual(preview["baseKey"], client.get("/api/state").json()["jobs"][0]["tailorKey"])

    def test_custom_autofill_fields(self):
        with TestClient(app, headers={"x-orbit": "1"}) as client:
            client.post("/api/auth/register", json=dict(auth, email="custom-fields@example.org")).raise_for_status()
            fields = [{"label": "Preferred work location", "value": "Bengaluru"}]
            client.post("/api/autofill", json={"customFields": fields}).raise_for_status()
            self.assertEqual(client.get("/api/state").json()["defaults"]["customFields"], fields)
            self.assertEqual(client.get("/api/extension/profile").json()["profile"]["customFields"], fields)
            client.post("/api/autofill", json={"customFields": []}).raise_for_status()
            self.assertEqual(client.get("/api/state").json()["defaults"]["customFields"], [])

    def test_temporary_tailoring_requires_explicit_save(self):
        with TestClient(app, headers={"x-orbit": "1"}) as client:
            client.post("/api/auth/register", json=dict(auth, email="preview@example.org")).raise_for_status()
            client.post("/api/profile", json=profile).raise_for_status()
            job_id = client.post("/api/jobs/0", json=job).json()
            before = client.get("/api/state").json()["resumes"]
            response = client.post(f"/api/tailor/{job_id}/preview", json={})
            response.raise_for_status()
            preview = response.json()
            import base64
            self.assertTrue(base64.b64decode(preview["pdf"]).startswith(b"%PDF"))
            self.assertEqual(client.get("/api/state").json()["resumes"], before)
            self.assertEqual(client.post(f"/api/tailor/{job_id}?expected=changed", json={}).status_code, 409)
            saved_id = client.post(f"/api/tailor/{job_id}?expected={preview['revision']}", json={}).json()
            self.assertEqual(len(client.get("/api/state").json()["resumes"]), len(before) + 1)
            client.post("/api/autofill", json={"resume": saved_id}).raise_for_status()
            client.post(f"/api/jobs/{job_id}", json=dict(job, resume=saved_id)).raise_for_status()
            client.delete(f"/api/resumes/{saved_id}").raise_for_status()
            state = client.get("/api/state").json()
            self.assertEqual(state["resumes"], before)
            self.assertIsNone(state["defaults"]["resume"])
            self.assertIsNone(state["jobs"][0].get("resume"))

    def test_hosted_signup(self):
        from backend import main

        origin = "https://orbit.example.org"
        headers = {"x-orbit": "1", "origin": origin}
        signup = "/api/auth/register"
        first = dict(auth, email="hosted-first@example.org")
        second = dict(auth, email="hosted-second@example.org")
        with (
            patch.dict(os.environ, ORBIT_HOSTED="1", ALLOW_SIGNUP="0", ORBIT_AUTH_URL="https://example.org/auth"),
            patch.object(main.email_codes, "deliver", lambda email, entry: setattr(entry, "ready", True)),
            patch.object(main.email_codes, "verify_identity", return_value=True),
            patch.object(main, "origins", [origin]),
            patch.object(main, "secure", True),
            patch.dict(main.signup_attempts, clear=True),
            TestClient(app, base_url=origin, headers=headers) as c,
        ):
            self.assertFalse(c.get("/api/auth/options").json()["allowSignup"])
            self.assertEqual(c.get("/api/extension/profile").status_code, 401)
            self.assertEqual(c.post(signup, json=first).status_code, 403)
            os.environ["ALLOW_SIGNUP"] = "1"
            self.assertEqual(c.get("/api/auth/options").json(), {"allowSignup": True, "emailCodes": True})
            self.assertEqual(c.post(signup, json=first, headers={"origin": "https://other.example.org"}).status_code, 403)
            self.assertEqual(c.post(signup, json=dict(first, password="short")).status_code, 422)
            def verified(account):
                payload = dict(email=account["email"], purpose="register")
                ticket = c.post("/api/auth/request-code", json=payload).json()["ticket"]
                return dict(account, ticket=ticket, code="012345")

            response = c.post(signup, json=verified(first))
            response.raise_for_status()
            for flag in ("secure", "httponly", "samesite=strict"):
                self.assertIn(flag, response.headers["set-cookie"].lower())
            c.post("/api/profile", json=profile).raise_for_status()
            c.post("/api/autofill", json={"cgpa": "8.5"}).raise_for_status()
            popup = c.get("/api/extension/profile").json()
            self.assertEqual(popup["account"], first["email"])
            self.assertEqual(popup["profile"]["cgpa"], "8.5")
            self.assertNotIn("experience", popup["profile"])
            self.assertNotIn("jobs", popup)
            jid = c.post("/api/jobs/0", json=job).json()
            c.post("/api/logout", json={}).raise_for_status()
            duplicate = dict(first, email=first["email"].upper())
            self.assertEqual(c.post(signup, json=duplicate).status_code, 400)
            self.assertEqual(c.get("/api/state").status_code, 401)
            c.post(signup, json=verified(second)).raise_for_status()
            fresh = c.get("/api/state").json()
            for key in ("jobs", "resumes", "events"):
                self.assertEqual(fresh[key], [])
            self.assertEqual(fresh["profile"], {})
            self.assertEqual(fresh["defaults"]["cgpa"], "")
            popup = c.get("/api/extension/profile").json()
            self.assertEqual(popup["account"], second["email"])
            self.assertNotIn("cgpa", popup["profile"])
            self.assertEqual(popup["resumes"], [])
            self.assertEqual(c.get(f"/api/jobs/{jid}/resumes").status_code, 404)
            with zipfile.ZipFile(io.BytesIO(c.get("/api/backup").content)) as backup:
                self.assertEqual(backup.namelist(), ["workspace.json"])
                self.assertNotIn(first["email"].encode(), backup.read("workspace.json"))
            c.post("/api/logout", json={}).raise_for_status()
            for _ in range(7):
                self.assertEqual(c.post(signup, json=duplicate).status_code, 400)
            self.assertEqual(c.post(signup, json=duplicate).status_code, 429)
            c.post("/api/auth/login", json=first).raise_for_status()
            self.assertEqual(c.get("/api/state").json()["defaults"]["cgpa"], "8.5")

    def test_email_recovery(self):
        import httpx
        import json
        from collections import deque
        from backend import main, email_codes

        sent = []
        now = [1000]
        account = dict(auth, email="recovery@example.org")
        address = account["email"]
        origin = "https://orbit.example.org"
        ask = "/api/auth/request-code"
        signup = "/api/auth/register"
        reset = "/api/auth/reset"
        login = "/api/auth/login"

        def provider(req):
            self.assertEqual(req.headers["origin"], origin)
            body = json.loads(req.content)
            if req.url.path == "/auth/email-otp/send-verification-otp":
                self.assertEqual(body, {"type": "sign-in", "email": address})
                sent.append(body)
                return httpx.Response(200, json={"success": True})
            self.assertEqual(req.url.path, "/auth/sign-in/email-otp")
            self.assertEqual(set(body), {"email", "otp"})
            if body["otp"] == "000000":
                return httpx.Response(400, json={})
            user = dict(email=address if body["otp"] != "111111" else "other@example.org",
                        emailVerified=body["otp"] != "222222")
            return httpx.Response(200, json={"user": user, "token": "never-forward"})

        real_client = httpx.Client

        def mock_client(**kwargs):
            return real_client(transport=httpx.MockTransport(provider), **kwargs)

        with (
            patch.dict(os.environ, ORBIT_HOSTED="1", ORIGINS=origin),
            patch.object(main, "origins", [origin]),
            patch.object(email_codes, "_sends", deque()),
            patch.object(email_codes, "_pending", {}),
            patch.object(email_codes, "time") as clock,
            patch.dict(main.signup_attempts, clear=True),
            TestClient(app, base_url=origin, headers={"x-orbit": "1", "origin": origin}) as c,
            patch.object(httpx, "Client", mock_client),
        ):
            clock.monotonic.side_effect = lambda: now[0]
            self.assertFalse(c.get("/api/auth/options").json()["allowSignup"])
            self.assertEqual(c.post(signup, json=account).status_code, 503)
            os.environ["ORBIT_AUTH_URL"] = "https://provider.example.org/auth"
            self.assertEqual(c.post(signup, json=account).status_code, 400)
            body = dict(purpose="register", email=address.upper())
            result = c.post(ask, json=body).json()
            self.assertEqual(list(result), ["ticket"])
            self.assertEqual(len(sent), 1)
            self.assertEqual(c.post(ask, json=body).status_code, 429)
            self.assertEqual(c.get("/api/state").status_code, 401)
            with Session() as db:
                self.assertIsNone(db.query(User).filter_by(email=address).first())
            valid = dict(account, **result, code="012345")
            self.assertEqual(c.post(reset, json=valid).status_code, 400)
            self.assertEqual(c.post(signup, json=dict(valid, email="other@example.org")).status_code, 400)
            for code in ("000000", "111111", "222222"):
                self.assertEqual(c.post(signup, json=dict(valid, code=code)).status_code, 400)
            registered = c.post(signup, json=valid)
            registered.raise_for_status()
            self.assertNotIn("never-forward", registered.text)
            old_session = c.cookies.get("orbit")
            c.post("/api/autofill", json={"cgpa": "8.5"}).raise_for_status()
            self.assertEqual(c.post(signup, json=valid).status_code, 400)
            now[0] += 61
            self.assertEqual(list(c.post(ask, json=body).json()), ["ticket"])
            os.environ["ALLOW_SIGNUP"] = "0"
            body["purpose"] = "reset"
            unknown = c.post(ask, json=dict(body, email="unknown@example.org"))
            self.assertEqual(list(unknown.json()), ["ticket"])
            self.assertEqual(len(sent), 1)
            now[0] += 61
            change = dict(account, password="different-password", code="012345")
            expired = dict(change, **c.post(ask, json=body).json())
            now[0] += 301
            self.assertEqual(c.post(reset, json=expired).status_code, 400)
            locked = dict(change, **c.post(ask, json=body).json())
            for _ in range(5):
                self.assertEqual(c.post(reset, json=dict(locked, code="000000")).status_code, 400)
            self.assertEqual(c.post(reset, json=locked).status_code, 400)
            now[0] += 61
            replacement = dict(change, **c.post(ask, json=body).json())
            now[0] += 61
            update = dict(change, **c.post(ask, json=body).json())
            self.assertEqual(c.post(reset, json=replacement).status_code, 400)
            c.post(reset, json=update).raise_for_status()
            self.assertEqual(c.post(reset, json=update).status_code, 400)
            self.assertEqual(c.get("/api/state").status_code, 401)
            self.assertEqual(c.get("/api/state", headers={"cookie": "orbit=" + old_session}).status_code, 401)
            self.assertEqual(c.post(login, json=account).status_code, 401)
            c.post(login, json=dict(account, password=change["password"])).raise_for_status()
            self.assertEqual(c.get("/api/state").json()["defaults"]["cgpa"], "8.5")

    def test_availability(self):
        self.assertEqual(closing_date("Apply by 5th January 2026."), "2026-01-05")
        self.assertEqual(
            closing_date("Applications close on December 20, 2026"), "2026-12-20"
        )
        self.assertEqual(closing_date("Last date to apply: 01/04/2027"), "2027-04-01")
        self.assertEqual(closing_date("Founded in 2011. Class of 2027."), "")
        now = 1800000000
        live = dict(
            job,
            verification=proof(
                dict(feed="board", posting="42", source="Greenhouse"), now
            ),
        )
        self.assertEqual(status(live, {}, now), "Verified")
        self.assertEqual(status(live, {}, now + TTL), "Stale")
        self.assertEqual(status(dict(live, deadline="2020-10-01"), {}, now), "Expired")
        self.assertEqual(status(dict(live, inactive=True), {}, now), "Closed")
        self.assertEqual(status(live, {"risk": True}, now), "Flagged")
        self.assertEqual(status(job, {}, now), "Unverified")
        live["verification"]["until"] = "2027-01-15T07:59:00Z"
        self.assertEqual(status(live, {}, now), "Expired")
        live["verification"]["until"] = "unknown"
        self.assertEqual(status(live, {}, now), "Unverified")

    @patch("backend.discovery.httpx.get")
    def test_feed_filters(self, get):
        base = dict(
            title="Junior Python Developer",
            location={"name": "India"},
            id=456,
            absolute_url="https://job-boards.greenhouse.io/example/jobs/456",
            content="Build APIs. Apply by January 20, 2027.",
        )
        get.return_value.json.return_value = {
            "jobs": [
                base,
                dict(base, content="This position has been filled."),
                dict(base, id=None),
                dict(base, status="archived"),
                dict(base, location={"name": "Indianapolis"}),
                dict(base, absolute_url="http://bad.example"),
                dict(base, title="Senior Engineer"),
            ]
        }
        rows = fetch("example")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["validUntil"], "2027-01-20")
        get.return_value.json.return_value = base
        self.assertEqual(fetch("example", False, "123"), [])
        get.return_value.json.return_value = [
            dict(
                id="a-b",
                text="Sales Executive",
                categories=dict(location="Bengaluru"),
                hostedUrl="https://jobs.lever.co/sample/a-b",
                descriptionPlain="Customer outreach",
            )
        ]
        self.assertEqual(fetch("sample", True)[0]["source"], "Lever")

    def test_scan_removal_and_failure(self):
        with (
            TestClient(app, headers={"x-orbit": "1"}) as client,
            patch("backend.service.GREENHOUSE", ["sample"]),
            patch("backend.service.discover") as discover,
        ):
            email = "feeds@example.com"
            self.assertEqual(
                client.post(
                    "/api/auth/register", json=dict(auth, email=email)
                ).status_code,
                200,
            )
            with Session() as db:
                uid = db.query(User).filter_by(email=email).one().id
            entry = dict(job, feed="sample", source="Greenhouse", posting="123")

            def refresh(items, errors):
                discover.return_value = (items, errors)
                scan(uid)
                return client.get("/api/state").json()["jobs"][0]

            live = refresh([entry], [])
            self.assertEqual(live["availability"], "Verified")
            client.post(
                "/api/jobs/" + str(live["id"]),
                json=dict(live, status="Saved", notes="Keep"),
            )
            self.assertEqual(refresh([], ["sample"])["availability"], "Unverified")
            self.assertEqual(refresh([], [])["availability"], "Closed")
            closed = refresh([], ["sample"])
            self.assertEqual(closed["availability"], "Closed")
            self.assertTrue(closed["expiredAt"])
            self.assertIsNone(closed["applyUrl"])
            self.assertNotIn(
                job["title"],
                client.post("/api/ask", json={"question": "top jobs"}).json(),
            )
            restored = refresh([entry], [])
            self.assertEqual(restored["notes"], "Keep")
            self.assertEqual(restored["availability"], "Verified")
            self.assertFalse(restored["expiredAt"])
            self.assertEqual(restored["status"], "Saved")
            client.post(
                "/api/jobs/" + str(restored["id"]),
                json=dict(restored, status="Applied"),
            ).raise_for_status()
            refresh([], [])
            reapplied = refresh([entry], [])
            self.assertEqual(reapplied["status"], "Applied")
            self.assertTrue(reapplied["applied"])
            self.assertEqual(len(client.get("/api/state").json()["jobs"]), 1)
            ended = refresh([dict(entry, deadline="2001-04-01")], [])
            self.assertEqual(ended["availability"], "Expired")
            self.assertEqual(ended["notes"], "Keep")
            self.assertEqual(
                refresh([dict(entry, deadline="2099-01-01")], [])["availability"],
                "Verified",
            )
            self.assertEqual(
                refresh([dict(entry, description="Changed role")], [])["availability"],
                "Unverified",
            )

    def test_letter_resume_layout(self):
        from pypdf import PdfReader

        source = dict(profile, summary="Student building accessible software.",
                      linkedin="https://linkedin.com/in/example", github="https://github.com/example",
                      portfolio="https://example.org", phone="+91 8000011111",
                      _skillGroups="Languages: Python, SQL", achievements="• Hackathon: Finalist.")
        plan, _ = build_plan(source, job)
        data = pdf_bytes(source, job, plan)
        pdf = PdfReader(io.BytesIO(data))
        self.assertEqual(len(pdf.pages), 1)
        page = pdf.pages[0]
        self.assertEqual((page.mediabox.width, page.mediabox.height), (612, 792))
        self.assertEqual(len(page["/Annots"]), 4)
        text = page.extract_text()
        headings = ["TEST PERSON", "PROFESSIONAL SUMMARY", "EDUCATION", "EXPERIENCE",
                    "PROJECTS", "SKILLS", "Languages:", "LEADERSHIP & ACHIEVEMENTS"]
        offsets = [text.index(h) for h in headings]
        self.assertEqual(offsets, sorted(offsets))
        for item in (job["title"], job["company"], "Application for", "Kubernetes"):
            self.assertNotIn(item, text + str(pdf.metadata))

    def test_tailor_by_description(self):
        p = dict(
            profile,
            skills="Python, SQL, Customer Segmentation, Team Collaboration",
            projects="Data services | FastAPI\n• Built Python services with FastAPI.\nRetention | SQL\n• Analyzed churn in SQL.",
            achievements="• Coordinated community events.\n• Debugged software.",
        )
        tech = dict(
            job,
            title="Developer",
            description="Build Python web APIs with FastAPI. Kubernetes required.",
        )
        plan, h = build_plan(p, tech)
        self.assertEqual(h["track"], "Technical")
        self.assertIn("Python", h["skills"][:2])
        self.assertEqual(h["projects"][0], "Data services")
        sales = dict(
            tech,
            category="sales",
            description="Customer segmentation and retention. SQL for customer churn. Salesforce required.",
        )
        second, summary = build_plan(p, sales)
        self.assertEqual(summary["track"], "Sales")
        self.assertEqual(summary["projects"][0], "Retention")
        self.assertEqual(second["sections"][1], "achievements")
        self.assertNotIn("Salesforce", extract("role.pdf", pdf_bytes(p, sales, second)))
        self.assertNotEqual(
            revision(p, sales), revision(dict(p, skills="Python"), sales)
        )
        self.assertNotEqual(
            revision(p, sales), revision(p, dict(sales, category="technical"))
        )
        self.assertEqual(revision(p, tech), revision(p, dict(tech, status="Applied")))
        same_title, _ = build_plan(p, dict(tech, description="Only SQL is required"))
        self.assertEqual(same_title["skills"][0], "SQL")

    @patch.dict(os.environ, {"ORBIT_LOCAL_APPLY": "1"})
    def test_autofill_guards(self):
        self.assertTrue(SALES.search("Business Development Executive"))
        self.assertTrue(SALES.search("Technical Pre-Sales Engineer"))
        self.assertFalse(SALES.search("Product Engineer"))
        listing = dict(job, url="https://job-boards.greenhouse.io/example/jobs/456")
        self.assertTrue(destination(listing, {}))
        self.assertIsNone(destination(dict(listing, inactive=True), {}))
        self.assertIsNone(destination(dict(listing, deadline="2020-04-15"), {}))
        self.assertIsNone(destination(listing, {"risk": True}))
        self.assertIsNone(
            destination(
                dict(
                    listing,
                    url="https://job-boards.greenhouse.io.other.example/example/jobs/456",
                ),
                {},
            )
        )
        self.assertIsNone(
            destination(
                dict(listing, url="https://www.rubrik.com/company/careers/job"), {}
            )
        )

    @patch.dict(os.environ, {"ORBIT_LOCAL_APPLY": "1"})
    def test_rubrik_destination(self):
        url = "https://www.rubrik.com/company/careers/departments/job.8166537?gh_jid=8166537"
        check = dict(source="Greenhouse", board="rubrik", posting="8166537")
        role = dict(job, url=url, verification=check)
        self.assertEqual(
            destination(role, {}),
            "https://job-boards.greenhouse.io/embed/job_app?for=rubrik&token=8166537",
        )
        for other in (
            url + "&gh_jid=1111",
            url.replace("job.8166537", "job.1111"),
            url.replace("rubrik.com", "rubrik.com.invalid"),
        ):
            self.assertIsNone(destination(dict(role, url=other), {}))
        for invalid in ({}, dict(check, board="other"), dict(check, posting="1111")):
            self.assertIsNone(destination(dict(role, verification=invalid), {}))
        a = dict(title="Developer Intern", employer="Test Inc")
        self.assertNotIn("internship", application_profile({}, a, "India"))
        self.assertEqual(
            application_profile(
                dict(experience="Developer Intern — Test Inc"), a, "India"
            )["internship"],
            "Developer Intern at Test Inc",
        )

    def test_compare_originals_and_tailor_selected(self):
        with TestClient(app, headers={"x-orbit": "1"}) as c:
            c.post("/api/auth/register", json=dict(auth, email="versions@example.org"))
            c.post("/api/profile", json=profile)
            for filename, skills, experience in [
                ("Tech.pdf", "Python, SQL, FastAPI", "Built Python services."),
                (
                    "Sales.pdf",
                    "CRM, Outreach, Negotiation",
                    "Coordinated outreach for 50 participants.",
                ),
            ]:
                data = render(
                    dict(name=profile["name"], skills=skills, experience=experience), ""
                )
                self.assertEqual(
                    c.post("/api/parse", files={"file": (filename, data)}).status_code,
                    200,
                )
            self.assertEqual(c.get("/api/state").json()["profile"], profile)
            tech = c.post("/api/jobs/0", json=job).json()
            sales = c.post(
                "/api/jobs/0",
                json=dict(
                    job,
                    title="Sales Representative",
                    url="https://example.org/jobs/2",
                    description="CRM, customer outreach, negotiation and Salesforce",
                ),
            ).json()

            def compare(id):
                return c.get(f"/api/jobs/{id}/resumes").json()

            self.assertEqual(compare(tech)[0]["name"], "Tech.pdf")
            first, second = compare(sales)
            self.assertEqual(first["name"], "Sales.pdf")
            self.assertGreater(first["score"], second["score"])
            self.assertIn("Salesforce", first["missing"])
            self.assertNotEqual(first["suggestions"], second["suggestions"])
            source = first["id"]
            pdf = c.post(
                f"/api/tailor/{sales}?source={source}&details=true", json={}
            ).json()
            body = extract(
                "generated.pdf", c.get("/api/resumes/" + str(pdf["id"])).content
            )
            self.assertIn("50 participants", body)
            self.assertEqual(pdf["name"], profile["name"] + " - Resume.pdf")
            preview = c.get(f"/api/resumes/{pdf['id']}?preview=true")
            original = c.get(f"/api/resumes/{source}?preview=true")
            self.assertTrue(preview.headers["Content-Disposition"].startswith("inline;"))
            self.assertTrue(original.headers["Content-Disposition"].startswith("attachment;"))
            self.assertNotIn("Python", body)
            self.assertNotIn("Salesforce", body)
            self.assertIn(profile["email"], body)
            self.assertEqual(len(compare(sales)), 2)
            self.assertEqual(
                c.post(
                    f"/api/tailor/{sales}?source=" + str(pdf["id"]), json={}
                ).status_code,
                404,
            )
            c.post("/api/logout", json={})
            c.post("/api/auth/register", json=dict(auth, email="another@example.org"))
            other = c.post("/api/jobs/0", json=job).json()
            self.assertEqual(compare(other), [])
            self.assertEqual(c.get(f"/api/jobs/{sales}/resumes").status_code, 404)
            self.assertEqual(
                c.post(f"/api/tailor/{other}?source={source}", json={}).status_code, 404
            )

    def test_saved_answers(self):
        with TestClient(app, headers={"x-orbit": "1"}) as c:
            account = dict(auth, email="grades@example.org")
            c.post("/api/auth/register", json=account).raise_for_status()

            def save(**data):
                return c.post("/api/autofill", json=data)

            def read():
                return c.get("/api/state").json()["defaults"]

            save(
                school="Sample", employer="Previous", eligibleIndia="Yes"
            ).raise_for_status()
            save(
                cgpa="8.75",
                gradeScale="10",
                codeforcesRating="1350",
                codechefRating="Unrated",
                currentEmployer="Current",
                rubrikHistory="No",
                rubrikOnsite2027="Yes",
            ).raise_for_status()
            for invalid in [
                dict(cgpa="10.1"),
                dict(cgpa="4.2", gradeScale="4"),
                dict(gradeScale="4"),
                dict(codeforcesRating="-1"),
                dict(codechefRating="3.5"),
                dict(nda="Yes"),
                dict(consent="Yes"),
                dict(rubrikHistory="Maybe"),
            ]:
                self.assertEqual(save(**invalid).status_code, 422)
            save(major="Computer Science").raise_for_status()
            c.post("/api/logout", json={})
            c.post("/api/auth/login", json=account).raise_for_status()
            answers = read()
            self.assertEqual(answers["cgpa"], "8.75")
            self.assertEqual(answers["school"], "Sample")
            self.assertEqual(answers["codeforcesRating"], "1350")
            self.assertEqual(answers["codechefRating"], "Unrated")
            self.assertNotIn("cgpa", c.get("/api/state").json()["profile"])
            check = dict(board="rubrik", source="Greenhouse", posting="8166537")
            fields = application_profile({}, answers, "India", check)
            self.assertEqual(fields["rubrikOnsite2027"], "Yes")
            self.assertEqual(fields["rubrikHistory"], "No")
            self.assertEqual(fields["employer"], "Previous")
            self.assertEqual(fields["currentEmployer"], "Current")
            self.assertNotIn(
                "rubrikOnsite2027",
                application_profile({}, answers, "India", dict(check, posting="123")),
            )
            other = application_profile(
                {}, answers, "India", dict(check, board="another")
            )
            self.assertNotIn("rubrikHistory", other)
            self.assertNotIn("rubrikOnsite2027", other)
            save(cgpa="", codechefRating="").raise_for_status()
            self.assertNotIn("cgpa", application_profile({}, read(), "India"))
            self.assertEqual(read()["codechefRating"], "")
            c.post("/api/logout", json={})
            c.post(
                "/api/auth/register", json=dict(auth, email="new-grades@example.org")
            ).raise_for_status()
            self.assertEqual(read()["codeforcesRating"], "")

    def test_flow(self):
        with TestClient(app, headers={"x-orbit": "1"}) as client:

            def post(path, body):
                r = client.post("/api/" + path, json=body)
                self.assertEqual(r.status_code, 200, r.text)
                return r.json()

            def state():
                return client.get("/api/state").json()

            self.assertEqual(client.get("/api/state").status_code, 401)
            self.assertEqual(
                client.post(
                    "/api/auth/register",
                    json=auth,
                    headers={"origin": "https://untrusted.example"},
                ).status_code,
                403,
            )
            post("auth/register", auth)
            upload = client.post(
                "/api/parse", files={"file": ("resume.pdf", render(profile, "SQL"))}
            )
            self.assertEqual(upload.json()["year"], "2027")
            self.assertEqual(upload.json()["name"], profile["name"])
            self.assertEqual(
                client.post(
                    "/api/parse", files={"file": ("bad.docx", b"invalid")}
                ).status_code,
                422,
            )
            post("profile", profile)
            rid = state()["resumes"][0]["id"]
            post(
                "autofill",
                dict(
                    school="Example School",
                    eligibleIndia="Yes",
                    sponsorIndia="No",
                    resume=rid,
                    start="Q2 2027",
                ),
            )
            self.assertEqual(state()["defaults"]["school"], "Example School")
            self.assertNotIn("eligibleIndia", state()["profile"])
            id = post("jobs/0", job)
            with (
                patch("backend.main.launch", return_value={"started": True}) as launch,
                patch("backend.discovery.fetch") as fetch,
                patch.dict(os.environ, {"ORBIT_LOCAL_APPLY": "1"}),
            ):
                listing = dict(
                    job,
                    url="https://job-boards.greenhouse.io/sample/jobs/789",
                    title="Sales Development Representative",
                )
                live = dict(listing, feed="sample", posting="789", source="Greenhouse")
                fetch.return_value = [live]
                aid = post(
                    "jobs/0",
                    dict(
                        listing,
                        verification={"posting": "789", "at": 9999999999},
                        availability="Verified",
                    ),
                )
                self.assertIsNone(state()["jobs"][0]["applyUrl"])
                self.assertEqual(
                    post(f"jobs/{aid}/verify", {})["availability"], "Verified"
                )
                row = state()["jobs"][0]
                self.assertTrue(row["sales"])
                endpoint = f"/api/jobs/{aid}/apply"
                headers = {"origin": "http://127.0.0.1:3000"}
                self.assertEqual(
                    client.post(
                        endpoint,
                        headers=headers,
                        json={"destination": "https://other.example"},
                    ).status_code,
                    409,
                )
                launch.assert_not_called()
                self.assertTrue(
                    client.post(
                        endpoint, headers=headers, json={"destination": row["applyUrl"]}
                    ).json()["started"]
                )
                launch.assert_called_once()
                self.assertEqual(launch.call_args.args[1]["sponsorIndia"], "No")
                generated = post(f"tailor/{aid}?details=true", {})
                self.assertEqual(generated["highlights"]["track"], "Sales")
                self.assertEqual(generated["revision"], row["tailorKey"])
                self.assertNotEqual(generated["id"], rid)
                self.assertEqual(launch.call_args.args[2].id, generated["id"])
                self.assertEqual(post(f"tailor/{aid}", {}), generated["id"])
                client.post(
                    endpoint,
                    headers=headers,
                    json={"destination": row["applyUrl"], "resume": rid},
                )
                self.assertEqual(launch.call_args.args[2].id, rid)
                client.post(
                    endpoint,
                    headers=headers,
                    json={"destination": row["applyUrl"], "resume": None},
                )
                self.assertIsNone(launch.call_args.args[2])
                self.assertEqual(state()["jobs"][0]["status"], "Saved")
                self.assertFalse(state()["jobs"][0]["applied"])
                fetch.return_value = []
                self.assertEqual(
                    client.post(
                        endpoint, headers=headers, json={"destination": row["applyUrl"]}
                    ).status_code,
                    409,
                )
                self.assertEqual(launch.call_count, 3)
                self.assertEqual(state()["jobs"][0]["availability"], "Closed")
                post(f"jobs/{aid}", dict(listing, description="SQL reporting"))
                fetch.return_value = [dict(live, description="SQL reporting")]
                post(f"jobs/{aid}/verify", {})
                self.assertEqual(
                    client.post(
                        endpoint,
                        headers=headers,
                        json={
                            "destination": row["applyUrl"],
                            "tailorKey": generated["revision"],
                        },
                    ).status_code,
                    409,
                )
                self.assertNotEqual(post(f"tailor/{aid}", {}), generated["id"])
                post(f"jobs/{aid}", dict(listing, category="technical", description=""))
                self.assertFalse(state()["jobs"][0]["sales"])
                self.assertIsNone(state()["jobs"][0]["tailorKey"])
                self.assertIsNone(state()["jobs"][0]["applyUrl"])
                client.delete(f"/api/jobs/{aid}")
            self.assertEqual(
                client.post(
                    "/api/jobs/0", json=dict(job, url=job["url"] + "?utm_source=abc")
                ).status_code,
                409,
            )
            self.assertEqual(
                client.post(
                    "/api/jobs/0", json=dict(job, url="javascript:alert(1)")
                ).status_code,
                422,
            )
            self.assertIn("Kubernetes", state()["jobs"][0]["match"]["missing"])
            self.assertIsNotNone(state()["jobs"][0]["match"]["score"])
            v = post("tailor/" + str(id), {})
            pdf = client.get("/api/resumes/" + str(v))
            self.assertNotIn("Kubernetes", extract("out.pdf", pdf.content))
            with zipfile.ZipFile(
                io.BytesIO(client.get("/api/backup").content)
            ) as backup:
                self.assertIn("workspace.json", backup.namelist())
                self.assertEqual(backup.read(f"resumes/{v}.pdf"), pdf.content)
            post("jobs/" + str(id), dict(job, status="Interview", resume=v))
            self.assertTrue(state()["jobs"][0]["applied"])
            post(f"events/{id}", dict(kind="Recruiter response", text="Next week"))
            self.assertEqual(state()["events"][0]["text"], "Next week")
            self.assertIn("Sample", post("ask", dict(job=id, kind="Cover letter")))
            self.assertIn("Sample", post("ask", dict(job=id, kind="Follow-up email")))
            self.assertIn(
                "1 submitted", post("ask", dict(question="How many submitted?"))
            )
            with Session() as db:
                uid = db.query(User).filter_by(email=auth["email"]).one().id
            with patch(
                "backend.service.discover",
                return_value=([job, dict(job, url="https://example.org/jobs/2")], []),
            ):
                scan(uid)
                scan(uid)
            self.assertEqual(len(state()["jobs"]), 2)
            post("logout", {})
            self.assertEqual(client.get("/api/state").status_code, 401)
            post("auth/register", dict(auth, email="other@example.org"))
            self.assertEqual(state()["defaults"]["eligibleIndia"], "")
            self.assertEqual(
                client.post("/api/autofill", json={"resume": rid}).status_code, 404
            )
            self.assertEqual(len(state()["jobs"]), 0)
            self.assertEqual(client.delete(f"/api/jobs/{id}").status_code, 404)
            self.assertEqual(client.get(f"/api/resumes/{v}").status_code, 404)
            post("logout", {})
            post("auth/login", auth)
            self.assertEqual(client.delete(f"/api/jobs/{id}").status_code, 200)
            self.assertEqual(len(state()["jobs"]), 1)

    def test_docx(self):
        file = io.BytesIO()
        with zipfile.ZipFile(file, "w") as z:
            z.writestr(
                "word/document.xml",
                '<d xmlns:w="urn:doc">'
                + "".join(
                    "<w:p><w:t>" + line + "</w:t></w:p>"
                    for line in [
                        "Jane Doe",
                        "Education",
                        "BA 2027",
                        "Skills",
                        "SQL, Python",
                        "Achievements",
                        "Hackathon finalist",
                    ]
                )
                + "</d>",
            )
        p = parse(extract("file.docx", file.getvalue()))
        self.assertEqual(p["name"], "Jane Doe")
        self.assertEqual(p["skills"], "SQL, Python")
        self.assertEqual(p["achievements"], "Hackathon finalist")

    def test_flags(self):
        flags = assess(
            profile,
            dict(job, description="CGPA 8 and above. We never ask you to send money."),
        )
        self.assertFalse(flags["risk"])
        self.assertIn("CGPA", flags["warnings"][0])
        m = assess(
            profile,
            dict(
                job,
                description="Pay a refundable deposit. 3+ years of engineering experience. Class of 2023.",
            ),
        )
        self.assertTrue(m["risk"])
        self.assertEqual(m["years"], 3)
        self.assertGreaterEqual(len(m["warnings"]), 3)
        self.assertIsNone(assess({}, job)["score"])
        self.assertEqual(import_url(job["url"])["source"], "example.org")


def tearDownModule():
    engine.dispose()
    tmp.cleanup()
