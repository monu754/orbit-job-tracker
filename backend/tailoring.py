"""Select whole, verified profile statements for a job-specific resume.

The description is a ranking query only. It cannot contribute candidate claims.
"""

import hashlib
import base64
import json
import re
from functools import lru_cache
from threading import Lock
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from .db import Resume, Tailored
from .discovery import is_sales
from .matching import MODEL, embed, evidence
from .resume import contains

RENDER_VERSION = 4
BULLET = re.compile(r"^(?:[●•▪◦]|[-*]\s)\s*")
STOP = set(
    "their for with you and are from your can our have will the that into this through they using these team work other".split()
)
SELL = re.compile(
    r"customer|retention|communicat|coordinat|mentor|revenue|partnership|business|present|collaborat|report|segmentation|placement|organis",
    re.IGNORECASE,
)
BUILD = re.compile(
    r"\b(?:python|sql|git|backend|debug\w*|fastapi|react|mobile|web|REST|code|API\w*|software|platform|mongodb|postgresql|data structures|development)\b",
    re.IGNORECASE,
)
GENERATE = Lock()


def revision(p, j):
    values = [
        RENDER_VERSION,
        MODEL.exists(),
        p,
        j["title"],
        j["company"],
        j["description"],
        is_sales(j),
    ]
    return hashlib.sha256(json.dumps(values, sort_keys=True).encode()).hexdigest()


def tokens(text):
    return (
        set(re.findall(r"[a-z][a-z0-9+#.]{2,}", text.lower().replace(". ", " "))) - STOP
    )


def lines(raw):
    # Rejoin PDF line wraps before ranking. Never truncate a sentence or detach a result from its heading.
    out = []
    for text in raw.splitlines():
        text = text.strip()
        if not text:
            continue
        if (
            out
            and not BULLET.match(text)
            and text[0].islower()
            and not out[-1].endswith((".", "!", "?"))
        ):
            out[-1] += " " + text
        else:
            out.append(text)
    return out


def blocks(raw):
    groups = []
    for text in lines(raw):
        if BULLET.match(text):
            if not groups:
                groups.append(([], []))
            groups[-1][1].append(BULLET.sub("", text))
        else:
            if not groups or groups[-1][1]:
                groups.append(([], []))
            groups[-1][0].append(text)
    return groups


def build_plan(p, j):
    sales = is_sales(j)
    query = j["title"] + "\n" + j["description"]
    terms = tokens(query)
    preferred = SELL if sales else BUILD
    vectors = embed(query) if MODEL.exists() else None

    @lru_cache(maxsize=256)
    def score(text):
        if not text.strip():
            return 0
        words = tokens(text)
        similarity = (
            float((embed(text) @ vectors.T).max()) if vectors is not None else 0
        )
        return (
            5 * similarity
            + min(5, len(words & terms)) * 0.7
            + min(3, len(preferred.findall(text))) * 0.65
        )

    def ranked(items):
        return sorted(items, key=score, reverse=True)

    skills = list(
        dict.fromkeys(
            s.strip() for s in re.split("[,;\n]", p.get("skills", "")) if s.strip()
        )
    )
    # Exact JD terms lead, then adjacent skills with semantic or role relevance.
    skills = sorted(
        skills[:120],
        key=lambda s: (contains(query, s), bool(preferred.search(s)), score(s)),
        reverse=True,
    )
    if sales:
        relevant = [
            s
            for s in skills
            if contains(query, s)
            or SELL.search(s)
            or re.search(
                "analysis|thinking|problem solving|power bi|visualisation|kpi|documentation",
                s,
                re.IGNORECASE,
            )
        ]
        if relevant:
            skills = relevant
    if p.get("_combined"):
        relevant = [s for s in skills if contains(query, s) or (vectors is not None and score(s) >= 2.5)]
        skills = relevant or skills[:6]
    skills = skills[: 10 if sales else 14]
    experience = [
        (head, ranked(bullets)) for head, bullets in blocks(p.get("experience", ""))
    ]
    projects = p.get("_projectBlocks")
    if projects is None:
        projects = blocks(p.get("projects", ""))

    def relevance(group):
        head, bullets = group
        return (
            score(" ".join(head + bullets))
            + max([score(b) for b in bullets] or [0]) * 0.35
        )

    projects = sorted(projects, key=relevance, reverse=True)
    if p.get("_combined"):
        relevant = [
            group for group in projects
            if tokens(" ".join(group[0] + group[1])) & terms
            or (vectors is not None and relevance(group) >= 3)
        ]
        projects = (relevant or projects[:2])[:4]
    projects = [
        (
            head,
            sorted(
                bullets,
                key=lambda b: score(b) + 1.5 * bool(re.search(r"\d+%|\d+ million", b)),
                reverse=True,
            ),
        )
        for head, bullets in projects
    ]
    achievements = lines(p.get("achievements", ""))
    if all(BULLET.match(a) for a in achievements):
        achievements = ranked([BULLET.sub("", a) for a in achievements])
    summary = lines(p.get("summary", ""))
    generated_summary = False
    if not summary and (skills or projects):
        parts = []
        if skills:
            parts.append("Experience with " + ", ".join(skills[:4]) + ".")
        names = [head[0].split("|")[0].strip() for head, _ in projects[:2] if head]
        if names:
            parts.append("Project work includes " + " and ".join(names) + ".")
        summary = [" ".join(parts)]
        generated_summary = True
    plan = {
        "skills": skills,
        "experience": experience,
        "projects": projects,
        "achievements": achievements,
        "education": lines(p.get("education", "")),
        "summary": summary,
        "certifications": lines(p.get("certifications", "")),
    }
    track = "Sales" if sales else "Technical"
    plan["sections"] = (
        [
            "summary",
            "achievements",
            "experience",
            "skills",
            "projects",
            "education",
            "certifications",
        ]
        if sales
        else [
            "summary",
            "education",
            "skills",
            "experience",
            "projects",
            "achievements",
            "certifications",
        ]
    )
    highlights = {
        "track": track,
        "skills": skills[:6],
        "projects": [head[0].split("|")[0].strip() for head, _ in projects if head],
        "sources": p.get("_sources", []),
        "projectSources": {
            head[0].split("|")[0].strip(): p.get("_projectSources", {}).get(
                head[0].split("|")[0].strip().casefold(), []
            )
            for head, _ in projects if head
        },
        "generatedSummary": generated_summary,
        "lead": achievements[0]
        if sales and achievements
        else next((b[0] for _, b in experience if b), ""),
    }
    return plan, highlights


