"""Create an editable draft using only the selected source and listing."""

import re

from .resume import TERMS, contains


def draft(profile, job, recipient=""):
    title = " ".join(job.get("title", "").split())
    company = " ".join(job.get("company", "").split())
    recipient = " ".join(recipient.split()) or "Hiring Team"
    name = " ".join(profile.get("name", "").split())
    description = job.get("description", "")
    skills = profile.get("skills", "")
    background = "\n".join(profile.get(k, "") for k in ("experience", "projects"))
    evidence = skills + "\n" + background
    custom = [s.strip() for s in re.split(r"[,;|\n]", skills) if 2 <= len(s.strip()) <= 35]
    matched = list(dict.fromkeys(
        s for s in TERMS + custom
        if contains(title + "\n" + description, s) and contains(evidence, s)
    ))[:5]
    paragraphs = [
        f"Dear {recipient},",
        f"I am writing to apply for the {title} position at {company}. "
        "I would welcome the opportunity to discuss how my background aligns with this role.",
    ]
    if matched:
        listed = ", ".join(matched[:-1]) + (" and " if len(matched) > 1 else "") + matched[-1]
        paragraphs.append(
            f"My background includes {listed}, which are relevant to the skills "
            "described in the position."
        )
    else:
        paragraphs.append(
            "I would welcome the chance to discuss the experience in my resume "
            "and how it could support your team."
        )
    # Quote a source line only when it is a readable action statement with overlap.
    lines = [
        re.sub(r"^[\s•*–-]+", "", line).strip()
        for line in background.splitlines()
    ]
    examples = [
        line for line in lines
        if 25 <= len(line) <= 220
        and re.match(r"^(Built|Developed|Designed|Implemented|Created|Led|Analyzed|Analysed|Managed|Delivered|Improved|Automated|Worked|Collaborated)\b", line, re.I)
        and any(contains(line, skill) for skill in matched)
    ]
    if examples:
        example = examples[0].rstrip(".")
        paragraphs.append(f"One relevant example from my resume is the following: {example}.")
    paragraphs.extend([
        f"Thank you for considering my application. I would appreciate the opportunity to discuss the {title} role further.",
        "Sincerely,\n" + (name or "[Your name]"),
    ])
    return {"text": "\n\n".join(paragraphs), "matched": matched}
