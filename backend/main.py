import hashlib
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Literal
from urllib.parse import quote

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError

from . import email_codes
from .answers import Answers, application_profile, defaults
from .apply import application_data, destination, launch, progress
from .assistant import answer, classify_sections
from .comparison import compare, tailoring_profile
from .db import (
    ApplicationDefaults,
    Event,
    Job,
    Login,
    Resume,
    ResumeProfile,
    Tailored,
    User,
    database,
    init,
)
from .discovery import import_url, is_sales
from .matching import MODEL, assess, evidence
from .resume import extract, parse
from .service import Fields, record, running, scan, scheduler
from .tailoring import ensure_version, preview_version, revision, suggestions
from .verification import recheck, status


@asynccontextmanager
async def lifespan(app):
    init()
    stop = threading.Event()
    threading.Thread(target=scheduler, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
hasher = PasswordHasher()
attempts = defaultdict(deque)
signup_attempts = defaultdict(deque)
signup_lock = threading.Lock()
secure = os.getenv("SECURE_COOKIE") == "1"
origins = os.getenv("ORIGINS", "http://127.0.0.1:3000,http://localhost:3000").split(",")


@app.middleware("http")
async def protect(req: Request, call_next):
    if secure and req.method != "GET" and not req.headers.get("origin"):
        return JSONResponse({"detail": "Origin required"}, 403)
    if req.method != "GET" and (
        req.headers.get("x-orbit") != "1"
        or req.headers.get("origin", origins[0]) not in origins
    ):
        return JSONResponse({"detail": "Origin not allowed"}, 403)
    length = req.headers.get("content-length", "0")
    if not length.isdecimal() or len(length) > 12 or int(length) > 9_000_000:
        return JSONResponse({"detail": "Upload limit is 8 MB"}, 413)
    response = await call_next(req)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    if secure:
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; "
            "object-src 'none'; form-action 'self'; img-src 'self' data: blob:; "
            "style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'"
        )
    return response


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def current(req: Request, db=Depends(database)):
    token = req.cookies.get("orbit")
    if not token:
        raise HTTPException(401, "Sign in to continue")
    session = db.get(Login, digest(token))
    if not session or session.expires < time.time():
        raise HTTPException(401, "Sign in to continue")
    return db.get(User, session.owner)


def owned(db, table, id, u):
    item = db.query(table).filter_by(id=id, owner=u.id).first()
    if not item:
        raise HTTPException(404, "Record not found")
    return item


class Address(BaseModel):
    email: str = Field(max_length=254, pattern=r"^\S+@\S+\.\S+$")


class CodeRequest(Address):
    purpose: Literal["register", "reset"]


class Auth(Address):
    ticket: str = Field("", max_length=64)
    code: str = Field("", max_length=6)
    password: str = Field(min_length=10, max_length=200)
    newPassword: str | None = Field(None, min_length=10, max_length=200)


def signup_enabled():
    return os.getenv("ALLOW_SIGNUP", "1") == "1"


@app.get("/api/auth/options")
def auth_options():
    codes = email_codes.configured()
    return {"allowSignup": signup_enabled() and (codes or os.getenv("ORBIT_HOSTED") != "1"),
            "emailCodes": codes}


@app.post("/api/auth/request-code")
def request_code(data: CodeRequest, req: Request, tasks: BackgroundTasks, db=Depends(database)):
    if data.purpose == "register" and not signup_enabled():
        raise HTTPException(403, "Account creation is disabled")
    if not email_codes.configured():
        raise HTTPException(503, email_codes.UNAVAILABLE)
    email = data.email.lower()
    entry = email_codes.reserve(email, data.purpose, req.client.host)
    exists = db.query(User.id).filter_by(email=email).first() is not None
    # Same response and cooldown whether or not this address has an account.
    if exists == (data.purpose == "reset"):
        tasks.add_task(email_codes.deliver, email, entry)
    return {"ticket": entry.ticket}


