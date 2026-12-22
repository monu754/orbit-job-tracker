"""Temporary loopback backend. Mock only the employer and browser launch."""

import os
from pathlib import Path

import uvicorn

from backend import discovery, main, service
from backend.resume import extract, render

assert "e2e-" in os.environ["DATABASE_URL"]
folder = Path(os.environ["DATABASE_URL"].removeprefix("sqlite:///")).parent
for filename, skills, experience in [
    ("Engineer", "Python, SQL", "Built a Python web service."),
    ("Sales", "Outreach, CRM, Reporting", "Organized outreach for 32 participants."),
]:
    (folder / (filename + ".pdf")).write_bytes(
        render(dict(name="Test Person", skills=skills, experience=experience), "")
    )


def posting(board, lever=False, single=""):
    assert board == "sample" and single in {"123", "456"}
    sales = single == "123"
    return [
        dict(
            title="Sales Development Representative" if sales else "Python Engineer",
            company="Mock" if sales else "Example",
            location="",
            description="Customer outreach and SQL reporting"
            if sales
            else "Python, SQL, Kubernetes",
            posting=single,
            feed=board,
            source="Greenhouse",
            url=f"https://job-boards.greenhouse.io/sample/jobs/{single}",
        )
    ]


def launch(url, fields, resume, *args):
    assert fields["cgpa"] == "8.75" and fields["codeforcesRating"] == "1350"
    assert (
        fields["codechefRating"] == "Unrated"
        and fields["currentEmployer"] == "Example Labs"
    )
    assert "rubrikHistory" not in fields and "rubrikOnsite2027" not in fields
    assert url.endswith("/123#app") and resume.name == "Test Person - Resume.pdf"
    text = extract("draft.pdf", resume.data)
    assert "TEST PERSON" in text
    assert "Sales Development Representative" not in text and "Mock" not in text
    assert "Customer outreach" not in text
    assert "32 participants" in text and "Python web service" not in text
    return dict(started=True, pending=True)


discovery.fetch = posting
service.GREENHOUSE = ["sample"]
scans = iter([[], posting("sample", single="123")])
service.discover = lambda: (next(scans, []), [])
main.launch = launch
uvicorn.run(main.app, host="127.0.0.1", port=18011, log_level="error")
