"""Single-column letter resume. The job description is never printed."""

import io
import re
from dataclasses import dataclass, field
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
        "Data Analysis",
        r".*(?:data clean|exploratory data|customer segmentation|trend analysis|analytics|kpi|statistical|churn analysis|data modeling|data validation|data visuali[sz]ation|business intelligence).*",
    ),
    (
        "Data Science & Tools",
        r"pandas|numpy|matplotlib|seaborn|jupyter.*|power bi|dax|google bigquery|tableau|scikit.learn|xgboost|k.means|machine learning",
    ),
    (
        "Professional Skills",
        r".*(?:documentation|problem.solving|collaboration|communication|analytical thinking|leadership).*",
    ),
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


@dataclass
class Education:
    title: str
    school: str = ""
    date: str = ""
    notes: list[str] = field(default_factory=list)


QUALIFICATION = re.compile(
    r"^(?:bachelor|master|diploma|doctor|ph\.?d|[bm]\.?\s*(?:tech|sc|com|ca|ba|e|a)|"
    r"(?:senior |higher )?secondary|high school|class (?:xii|x|10|12)|hsc|ssc|10th|12th)\b",
    re.IGNORECASE,
)
MONTH = r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?"
YEAR = MONTH + r"(?:19|20)\d{2}"
DATES = re.compile(
    r"(?:^|[\s,|])((?:expected(?: graduation)?\s*:?\s*)?"
    + YEAR
    + r"(?:\s*(?:[-–—]|to)\s*(?:"
    + YEAR
    + r"|present))?)$",
    re.IGNORECASE,
)
GRADE = re.compile(
    r"\b(?:cgpa|gpa|grade|percentage|score)\b\s*[:=–-]?\s*(?=\d)", re.IGNORECASE
)


def education_entries(lines):
    """Handle both compact records and PDF text with separate school/date lines."""
    entries = []
    for raw in lines:
        text = raw.strip(" •●▪|,")
        if not text:
            continue
        grade = GRADE.search(text)
        note = text[grade.start() :] if grade else ""
        if grade:
            text = text[: grade.start()].rstrip(" ,|")
        match = DATES.search(text)
        date = match[1] if match else ""
        if match:
            text = text[: match.start()].rstrip(" ,|")
        if not text and entries:
            if date and not entries[-1].date:
                entries[-1].date = date
            elif date:
                entries[-1].notes.append(date)
        elif text and (
            not entries or QUALIFICATION.match(text) or (date and entries[-1].date)
        ):
            parts = (
                re.split(r"\s*\|\s*|,\s+|\s+[–—-]\s+", text, maxsplit=1)
                if QUALIFICATION.match(text)
                else [text]
            )
            entries.append(
                Education(parts[0], parts[1] if len(parts) > 1 else "", date)
            )
        elif text:
            entry = entries[-1]
            if entry.school:
                entry.notes.append(text)
            else:
                entry.school = text
            entry.date = date or entry.date
        else:
            entries.append(Education(note or date))
            continue
        if note:
            entries[-1].notes.append(note)
    return entries


def render_resume(profile, plan):
    education = education_entries(plan["education"])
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

    def make(size, spacing=1):
        stream = io.BytesIO()
        c = Canvas(stream, pagesize=letter)
        c.setTitle(profile["name"].strip() + " - Resume")
        c.setAuthor(profile["name"].strip())
        y = HEIGHT - 17
        scale = size / 9.3
        gaps = 0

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
            nonlocal y, gaps
            if not markup:
                return
            para = paragraph(
                markup, BODY - indent, pt, face, TA_CENTER if center else 0
            )
            reserve(para.height + (gap * spacing + keep) * scale)
            gaps += gap * scale
            y -= gap * scale * spacing
            if dot is not None:
                c.circle(LEFT + dot, y - size * 0.65, size * 0.17, fill=1, stroke=0)
            y -= para.height
            para.drawOn(c, LEFT + indent, y)

        def section(title):
            nonlocal y, gaps
            # Only the initial pagination pass needs a conservative keep-with-next
            # estimate. With measured spacing the full document fits already.
            if spacing == 1:
                reserve(47 * scale)
            line(title, face="Times-Bold", pt=12.4 * scale, gap=4)
            c.setLineWidth(0.65)
            c.line(LEFT - 1, y, RIGHT, y)
            gaps += 4 * scale
            y -= 4 * scale * spacing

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
        if education:
            section("EDUCATION")
            for index, entry in enumerate(education):
                rows = []
                if entry.school:
                    rows.append((entry.title, "Times-Bold", ""))
                    rows.append((entry.school, "Times-Roman", entry.date))
                else:
                    rows.append((entry.title, "Times-Bold", entry.date))
                rows.extend((note, "Times-Roman", "") for note in entry.notes)
                # Measure both columns before placing anything on the page.
                layout = []
                for text, face, date in rows:
                    right = c.stringWidth(date, "Times-Roman", size) + 16 if date else 0
                    layout.append(
                        (paragraph(escape(text), BODY - right, face=face), date)
                    )
                gap = (4 if index else 0) * scale * spacing
                reserve(
                    sum(row.height for row, _ in layout)
                    + gap
                    + (len(layout) - 1) * scale
                )
                y -= gap
                gaps += (4 if index else 0) * scale
                for i, (row, date) in enumerate(layout):
                    if i:
                        y -= scale
                    row.drawOn(c, LEFT, y - row.height)
                    if date:
                        c.setFont("Times-Roman", size)
                        c.drawRightString(RIGHT, y - size, date)
                    y -= row.height
        for key in ("experience", "projects"):
            if not plan[key]:
                continue
            section(key.upper())
            project = key == "projects"
            for n, (head, points) in enumerate(plan[key], 1):
                if spacing == 1:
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
        return pages, stream.getvalue(), y - 21, gaps

    # Probe the normal type size first. Enlarge compact resumes before
    # distributing the remaining space across existing vertical gaps.
    best = None
    for size in (9.3, 9.7, 10.1, 10.5, 11, 11.5):
        pages, data, room, gaps = make(size)
        if pages > 1:
            break
        best = size, data, room, gaps
        if room <= 38:
            break
    if best is None:
        for size in (9.1, 8.9, 8.7, 8.5):
            pages, data, room, gaps = make(size)
            if pages == 1:
                best = size, data, room, gaps
                break
    if best is None:
        # Do not clip or discard evidence just to meet a page target.
        return make(9.3)[1]
    size, data, room, gaps = best
    if room > 2 and gaps:
        pages, expanded, _, _ = make(size, min(2.4, 1 + room / gaps))
        if pages == 1:
            return expanded
    return data
