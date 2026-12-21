"""Private desktop integration. Browser input travels over a local pipe only."""

import base64
import json
import os
import re
import subprocess
import threading
import time
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
lock = threading.BoundedSemaphore(3)
results = {}
guard = threading.Lock()


def progress(owner, job_id):
    with guard:
        entry = results.get((owner, job_id))
        return entry[1] if entry and entry[0] > time.monotonic() else None


def update(owner, job_id, result):
    with guard:
        now = time.monotonic()
        for key in [k for k, (end, _) in results.items() if end <= now]:
            results.pop(key)
        results[(owner, job_id)] = (now + 600, result)


def browser_destination(fields):
    """Use only a verified provider's posting ID, never a user-supplied redirect."""
    proof = fields.get("verification") or {}
    board, job = proof.get("board", ""), proof.get("posting", "")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", board):
        return None
    if proof.get("source") == "Greenhouse" and re.fullmatch(r"[0-9]+", job):
        return f"https://job-boards.greenhouse.io/embed/job_app?for={board}&token={job}"
    if proof.get("source") == "Lever" and re.fullmatch(
        r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", job
    ):
        return f"https://jobs.lever.co/{board}/{job}/apply"
    return None


def destination(fields, match):
    hosted = os.getenv("ORBIT_HOSTED") == "1"
    if (
        (not hosted and os.getenv("ORBIT_LOCAL_APPLY") != "1")
        or match.get("risk")
        or fields.get("inactive")
    ):
        return None
    if fields.get("deadline") and fields["deadline"] < date.today().isoformat():
        return None
    if hosted:
        return browser_destination(fields)
    url = fields.get("url", "")
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != parts.hostname:
        return None
    path = parts.path.rstrip("/")
    if parts.hostname in {"stripe.com", "www.stripe.com"}:
        listing = re.fullmatch(r"/careers/(?:apply|listing)/[\w-]+/(\d+)", path)
        if listing:
            return (
                "https://job-boards.greenhouse.io/embed/job_app?for=stripe&token="
                + listing[1]
            )
    if parts.hostname == "job-boards.greenhouse.io" and path == "/embed/job_app":
        params = parse_qs(parts.query)
        board = params.get("for", [""])[0]
        jid = params.get("token", [""])[0]
        if re.fullmatch(r"[\w-]+", board) and re.fullmatch(r"\d+", jid):
            return f"https://job-boards.greenhouse.io/embed/job_app?for={board}&token={jid}"
    if parts.hostname == "job-boards.greenhouse.io" and re.fullmatch(
        r"/[\w-]+/jobs/\d+", path
    ):
        return f"https://job-boards.greenhouse.io{path}#app"
    if parts.hostname == "jobs.lever.co" and re.fullmatch(
        r"/[\w-]+/[0-9a-f-]{36}(?:/apply)?", path
    ):
        return "https://jobs.lever.co" + path.removesuffix("/apply") + "/apply"
    token = parse_qs(parts.query).get("gh_jid", [""])[0]
    if not re.fullmatch(r"[0-9]{4,14}", token):
        return None
    if (
        parts.hostname == "www.rubrik.com"
        and path == "/company/careers/departments/job." + token
    ):
        proof = fields.get("verification") or {}
        if (
            proof.get("board") == "rubrik"
            and proof.get("source") == "Greenhouse"
            and proof.get("posting") == token
            and parse_qs(parts.query).get("gh_jid") == [token]
        ):
            return f"https://job-boards.greenhouse.io/embed/job_app?for=rubrik&token={token}"
        return None
    if parts.hostname in {"stripe.com", "www.stripe.com"} and path == "/jobs/search":
        return (
            f"https://job-boards.greenhouse.io/embed/job_app?for=stripe&token={token}"
        )
    if parts.hostname in {"databricks.com", "www.databricks.com"} and (
        path == "/company/careers/open-positions/job"
        or re.fullmatch(r"/company/careers/[\w-]+/[\w-]+-" + token, path)
    ):
        return f"https://www.databricks.com{path}?gh_jid={token}"
    paths = {
        "www.okta.com": "/company/careers/job-listing",
        "www.mongodb.com": "/careers/job",
        "www.coinbase.com": "/careers/positions/" + token,
        "careers.airbnb.com": "/positions/" + token,
        "www.samsara.com": "/company/careers/roles/" + token,
        "jobs.elastic.co": "/jobs",
    }
    if paths.get(parts.hostname) == path:
        return f"https://{parts.hostname}{parts.path}?gh_jid={token}"
    return None


def application_data(target, profile, resume):
    payload = {
        "url": target,
        "profile": profile,
    }
    if resume:
        suffix = "pdf" if resume.name.lower().endswith(".pdf") else "docx"
        payload["resume"] = {
            "name": "Resume." + suffix,
            "data": base64.b64encode(resume.data).decode(),
        }
    return payload


def launch(target, profile, resume, owner, job_id):
    if (progress(owner, job_id) or {}).get("pending"):
        raise HTTPException(409, "Autofill is already running for this job.")
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Close another assisted browser window first.")
    try:
        payload = application_data(target, profile, resume)
        process = subprocess.Popen(
            ["node", str(ROOT / "backend" / "apply.cjs")],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except OSError:
        lock.release()
        raise HTTPException(503, "Node is unavailable. Open the listing manually.")

    pending = {"pending": True, "started": True}
    update(owner, job_id, pending)

    def monitor():
        try:
            with process.stdout as out:
                line = out.readline()
                report = json.loads(line)
                update(owner, job_id, {"started": True, "pending": False, **report})
        except (OSError, ValueError, TypeError):
            update(owner, job_id, {"pending": False, "reason": "closed", "filled": []})
        finally:
            process.wait()
            lock.release()

    threading.Thread(target=monitor, daemon=True).start()
    try:
        with process.stdin as pipe:
            pipe.write(json.dumps(payload).encode())
        return pending
    except OSError:
        pass
    raise HTTPException(
        503,
        "Could not open the desktop browser. Install Playwright Chromium or open the listing manually.",
    )
