import hashlib
import os
import threading
import time
from datetime import date
from typing import Literal
from urllib.parse import parse_qs, urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .db import Event, Job, Session, User
from .answers import discovery_data
from .discovery import GREENHOUSE, LEVER, discover, url_ok
from .matching import assess
from .verification import TTL, proof, same_post, status

STAGES = [
    "Discovered",
    "Saved",
    "Interested",
    "Ready to Apply",
    "Applied",
    "Assessment",
    "Interview",
    "HR Discussion",
    "Offer",
    "Rejected",
    "Withdrawn",
]


class Fields(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, str_max_length=500)
    title: str = Field(min_length=1)
    company: str = Field(min_length=1)
    category: Literal["auto", "sales", "technical"] = "auto"
    url: str = Field(default="", max_length=3000)
    description: str = Field(default="", max_length=50000)
    location: str = ""
    salary: str = ""
    type: str = "Unspecified"
    source: str = "Manual"
    feed: str = ""
    inactive: bool = False
    status: str = "Saved"
    applied: str = ""
    deadline: str = ""
    interview: str = ""
    assessment: str = ""
    followup: str = ""
    notes: str = Field(default="", max_length=10000)
    recruiter: str = ""
    resume: int | None = None
    history: list[str] = []

    @field_validator("url")
    @classmethod
    def check_url(cls, v):
        if v and not url_ok(v):
            raise ValueError("Use an HTTPS link")
        return v

    @field_validator("status")
    @classmethod
    def check_stage(cls, v):
        if v not in STAGES:
            raise ValueError("Unknown status")
        return v

    @field_validator("applied", "deadline", "interview", "assessment", "followup")
    @classmethod
    def check_date(cls, v):
        from datetime import datetime

        if v:
            datetime.fromisoformat(v)
        return v


def fingerprint(f):
    url = urlsplit(f["url"])
    query = parse_qs(url.query)
    ids = {
        k: q
        for k, q in query.items()
        if not k.lower().startswith(("utm_", "ref", "source", "trk", "gh_src"))
    }
    value = (
        (url.netloc.lower() + url.path.rstrip("/") + str(sorted(ids.items())))
        if url.netloc
        else "|".join(f[k].casefold() for k in ("company", "title", "location"))
    )
    return hashlib.sha256(value.encode()).hexdigest()


def record(db, user, fields, job=None, auto=False, verification=None):
    f = fields.model_dump()
    # The browser may edit notes and stages, but cannot mint a check or reopen a posting.
    old = job.fields if job else {}
    unchanged = same_post(f, old)
    f["verification"] = (
        verification if auto else old.get("verification") if unchanged else None
    )
    f["inactive"] = bool(unchanged and old.get("inactive"))
    if auto:
        f["feedDeadline"] = f["deadline"]
    elif unchanged:
        f["feedDeadline"] = old.get("feedDeadline", "")
        f["expiredAt"] = old.get("expiredAt")
    if not auto and unchanged:
        f["feed"] = old.get("feed", "")
        f["source"] = old.get("source", "Manual")
    key = fingerprint(f)
    duplicate = db.query(Job).filter_by(owner=user.id, fingerprint=key).first()
    if duplicate and duplicate != job:
        if auto:
            changes = {"feed": f["feed"], "inactive": False, "source": f["source"]}
            previous = duplicate.fields
            # Follow employer extensions unless the applicant entered a different personal deadline.
            old_deadline = previous.get(
                "feedDeadline",
                (previous.get("verification") or {}).get("until", "")[:10],
            )
            if not previous.get("deadline") or previous["deadline"] == old_deadline:
                changes["deadline"] = f["deadline"]
            changes["feedDeadline"] = f["deadline"]
            if duplicate.fields["status"] == "Discovered":
                changes.update(
                    {
                        k: f[k]
                        for k in ("type", "salary")
                        if not duplicate.fields[k]
                        or duplicate.fields[k] == "Unspecified"
                        or (
                            k == "salary"
                            and f[k]
                            and duplicate.fields[k] in f["description"]
                            and (
                                duplicate.fields[k] in f[k] or " base + up to " in f[k]
                            )
                        )
                    }
                )
            if duplicate.fields["status"] == "Discovered":
                changes.update(
                    {
                        k: f[k]
                        for k in ("title", "company", "location", "url", "description")
                    }
                )
            changes["verification"] = (
                verification if same_post({**duplicate.fields, **changes}, f) else None
            )
            if any(duplicate.fields.get(k) != v for k, v in changes.items()):
                recalc = any(
                    duplicate.fields.get(k) != changes.get(k, duplicate.fields.get(k))
                    for k in ("title", "location", "description")
                )
                duplicate.fields = {**duplicate.fields, **changes}
                if recalc:
                    duplicate.match = assess(user.profile, duplicate.fields, use_semantic=not auto)
            return None
        raise HTTPException(409, "This listing is already in your workspace.")
    if not job:
        job = Job(owner=user.id)
        db.add(job)
    if f["status"] in STAGES[4:10] and not f["applied"]:
        f["applied"] = date.today().isoformat()
    f["history"] = list(dict.fromkeys([*old.get("history", []), f["status"]]))
    if f["applied"] and "Applied" not in f["history"]:
        f["history"].append("Applied")
    job.fields = f
    job.fingerprint = key
    if any(
        f[k] != old.get(k) for k in ("title", "description", "location", "category")
    ):
        job.match = assess(user.profile, f, use_semantic=not auto)
    db.flush()
    if not auto:
        action = f["status"] if old.get("status") != f["status"] else "Edited"
        db.add(
            Event(
                owner=user.id,
                job=job.id,
                kind="Application",
                text=f"{action} · {f['title']} at {f['company']}",
            )
        )
    return job


