"""Select whole, verified profile statements for a job-specific resume.

The description is a ranking query only. It cannot contribute candidate claims.
"""

import hashlib
import io
import json
import re
from functools import lru_cache
from pathlib import Path
from threading import Lock

from fastapi import HTTPException
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy.exc import IntegrityError

from .db import Resume, Tailored
from .discovery import is_sales
from .matching import MODEL, embed, evidence
from .resume import contains

RENDER_VERSION = 1
BULLET = re.compile(r"^(?:[●•▪◦]|[-*]\s)\s*")
STOP = set(
    "their for with you and are from your can our have will the that into this through they using these team work other".split()
)
SELL = re.compile(
    r"customer|retention|communicat|coordinat|mentor|revenue|partnership|business|present|collaborat|report|segmentation|placement|organis",
    re.I,
)
BUILD = re.compile(
    r"\b(?:python|sql|git|backend|debug\w*|fastapi|react|mobile|web|REST|code|API\w*|software|platform|mongodb|postgresql|data structures|development)\b",
    re.I,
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
                re.I,
            )
        ]
        if relevant:
            skills = relevant
    skills = skills[: 10 if sales else 14]
    experience = [
        (head, ranked(bullets)) for head, bullets in blocks(p.get("experience", ""))
    ]
    projects = blocks(p.get("projects", ""))

    def relevance(group):
        head, bullets = group
        return (
            score(" ".join(head + bullets))
            + max([score(b) for b in bullets] or [0]) * 0.35
        )

    projects = sorted(projects, key=relevance, reverse=True)[: 2 if sales else 3]
    projects = [
        (
            [re.sub(r"\s*\|\s*github\s*$", "", line, flags=re.I) for line in head],
            sorted(
                bullets,
                key=lambda b: score(b) + 1.5 * bool(re.search(r"\d+%|\d+ million", b)),
                reverse=True,
            )[:2],
        )
        for head, bullets in projects
    ]
    achievements = lines(p.get("achievements", ""))
    if all(BULLET.match(a) for a in achievements):
        achievements = ranked([BULLET.sub("", a) for a in achievements])[
            : 4 if sales else 3
        ]
    plan = {
        "skills": skills,
        "experience": experience,
        "projects": projects,
        "achievements": achievements,
        "education": lines(p.get("education", "")),
        "summary": lines(p.get("summary", "")),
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
        "lead": achievements[0]
        if sales and achievements
        else next((b[0] for _, b in experience if b), ""),
    }
    return plan, highlights


@lru_cache(maxsize=1)
def fonts():
    for folder, base, suffix in [
        ("C:/Windows/Fonts", "arial", "bd"),
        ("/usr/share/fonts/truetype/dejavu", "DejaVuSans", "-Bold"),
    ]:
        if Path(folder, base + ".ttf").exists():
            for alias, face in [("ResumeText", base), ("ResumeBold", base + suffix)]:
                pdfmetrics.registerFont(TTFont(alias, str(Path(folder, face + ".ttf"))))
            return "ResumeText", "ResumeBold"
    return "Helvetica", "Helvetica-Bold"


def pdf_bytes(profile, job, plan):
    regular, bold = fonts()
    width, height = A4
    left, right = 38, width - 38
    accent = "#006650"
    ink = "#152D38"
    for size in [11, 10.6, 10.2, 9.8, 9.4, 9, 8.6]:
        y = height - 31
        stream = io.BytesIO()
        c = Canvas(stream, pagesize=A4)
        c.setAuthor(profile["name"])
        c.setTitle(profile["name"] + " | " + job["title"])

        def reserve(space):
            nonlocal y
            if y - space < 32:
                c.showPage()
                y = height - 32

        def write(text, *, strong=False, gap=0, pt=size, color=ink, bullet=False):
            nonlocal y
            if not text:
                return
            font = bold if strong else regular
            x = left + (12 if bullet else 0)
            wrapped = simpleSplit(text, font, pt, right - x)
            reserve(gap + min(3, len(wrapped)) * pt * 1.24)
            y -= gap
            for i, line in enumerate(wrapped):
                reserve(pt * 1.24)
                y -= pt * 1.24
                c.setFont(font, pt)
                c.setFillColor(color)
                if bullet and not i:
                    c.drawString(left, y, "•")
                c.drawString(x, y, line)

        write(profile["name"], strong=True, pt=21)
        # Explicit target label keeps the advertised position distinct from employment history.
        write(
            "Application for "
            + job["title"]
            + "  |  "
            + job["company"].removesuffix(" Job Board"),
            strong=True,
            color=accent,
            gap=2,
        )
        write(
            "   |   ".join(
                profile[k] for k in ["location", "email", "phone"] if profile.get(k)
            ),
            pt=9.8,
            gap=3,
        )
        x = left
        for key in ("linkedin", "github", "portfolio"):
            url = profile.get(key, "").strip()
            if not url:
                continue
            label = re.sub(r"^https?://(?:www\.)?", "", url).rstrip("/")
            link = url if "://" in url else "https://" + url
            w = pdfmetrics.stringWidth(label, regular, 9.3)
            if w > right - left:
                label = {
                    "linkedin": "LinkedIn",
                    "github": "GitHub",
                    "portfolio": "Portfolio",
                }[key]
                w = pdfmetrics.stringWidth(label, regular, 9.3)
            if x + w > right:
                x = left
            if x == left:
                y -= 14
            c.setFillColor(accent)
            c.setFont(regular, 9.3)
            c.drawString(x, y, label)
            if link.startswith("https://") and not re.search(r"\s", link):
                c.linkURL(link, (x, y - 2, x + w, y + 10), relative=0)
            x += w + 16

        for section in plan["sections"]:
            if not plan[section]:
                continue
            reserve(60)
            heading = {
                "skills": "Relevant skills",
                "projects": "Selected projects",
                "achievements": "Leadership and achievements",
            }.get(section, section)
            write(heading.upper(), strong=True, color=accent, pt=10.2, gap=size * 1.05)
            c.setStrokeColor("#C2DAD5")
            c.setLineWidth(0.6)
            c.line(left, y - 4, right, y - 4)
            y -= 6
            if section == "skills":
                write(", ".join(plan["skills"]))
            elif section in ("experience", "projects"):
                for i, (header, items) in enumerate(plan[section]):
                    reserve(44)
                    for n, h in enumerate(header):
                        write(h, strong=n == 0, gap=5 if i and n == 0 else 0)
                    for item in items:
                        write(item, gap=2, bullet=True)
            else:
                for text in plan[section]:
                    write(
                        text,
                        bullet=section == "achievements",
                        gap=2 if section == "achievements" else 0,
                    )
        pages = c.getPageNumber()
        c.save()
        if pages == 1:
            break
    return stream.getvalue()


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
            re.I,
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
    elif re.search(r"debug|test|reliab|quality", job.fields["description"], re.I):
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
        name = (
            f"{highlights['track']} - {job.fields['company']} - {job.fields['title']}"[
                :155
            ]
            + (" - v" + str(profile["_source"]) if "_source" in profile else "")
            + ".pdf"
        )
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
