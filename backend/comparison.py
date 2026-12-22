"""Compare source files with one consistent job vocabulary across all versions."""

from fastapi import HTTPException

from .db import Resume, ResumeProfile, Tailored
from .discovery import is_sales
from .matching import MODEL, SALES_TERMS, embed, evidence
from .resume import TERMS, contains, extract, parse
from .tailoring import blocks, build_plan, suggestions, tokens
import re


def sources(db, owner):
    return (
        db.query(Resume.id, Resume.name, ResumeProfile.profile)
        .outerjoin(Tailored, Tailored.resume == Resume.id)
        .outerjoin(ResumeProfile, ResumeProfile.resume == Resume.id)
        .filter(Resume.owner == owner, Tailored.resume.is_(None))
        .order_by(Resume.id.desc())
    )


def parsed(db, row):
    if row.profile is not None:
        return row.profile
    # Earlier installations saved files without retaining their structured sections.
    original = db.get(Resume, row.id)
    try:
        return parse(extract(row.name, original.data))
    except Exception:
        return {}


def selected_profile(db, user, source):
    if source is None:
        return user.profile
    row = sources(db, user.id).filter(Resume.id == source).first()
    if not row:
        raise HTTPException(404, "Original resume not found.")
    profile = parsed(db, row)
    if not evidence(profile):
        raise HTTPException(
            422, "Review the uploaded document and its section headings first."
        )
    # No cross-file merging of projects or employment history.
    return {
        **profile,
        "_source": source,
        **{
            k: user.profile.get(k, "")
            for k in (
                "name",
                "email",
                "phone",
                "location",
                "linkedin",
                "github",
                "portfolio",
            )
        },
    }


def tailoring_profile(db, user, source=None):
    """Combine only project and skill evidence from original uploads."""
    base = selected_profile(db, user, source)
    originals = [(row, parsed(db, row)) for row in sources(db, user.id)]
    if not originals:
        return base
    profiles = [(None, base)] + originals
    skills = {}
    projects = {}
    for row, profile in profiles:
        for skill in re.split(r"[,;\n]", profile.get("skills", "")):
            if skill.strip():
                skills.setdefault(skill.strip().casefold(), skill.strip())
        for head, bullets in blocks(profile.get("projects", "")):
            if not head:
                continue
            key = re.sub(r"\s+", " ", head[0].split("|")[0]).strip().casefold()
            if key not in projects:
                projects[key] = [head, [], []]
            _, saved, origins = projects[key]
            for bullet in bullets:
                if bullet.casefold() not in {b.casefold() for b in saved}:
                    saved.append(bullet)
            if row and row.name not in origins:
                origins.append(row.name)
    project_text = []
    for head, bullets, _ in projects.values():
        project_text.extend(head)
        project_text.extend("• " + bullet for bullet in bullets)
    return {
        **base,
        "skills": ", ".join(skills.values()),
        "projects": "\n".join(project_text),
        "_projectBlocks": [[head, bullets] for head, bullets, _ in projects.values()],
        "_combined": True,
        "_projectSources": {key: value[2] for key, value in projects.items()},
        "_sources": [row.name for row, profile in originals if evidence(profile)],
    }


def compare(db, user, job):
    j = job.fields
    if not j["description"].strip():
        return []
    profiles = [(row, parsed(db, row)) for row in sources(db, user.id)]
    query = j["title"] + "\n" + j["description"]
    vocabulary = TERMS + (SALES_TERMS if is_sales(j) else [])
    vocabulary += [
        s.strip()
        for _, p in profiles
        for s in p.get("skills", "").split(",")
        if s.strip()
    ]
    terms = list({s.lower(): s for s in vocabulary if contains(query, s)}.values())
    query_words = tokens(query)
    vectors = embed(query) if MODEL.exists() else None
    results = []
    for row, p in profiles:
        cv = evidence(p)
        if not cv:
            results.append(
                dict(
                    id=row.id,
                    name=row.name,
                    score=None,
                    matched=[],
                    missing=[],
                    suggestions=[
                        "Add standard Skills, Experience or Projects headings and upload a text-based document."
                    ],
                )
            )
            continue
        hits = [s for s in terms if contains(cv, s)]
        missing = [s for s in terms if s not in hits]
        similarity = (
            max(0, min(1, float((vectors @ embed(cv).T).max(axis=1).mean())))
            if vectors is not None
            else len(tokens(cv) & query_words) / max(1, len(query_words))
        )
        score = (
            round(60 * len(hits) / len(terms) + 40 * similarity)
            if terms
            else round(100 * similarity)
        )
        _, highlights = build_plan(p, j)
        changes = suggestions(p, job, highlights, missing)
        if hits and not any(
            contains(p.get("experience", "") + " " + p.get("projects", ""), s)
            for s in hits
        ):
            changes.insert(
                0,
                "Show where you used "
                + hits[0]
                + " in a project or work example, if applicable.",
            )
        if p.get("email", "").casefold() != user.profile.get("email", "").casefold():
            changes.insert(
                0,
                "Confirm the email address. This file and your saved profile have different contact details.",
            )
        results.append(
            dict(
                id=row.id,
                name=row.name,
                score=score,
                matched=hits,
                missing=missing,
                suggestions=changes,
            )
        )
    return sorted(
        results,
        key=lambda r: r["score"] if r["score"] is not None else -1,
        reverse=True,
    )