def limit_registration(host):
    # A separate budget keeps signup bursts from preventing existing logins.
    now = time.monotonic()
    with signup_lock:
        for key, times in list(signup_attempts.items()):
            while times and times[0] <= now - 300:
                times.popleft()
            if not times:
                del signup_attempts[key]
        if len(signup_attempts[host]) >= 10:
            raise HTTPException(429, "Too many signup attempts. Try again in five minutes.")
        signup_attempts[host].append(now)


@app.post("/api/auth/{mode}")
def auth(mode: str, data: Auth, req: Request, response: Response, db=Depends(database)):
    email = data.email.lower()
    if mode == "register":
        if not signup_enabled():
            raise HTTPException(403, "Account creation is disabled")
        if os.getenv("ORBIT_HOSTED") == "1":
            limit_registration(req.client.host)
        if os.getenv("ORBIT_HOSTED") == "1" or email_codes.configured():
            email_codes.consume(email, mode, data.ticket, data.code)
    if mode == "reset":
        email_codes.consume(email, mode, data.ticket, data.code)
        u = db.query(User).filter_by(email=email).first()
        if not u:
            raise HTTPException(400, email_codes.INVALID)
        u.password = hasher.hash(data.password)
        db.query(Login).filter_by(owner=u.id).delete()
        db.commit()
        response.delete_cookie("orbit")
        return
    failures = attempts[req.client.host]
    while failures and failures[0] < time.time() - 300:
        failures.popleft()
    if len(failures) >= 12:
        raise HTTPException(429, "Try again in five minutes.")
    u = db.query(User).filter_by(email=email).first()
    if mode == "register":
        if u:
            raise HTTPException(409, "Account unavailable. Sign in instead.")
        u = User(email=email, password=hasher.hash(data.password))
        db.add(u)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Account unavailable. Sign in instead.")
    elif mode in ("login", "change"):
        try:
            if not u or not hasher.verify(u.password, data.password):
                raise VerificationError()
        except VerificationError:
            failures.append(time.time())
            raise HTTPException(401, "Incorrect email or password")
        if mode == "change" and data.newPassword:
            u.password = hasher.hash(data.newPassword)
            db.query(Login).filter_by(owner=u.id).delete()
    else:
        raise HTTPException(403, "Account creation is disabled")
    token = secrets.token_urlsafe(32)
    db.add(Login(owner=u.id, digest=digest(token), expires=time.time() + 604800))
    db.commit()
    response.set_cookie(
        "orbit",
        token,
        httponly=True,
        samesite="strict",
        secure=secure,
        max_age=604800,
        path="/",
    )


@app.post("/api/logout")
def logout(req: Request, response: Response, db=Depends(database)):
    db.query(Login).filter_by(digest=digest(req.cookies.get("orbit", ""))).delete()
    db.commit()
    response.delete_cookie("orbit")


@app.get("/api/state")
def state(u=Depends(current), db=Depends(database)):
    def rows(table):
        return db.query(table).filter_by(owner=u.id).order_by(table.id.desc())

    combined = tailoring_profile(db, u)
    return dict(
        email=u.email,
        profile=u.profile,
        auto=bool(u.auto),
        last=u.last_scan,
        report=u.report,
        scanning=u.id in running,
        semantic=MODEL.exists(),
        defaults=defaults(db, u),
        cloud=bool(os.getenv("LLM_API_KEY")),
        jobs=[
            dict(
                **j.fields,
                id=j.id,
                match=j.match,
                created=j.created,
                sales=is_sales(j.fields),
                tailorKey=revision(combined, j.fields)
                if combined.get("name")
                and evidence(combined)
                and j.fields.get("description", "").strip()
                else None,
                availability=(availability := status(j.fields, j.match)),
                applyUrl=destination(j.fields, j.match)
                if availability == "Verified"
                else None,
            )
            for j in rows(Job)
        ],
        events=[
            dict(id=e.id, created=e.created, text=e.text, kind=e.kind, job=e.job)
            for e in rows(Event)
        ],
        resumes=[
            dict(
                id=r.id,
                created=r.created,
                name=r.name,
                generated=r.generated is not None,
            )
            for r in rows(Resume)
            .outerjoin(Tailored, Tailored.resume == Resume.id)
            .with_entities(
                Resume.id,
                Resume.name,
                Resume.created,
                Tailored.resume.label("generated"),
            )
        ],
    )