lock = threading.Lock()
running = set()
hosted_scan_slot = threading.Semaphore(1)


def scan(uid):
    with lock:
        if uid in running:
            return
        running.add(uid)
    hosted = os.getenv("ORBIT_HOSTED") == "1"
    if hosted:
        hosted_scan_slot.acquire()
    try:
        checked_at = time.time()
        with Session() as db:
            settings = discovery_data(db, uid).get("preferences", {})
            extra = settings.get("boards", {})
        count = 0
        active = set()
        received = False

        def publish(items):
            nonlocal count, received
            received = True
            with Session() as db:
                user = db.get(User, uid)
                for item in items:
                    try:
                        fields = Fields(**{**item, "status": "Discovered"})
                    except ValueError:
                        continue
                    active.add(fingerprint(fields.model_dump()))
                    check = proof(item, item.get("_checkedAt", time.time())) if item.get("posting") and item.get("feed") else None
                    if record(db, user, fields, auto=True, verification=check):
                        count += 1
                        # Make results visible while slower employer feeds are still running.
                        if count == 1 or count % 10 == 0:
                            db.commit()
                db.commit()

        items, errors = discover(extra, on_batch=publish)
        if not received:
            publish(items)
        with Session() as db:
            user = db.get(User, uid)
            checked = set(GREENHOUSE + LEVER + extra.get("greenhouse", []) + extra.get("lever", [])) - set(errors) - {""}
            verified = 0
            expired = 0
            newly_expired = 0
            for job in db.query(Job).filter_by(owner=uid):
                board = job.fields.get("feed")
                if job.fingerprint not in active and board in checked | set(errors):
                    job.fields = {
                        **job.fields,
                        "inactive": board in checked
                        or job.fields.get("inactive", False),
                        "verification": None,
                    }
                state = status(job.fields, job.match)
                if state in ("Closed", "Expired"):
                    expired += 1
                    if not job.fields.get("expiredAt"):
                        job.fields = {**job.fields, "expiredAt": checked_at}
                        newly_expired += 1
                elif state == "Verified" and job.fields.get("expiredAt"):
                    job.fields = {**job.fields, "expiredAt": None}
                if state == "Verified":
                    verified += 1
            user.last_scan = time.time()
            user.report = dict(
                new=count,
                unavailable=errors,
                found=verified,
                expired=expired,
                newlyExpired=newly_expired,
            )
            db.add(
                Event(
                    owner=uid,
                    kind="Discovery",
                    text=f"{verified} verified · {newly_expired} moved to Expired · {len(errors)} feeds unavailable",
                )
            )
            db.commit()
    finally:
        if hosted:
            hosted_scan_slot.release()
        with lock:
            running.discard(uid)


def scheduler(stop):
    while not stop.wait(60):
        with Session() as db:
            ids = [
                u.id
                for u in db.query(User).filter(
                    User.auto == 1, User.last_scan < time.time() - TTL + 300
                )
            ]
        for uid in ids:
            try:
                scan(uid)
            except Exception:
                import logging

                logging.exception("Discovery failed")