def pdf_bytes(profile, job, plan):
    from .resume_layout import render_resume

    return render_resume(profile, plan)


def suggestions(profile, job, highlights, missing=None):
    """Review prompts only. Never insert skills or outcomes from a posting into the PDF."""
    prompts = []
    sales = is_sales(job.fields)
    if missing is None:
        missing = job.match.get("missing", [])
    if missing:
        prompts.append(
            "Check whether "
            + ", ".join(missing[:4])
            + " "
            + ("is" if len(missing) == 1 else "are")
            + " required. Add a concrete example only for skills you have used."
        )
    projects = highlights["projects"]
    if projects:
        prompts.append(
            "For "
            + projects[0]
            + (
                ", describe the customer decision your analysis could inform and distinguish projected impact from actual results."
                if sales
                else ", specify the component you built, how you tested it and any measured improvement you can document."
            )
        )
    if sales:
        if re.search(
            r"prospect|outreach|cold call|lead generation",
            job.fields["description"],
            re.IGNORECASE,
        ):
            prompts.append(
                "The role involves outreach. If you contacted participants or employers, describe the audience, channel and verified response count. Keep campus work distinct from paid sales."
            )
        else:
            prompts.append(
                "Show how you handled a stakeholder request or explained a finding. Include an audience size or outcome if you have records."
            )
    elif not profile.get("github") and not profile.get("portfolio"):
        prompts.append(
            "Add a working repository or portfolio link for a relevant project if you can share it publicly."
        )
    elif re.search(
        r"debug|test|reliab|quality", job.fields["description"], re.IGNORECASE
    ):
        prompts.append(
            "Describe one bug you diagnosed and the test you used to verify the fix. Include the effect on users if measured."
        )
    elif not projects:
        prompts.append(
            "Add a relevant project with your contribution, technology choices and a result you can verify."
        )
    if not profile.get("email") or not profile.get("phone"):
        prompts.append(
            "Check the contact section and add any missing email address or phone number you want recruiters to use."
        )
    if not prompts:
        prompts.append(
            "Add a measurable result to your most relevant work example, if you can document it."
        )
    return prompts


def ensure_version(db, user, job, profile=None):
    profile = user.profile if profile is None else profile
    if not evidence(profile) or not profile.get("name"):
        raise HTTPException(422, "Save a profile with resume details first.")
    if not job.fields.get("description", "").strip():
        raise HTTPException(422, "Add a job description to tailor this resume.")
    key = revision(profile, job.fields)
    with GENERATE:
        found = db.get(Tailored, (user.id, key))
        if found:
            return found
        plan, highlights = build_plan(profile, job.fields)
        name = profile["name"].strip()[:120] + " - Resume.pdf"
        name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "-", name)
        version = Resume(
            owner=user.id, name=name, data=pdf_bytes(profile, job.fields, plan)
        )
        try:
            db.add(version)
            db.flush()
            row = Tailored(
                owner=user.id, revision=key, resume=version.id, highlights=highlights
            )
            db.add(row)
            db.commit()
            return row
        except IntegrityError:
            db.rollback()
            found = db.get(Tailored, (user.id, key))
            if found:
                return found
            raise


def preview_version(user, job, profile=None):
    """Render a temporary PDF without adding a resume to the workspace."""
    profile = user.profile if profile is None else profile
    if not evidence(profile) or not profile.get("name"):
        raise HTTPException(422, "Save a profile with resume details first.")
    if not job.fields.get("description", "").strip():
        raise HTTPException(422, "Add a job description to tailor this resume.")
    with GENERATE:
        plan, highlights = build_plan(profile, job.fields)
        name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "-", profile["name"].strip()[:120]) + " - Resume.pdf"
        return SimpleNamespace(name=name, data=pdf_bytes(profile, job.fields, plan),
                               highlights=highlights, revision=revision(profile, job.fields))