@app.get("/api/extension/profile")
def extension_profile(u=Depends(current), db=Depends(database)):
    # No browsing history, session tokens, full resume text or job records.
    saved = defaults(db, u)
    profile = application_profile(u.profile or {}, saved, "")
    return dict(
        account=u.email,
        profile=profile,
        rubrik={k: saved[k] for k in ("rubrikHistory", "rubrikOnsite2027") if saved.get(k)},
        resumes=[
            dict(id=r.id, name=r.name)
            for r in db.query(Resume.id, Resume.name)
            .filter_by(owner=u.id).order_by(Resume.id.desc())
        ],
    )


@app.post("/api/autofill")
def save_defaults(data: Answers, u=Depends(current), db=Depends(database)):
    if data.resume:
        owned(db, Resume, data.resume, u)
    # A save from one panel must not erase fields belonging to the other panel.
    merged = {**defaults(db, u), **data.model_dump(exclude_unset=True)}
    try:
        validated = Answers.model_validate(merged)
    except ValueError:
        raise HTTPException(422, "Check the grade and scale before saving.")
    db.merge(ApplicationDefaults(owner=u.id, answers=validated.model_dump()))
    db.commit()


@app.get("/api/jobs/{id}/autofill")
def fill_status(id: int, u=Depends(current), db=Depends(database)):
    owned(db, Job, id, u)
    return progress(u.id, id)


class ApplyRequest(BaseModel):
    resume: int | None = None
    source: int | None = None
    tailorKey: str | None = None
    destination: str


@app.post("/api/jobs/{id}/verify")
def verify_job(id: int, u=Depends(current), db=Depends(database)):
    j = owned(db, Job, id, u)
    result = recheck(j)
    db.commit()
    return {"availability": result}


@app.post("/api/jobs/{id}/apply")
def apply_job(
    id: int, data: ApplyRequest, req: Request, u=Depends(current), db=Depends(database)
):
    hosted = os.getenv("ORBIT_HOSTED") == "1"
    if hosted:
        if not secure or req.headers.get("origin") not in origins:
            raise HTTPException(403, "Open the secure Orbit workspace.")
    elif req.client.host not in {"127.0.0.1", "::1", "testclient"} or req.headers.get(
        "origin"
    ) not in {"http://127.0.0.1:3000", "http://localhost:3000"}:
        raise HTTPException(
            403, "Desktop assistance is only available in the local workspace."
        )
    j = owned(db, Job, id, u)
    url = destination(j.fields, j.match)
    if not url or data.destination != url or status(j.fields, j.match) != "Verified":
        raise HTTPException(
            409, "Unavailable or changed listing. Check the employer page manually."
        )
    if not u.profile.get("name"):
        raise HTTPException(422, "Save your profile first.")
    prefs = defaults(db, u)
    chosen = j.fields.get("resume") or prefs.get("resume")
    selected = tailoring_profile(db, u, data.source)
    if data.source is not None and not data.tailorKey:
        raise HTTPException(409, "Review this tailored PDF first.")
    if data.tailorKey is not None and data.tailorKey != revision(selected, j.fields):
        raise HTTPException(
            409,
            "The job or profile changed. Reopen this job to review the updated resume.",
        )
    available = recheck(j)
    db.commit()
    if available != "Verified" or destination(j.fields, j.match) != url:
        raise HTTPException(
            409,
            "Unable to reconfirm this posting. Autofill stopped. Refresh feeds or check the original listing.",
        )
    temporary = None
    if "resume" in data.model_fields_set:
        chosen = data.resume
    elif data.tailorKey is not None:
        temporary = preview_version(u, j, selected)
        chosen = None
    resume = temporary or (owned(db, Resume, chosen, u) if chosen is not None else None)
    fields = application_profile(
        u.profile, prefs, j.fields.get("location", ""), j.fields.get("verification")
    )
    result = application_data(url, fields, resume) if hosted else launch(url, fields, resume, u.id, j.id)
    db.add(
        Event(
            owner=u.id,
            job=j.id,
            kind="Application preparation",
            text=("Prepared browser autofill for " if hosted else "Started autofill for ")
            + j.fields["company"]
            + (" · " + resume.name if resume else " · No attachment"),
        )
    )
    db.commit()
    return result


