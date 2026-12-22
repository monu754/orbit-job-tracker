"""Single-column letter resume. The job description is never printed."""

import io
import re
from xml.sax.saxutils import escape, quoteattr

from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

WIDTH, HEIGHT = letter
LEFT, RIGHT = 28, WIDTH - 26
BODY = RIGHT - LEFT
STYLES = (
    (
        "Programming Languages",
        r"python|java(script)?|typescript|c[+#/]*|c/c\+\+|sql|ruby|go|rust|kotlin|php|swift",
    ),
    (
        "Frontend Development",
        r"react.*|next\.?js|html.*|css.*|tailwind.*|bootstrap|angular|vue.*",
    ),
    (
        "Backend Development",
        r".*(?:django|fastapi|flask|node\.?js|express|rest api|spring boot|graphql).*",
    ),
    ("Databases", r".*(?:mysql|postgres|mongodb|sqlite|redis|oracle|database).*"),
    ("Authentication", r".*(?:jwt|oauth|rbac|authentication).*"),
    (
        "Cloud & Deployment",
        r".*(?:aws|azure|firebase|vercel|docker|kubernetes|gcp|ci/cd).*",
    ),
    ("Developer Tools", r"git|github|postman|npm|vs code|linux|jira"),
    (
        "Sales & Outreach",
        r".*(?:sales|crm|lead generation|prospecting|hubspot|negotiation).*",
    ),
)


def grouped_skills(profile, plan):
    remaining = list(
        dict.fromkeys(
            v.strip()
            for v in re.split(r"[,;\n]", profile.get("skills", ""))
            if v.strip()
        )
    )
    rank = {s.lower(): i for i, s in enumerate(plan["skills"])}
    groups = {}

    def take(name, check):
        matches = [s for s in remaining if check(s)]
        if matches:
            groups.setdefault(name, []).extend(matches)
            for value in matches:
                remaining.remove(value)

    for line in profile.get("_skillGroups", "").splitlines():
        name, _, values = line.partition(":")
        group = {s.strip().lower() for s in re.split(r"[,;|]", values)}
        if name:
            take(name.strip(), lambda s, group=group: s.lower() in group)
    for name, pattern in STYLES:
        take(name, lambda s, pattern=pattern: re.fullmatch(pattern, s, re.IGNORECASE))
    take("Additional Skills" if groups else "Skills", lambda s: True)
    for name, skills in groups.items():
        yield name, sorted(skills, key=lambda s: rank.get(s.lower(), 1000))


def link(label, value):
    if not value:
        return ""
    target = value.strip()
    if label == "Email":
        target = "mailto:" + target
    elif not target.startswith(("https://", "http://")):
        target = "https://" + target
    if not re.fullmatch(r'(?:https?://|mailto:)[^\s<>"\\]+', target):
        return escape(value)
    display = value if label in ("", "Email") else label
    return (
        '<link color="#0000ee" href='
        + quoteattr(target)
        + ">"
        + escape(display)
        + "</link>"
    )


