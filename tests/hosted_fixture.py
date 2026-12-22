"""Local-only synthetic workspace for the Chromium hosted Apply test."""
import os
import sys
import zipfile
from io import BytesIO
from pathlib import Path

import uvicorn

tmp, site = map(Path, sys.argv[1:])
assert tmp.name.startswith("orbit-apply-") and site.joinpath("index.html").exists()
from reportlab.pdfgen import canvas

sample = canvas.Canvas(str(tmp / "sample-resume.pdf"))
for index, line in enumerate([
    "Test Person", "test@example.org", "Skills", "Python, SQL",
    "Projects", "Built and tested Python services with SQL.",
]):
    sample.drawString(72, 760 - index * 20, line)
sample.save()
origin = "http://127.0.0.1:18012"
os.environ.update(
    DATABASE_URL=f"sqlite:///{tmp.as_posix()}/test.db", ORIGINS=origin,
    ORBIT_HOSTED="1", ALLOW_SIGNUP="1", SECURE_COOKIE="1",
    ORBIT_AUTH_URL="https://example.org/auth",
    ORBIT_LOCAL_APPLY="0", GREENHOUSE="", LEVER="", LLM_API_KEY="",
)
from backend import discovery, main
from backend import service
from backend.db import init, Session, User, ApplicationDefaults
from backend.hosted import attach
from backend.service import record, Fields
from backend.verification import proof

init()
item = dict(company="Test Co", title="Software Engineering Intern",
            description="Build and test Python and SQL services.", location="Bengaluru, India",
            url="https://job-boards.greenhouse.io/rubrik/jobs/8166537",
            source="Greenhouse", feed="rubrik", posting="8166537")

def posting(board, lever, single):
    assert (board, lever, single) == ("rubrik", False, "8166537")
    return [item]

discovery.fetch = posting
def fixture_discovery(extra=None, on_batch=None):
    if on_batch:
        on_batch([item])
    return [item], []

service.discover = fixture_discovery
main.email_codes.deliver = lambda email, entry: setattr(entry, "ready", True)
def verify_fixture(email, code):
    # Allow the browser to exercise reset immediately after signup.
    main.email_codes._sends.clear()
    return code == "012345"

main.email_codes.verify_identity = verify_fixture
with Session() as db:
    user = User(email="test@example.org", password=main.hasher.hash("fixture-password"),
                auto=0, profile=dict(name="Test Person", email="test@example.org",
                skills="Python, SQL", phone="+91 8000011111", year="2027",
                linkedin="https://linkedin.com/in/example", portfolio="https://example.org", location="Bengaluru, India",
                experience="Engineering Intern at Test Co. Wrote Python services."))
    db.add(user)
    db.flush()
    db.add(ApplicationDefaults(owner=user.id, answers=dict(
        cgpa="8.7", gradeScale="10", codeforcesRating="1500", codechefRating="1600",
        school="Test University", degree="BSc", major="Computer Science", employer="Test Co",
        title="Engineering Intern", currentEmployer="Example Labs", country="India",
        eligibleIndia="Yes", sponsorIndia="No", start="Q2 2027", deadline="No active deadlines",
        rubrikHistory="No", rubrikOnsite2027="Yes")))
    record(db, user, Fields(**item), auto=True, verification=proof(item))
    db.commit()

app = attach(main.app, main.current, origin, str(site))
download = next(route.endpoint for route in app.routes if route.path == "/api/extension")
with zipfile.ZipFile(BytesIO(download(user).body)) as archive:
    archive.extractall(tmp / "extension")
uvicorn.run(app, host="127.0.0.1", port=18012, log_level="error")