@app.post("/api/scan")
def run(tasks: BackgroundTasks, u=Depends(current)):
    if u.id not in running:
        tasks.add_task(scan, u.id)
    return {"started": True}


@app.get("/api/backup")
def backup(u=Depends(current), db=Depends(database)):
    import json
    import zipfile
    from tempfile import SpooledTemporaryFile

    from fastapi.responses import StreamingResponse
    from starlette.background import BackgroundTask

    stream = SpooledTemporaryFile(max_size=8_000_000)
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(
            "workspace.json", json.dumps(state(u, db), ensure_ascii=False, indent=2)
        )
        for r in db.query(Resume).filter_by(owner=u.id).yield_per(1):
            suffix = ".pdf" if r.name.lower().endswith(".pdf") else ".docx"
            z.writestr(f"resumes/{r.id}{suffix}", r.data)
    stream.seek(0)
    return StreamingResponse(
        iter(lambda: stream.read(65536), b""),
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=orbit-backup.zip"},
        background=BackgroundTask(stream.close),
    )


@app.post("/api/auto")
def auto(u=Depends(current), db=Depends(database)):
    u.auto = int(not u.auto)
    db.commit()


@app.post("/api/import")
def lookup(payload: dict[str, str], u=Depends(current)):
    try:
        return import_url(payload["url"])
    except Exception:
        raise HTTPException(
            422,
            "Couldn't read this job. Check the HTTPS link or paste the description manually.",
        )


@app.post("/api/jobs/{id}")
def save(id: int, fields: Fields, u=Depends(current), db=Depends(database)):
    job = owned(db, Job, id, u) if id else None
    if fields.resume:
        owned(db, Resume, fields.resume, u)
    try:
        item = record(db, u, fields, job)
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Job already saved.")
    return item.id


@app.delete("/api/jobs/{id}")
def remove(id: int, u=Depends(current), db=Depends(database)):
    job = owned(db, Job, id, u)
    db.query(Event).filter_by(job=id, owner=u.id).delete()
    db.delete(job)
    db.commit()


@app.post("/api/events/{id}")
def interact(
    id: int, payload: dict[str, str], u=Depends(current), db=Depends(database)
):
    owned(db, Job, id, u)
    if not payload.get("text", "").strip() or len(payload["text"]) > 4000:
        raise HTTPException(422, "Enter an interaction up to 4,000 characters.")
    db.add(
        Event(
            owner=u.id,
            job=id,
            kind=payload.get("kind", "Note")[:40],
            text=payload["text"],
        )
    )
    db.commit()


@app.post("/api/parse")
def upload(
    file: UploadFile, cloud: bool = False, u=Depends(current), db=Depends(database)
):
    data = file.file.read(8_000_001)
    if len(data) > 8_000_000:
        raise HTTPException(413, "Choose a file under 8 MB.")
    try:
        text = extract(file.filename, data)
        profile = parse(text)
    except Exception:
        raise HTTPException(
            422, "Unable to read resume. Use an unlocked, text-based PDF or DOCX."
        )
    if cloud:
        try:
            profile = classify_sections(text, profile)
        except Exception:
            raise HTTPException(
                502, "Cloud extraction failed. Turn off cloud assistance and retry."
            )
    r = Resume(owner=u.id, name=file.filename[:180], data=data)
    db.add(r)
    db.flush()
    db.add(ResumeProfile(resume=r.id, profile=profile))
    db.commit()
    return profile