def render_resume(profile, plan):
    names = [s for s in plan["skills"] if 2 <= len(s) <= 45]
    terms = [re.escape(name) for name in sorted(names, key=len, reverse=True)]
    terms.append(r"\d+(?:\.\d+)?[%+]")
    emphasis = re.compile(r"(?<!\w)(" + "|".join(terms) + r")(?!\w)", re.IGNORECASE)

    def highlight(text):
        return "".join(
            ("<b>" + escape(t) + "</b>") if i % 2 else escape(t)
            for i, t in enumerate(emphasis.split(text))
        )

    def stack_line(text):
        chunks = re.split(r"(https?://[^\s|]+)", text)
        return "".join(
            link("GitHub" if "github.com/" in part else "Live", part)
            if i % 2
            else escape(part)
            for i, part in enumerate(chunks)
        )

    def make(size):
        stream = io.BytesIO()
        c = Canvas(stream, pagesize=letter)
        c.setTitle(profile["name"].strip() + " - Resume")
        c.setAuthor(profile["name"].strip())
        y = HEIGHT - 17
        scale = size / 9.3

        def reserve(height):
            nonlocal y
            if y - height < 19 and y < HEIGHT - 28:
                c.showPage()
                y = HEIGHT - 22

        def paragraph(markup, width, pt=None, face="Times-Roman", align=0):
            pt = pt or size
            style = ParagraphStyle(
                "body",
                fontName=face,
                fontSize=pt,
                leading=pt * 1.13,
                alignment=align,
                spaceAfter=0,
            )
            para = Paragraph(markup, style)
            para.wrap(width, HEIGHT)
            return para

        def line(
            markup,
            *,
            indent=0,
            dot=None,
            gap=0,
            face="Times-Roman",
            pt=None,
            center=False,
            keep=0,
        ):
            nonlocal y
            if not markup:
                return
            para = paragraph(
                markup, BODY - indent, pt, face, TA_CENTER if center else 0
            )
            reserve(para.height + (gap + keep) * scale)
            y -= gap * scale
            if dot is not None:
                c.circle(LEFT + dot, y - size * 0.65, size * 0.17, fill=1, stroke=0)
            y -= para.height
            para.drawOn(c, LEFT + indent, y)

        def section(title):
            nonlocal y
            reserve(47 * scale)
            line(title, face="Times-Bold", pt=12.4 * scale, gap=4)
            c.setLineWidth(0.65)
            c.line(LEFT - 1, y, RIGHT, y)
            y -= 4 * scale

        line(escape(profile["name"].strip().upper()), pt=18.5 * scale, center=True)
        contact = [escape(profile.get("location", ""))]
        if profile.get("phone"):
            contact.append("<b>Phone:</b> " + escape(profile["phone"]))
        line(" | ".join(filter(None, contact)), center=True, gap=2)
        for pair in (("LinkedIn", "Email"), ("GitHub", "Portfolio")):
            row = []
            for label, x, w in zip(pair, (LEFT, 378), (342, RIGHT - 378)):
                value = profile.get(label.lower(), "").strip()
                if value:
                    item = link(label if label == "Email" else "", value)
                    row.append((x, paragraph("<b>" + label + ":</b> " + item, w)))
            if row:
                y -= 4 * scale
                for x, para in row:
                    para.drawOn(c, x, y - para.height)
                y -= max(p.height for _, p in row)

        if plan["summary"]:
            section("PROFESSIONAL SUMMARY")
            line(escape(" ".join(plan["summary"])))
        if plan["education"]:
            section("EDUCATION")
            for i, raw in enumerate(plan["education"]):
                text = re.sub(r"^[•●]\s*", "", raw)
                year = re.search(
                    r"\s+(Expected(?: graduation)?\s*:?\s*20\d\d)\s*$",
                    text,
                    re.IGNORECASE,
                )
                if (
                    year
                    and c.stringWidth(text[: year.start()], "Times-Bold", size)
                    < BODY - 130
                ):
                    reserve(16 * scale)
                    c.setFont("Times-Roman", size)
                    c.drawRightString(
                        RIGHT - 46, y - size - (3 * scale if i == 1 else 0), year[1]
                    )
                    text = text[: year.start()]
                line(
                    escape(text),
                    face="Times-Bold" if not i else "Times-Roman",
                    gap=3 if i == 1 else 0,
                )
        for key in ("experience", "projects"):
            if not plan[key]:
                continue
            section(key.upper())
            project = key == "projects"
            for n, (head, points) in enumerate(plan[key], 1):
                reserve(33 * scale)
                for i, raw in enumerate(head):
                    if not i:
                        text = re.sub(r"^\d+[.)]\s+", "", raw) if project else raw
                        line(
                            (str(n) + ". " if project else "") + escape(text),
                            face="Times-Bold",
                            indent=7 if project else 0,
                            gap=1 if n > 1 else 0,
                        )
                    else:
                        line(
                            stack_line(raw),
                            face="Times-BoldItalic",
                            indent=25 if project else 0,
                        )
                for bullet in points:
                    line(
                        highlight(bullet),
                        dot=25 if project else 10,
                        indent=40 if project else 25,
                        gap=1.1,
                    )
        groups = list(grouped_skills(profile, plan))
        if groups:
            section("SKILLS")
            for name, skills in groups:
                line(
                    "<b>" + escape(name) + ":</b> " + escape(", ".join(skills)),
                    dot=10,
                    indent=25,
                    gap=3.7,
                )
        for key, title in (
            ("achievements", "LEADERSHIP &amp; ACHIEVEMENTS"),
            ("certifications", "CERTIFICATIONS"),
        ):
            if plan[key]:
                section(title)
            for raw in plan[key]:
                text = re.sub(r"^[•●]\s*", "", raw)
                lead, sep, rest = text.partition(":")
                body = (
                    "<b>" + escape(lead) + ":</b>" + highlight(rest)
                    if sep
                    else highlight(text)
                )
                line(body, dot=17, indent=33, gap=1.6)

        pages = c.getPageNumber()
        c.save()
        return pages, stream.getvalue()

    for size in (9.3, 9.1, 8.9, 8.7, 8.5):
        pages, data = make(size)
        if pages == 1:
            return data
    # Keep whole statements readable when more than a page is necessary.
    return make(9.3)[1]