@app.post("/api/profile")
def profile(data: dict[str, str], u=Depends(current), db=Depends(database)):
    if (
        len(data) > 30
        or sum(map(len, data.values())) > 70000
        or not data.get("name", "").strip()
    ):
        raise HTTPException(
            422, "Provide your name and keep profile under 70,000 characters."
        )
    u.profile = data
    for j in db.query(Job).filter_by(owner=u.id):
        j.match = assess(data, j.fields)
    db.add(Event(owner=u.id, kind="Resume", text="Updated profile and match scores"))
    db.commit()


@app.get("/api/jobs/{id}/resumes")
def recommendations(id: int, u=Depends(current), db=Depends(database)):
    j = owned(db, Job, id, u)
    return compare(db, u, j)


@app.post("/api/tailor/{id}/preview")
def preview_tailor(id: int, source: int | None = None, u=Depends(current), db=Depends(database)):
    import base64

    job = owned(db, Job, id, u)
    selected = tailoring_profile(db, u, source)
    v = preview_version(u, job, selected)
    match = assess(selected, job.fields) if source is not None else job.match
    return dict(name=v.name, pdf=base64.b64encode(v.data).decode("ascii"),
                highlights=v.highlights, suggestions=suggestions(selected, job, v.highlights, match["missing"]),
                baseKey=revision(tailoring_profile(db, u), job.fields), source=source, revision=v.revision)


@app.post("/api/tailor/{id}")
def tailor(
    id: int,
    details: bool = False,
    source: int | None = None,
    expected: str | None = None,
    u=Depends(current),
    db=Depends(database),
):
    j = owned(db, Job, id, u)
    selected = tailoring_profile(db, u, source)
    if expected is not None and expected != revision(selected, j.fields):
        raise HTTPException(409, "The profile or job changed. Review the new preview first.")
    v = ensure_version(db, u, j, selected)
    if details:
        match = assess(selected, j.fields) if source is not None else j.match
        return dict(
            id=v.resume,
            name=db.get(Resume, v.resume).name,
            highlights=v.highlights,
            suggestions=suggestions(selected, j, v.highlights, match["missing"]),
            baseKey=revision(tailoring_profile(db, u), j.fields),
            source=source,
            revision=v.revision,
        )
    return v.resume


@app.get("/api/resumes/{id}")
def download(id: int, preview: bool = False, u=Depends(current), db=Depends(database)):
    r = owned(db, Resume, id, u)
    # Inline viewing is restricted to PDFs generated by Orbit.
    inline = preview and db.query(Tailored.resume).filter_by(owner=u.id, resume=id).first()
    return Response(
        r.data,
        media_type="application/pdf"
        if r.name.lower().endswith(".pdf")
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": ("inline" if inline else "attachment") + "; filename*=UTF-8''"
            + quote(r.name, safe="")
        },
    )


@app.delete("/api/resumes/{id}")
def delete_resume(id: int, u=Depends(current), db=Depends(database)):
    resume = owned(db, Resume, id, u)
    db.query(Tailored).filter_by(owner=u.id, resume=id).delete(synchronize_session=False)
    db.query(ResumeProfile).filter_by(resume=id).delete(synchronize_session=False)
    settings = db.get(ApplicationDefaults, u.id)
    if settings and (settings.answers or {}).get("resume") == id:
        settings.answers = {**settings.answers, "resume": None}
    for job in db.query(Job).filter_by(owner=u.id):
        if job.fields.get("resume") == id:
            job.fields = {**job.fields, "resume": None}
    db.delete(resume)
    db.commit()


class Prompt(BaseModel):
    job: int | None = None
    kind: str = "Search"
    question: str = Field(default="", max_length=2000)
    cloud: bool = False


@app.post("/api/ask")
def ask(data: Prompt, u=Depends(current), db=Depends(database)):
    j = owned(db, Job, data.job, u) if data.job else None
    try:
        return answer(
            u.profile,
            db.query(Job).filter_by(owner=u.id).all(),
            j,
            data.kind,
            data.question,
            data.cloud,
        )
    except Exception:
        raise HTTPException(
            502, "Assistant unavailable. Check model settings or try local mode."
        )
