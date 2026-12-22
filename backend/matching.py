import re
import os
from functools import lru_cache
from pathlib import Path

from .discovery import city_rank, is_sales
from .resume import TERMS, contains, order

MODEL = Path(".models/model_quantized.onnx")
LABELS = ["Low Match", "Moderate Match", "Strong Match", "Excellent Match"]


def semantic_available():
    # The hosted service shares a small memory budget with the web server.
    return os.getenv("ORBIT_HOSTED") != "1" and MODEL.exists()
SALES_TERMS = [
    "CRM",
    "HubSpot",
    "Cold Calling",
    "Lead Generation",
    "Prospecting",
    "Negotiation",
    "Outreach",
    "Pipeline Management",
    "Account Management",
    "B2B",
    "Customer Retention",
    "Sales Targets",
    "Closing Deals",
    "Product Demos",
]


@lru_cache(maxsize=1)
def model():
    if not semantic_available():
        raise RuntimeError("Semantic matching is unavailable in this environment.")
    # Startup, sign-in and the dashboard do not run inference.
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(".models/tokenizer.json")
    tokenizer.enable_truncation(max_length=192)
    tokenizer.enable_padding()
    config = ort.SessionOptions()
    hosted = os.getenv("ORBIT_HOSTED") == "1"
    config.intra_op_num_threads = 1 if hosted else 3
    if hosted:
        config.enable_cpu_mem_arena = False
    return tokenizer, ort.InferenceSession(
        str(MODEL), config, providers=["CPUExecutionProvider"]
    )


@lru_cache(maxsize=32)
def embed(text):
    import numpy as np

    tokenizer, encoder = model()
    words = text.split()
    chunks = [" ".join(words[i : i + 100]) for i in range(0, len(words), 85)]
    vectors = []
    batch = 2 if os.getenv("ORBIT_HOSTED") == "1" else 8
    for offset in range(0, len(chunks), batch):
        enc = tokenizer.encode_batch(chunks[offset : offset + batch])
        mask = np.array([a.attention_mask for a in enc], dtype=np.int64)
        args = dict(
            input_ids=np.array([a.ids for a in enc], dtype=np.int64),
            attention_mask=mask,
            token_type_ids=np.zeros_like(mask),
        )
        result = encoder.run(
            None, {i.name: args[i.name] for i in encoder.get_inputs()}
        )[0]
        vectors.extend(
            (result * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1)[:, None]
        )
    arr = np.array(vectors)
    return arr / np.maximum(1e-8, np.linalg.norm(arr, axis=1, keepdims=True))


def evidence(p):
    return "\n".join(
        p.get(k, "")
        for k in [
            "skills",
            "experience",
            "projects",
            "education",
            "achievements",
            "certifications",
            "summary",
        ]
    ).strip()


def assess(p, j, use_semantic=True):
    desc = j.get("description", "")
    text = j["title"] + "\n" + desc
    cv = evidence(p)
    skills = list(
        dict.fromkeys(
            TERMS
            + (SALES_TERMS if is_sales(j) else [])
            + [s for s in order(p, text) if s.lower() not in {t.lower() for t in TERMS}]
        )
    )
    terms = [s for s in skills if contains(text, s)]
    matched = [s for s in terms if contains(cv, s)]
    missing = [s for s in terms if s not in matched]
    warnings = []
    years = re.findall(
        r"\b(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\+?\s*(?:years?|yrs?)\b(?=\s+(?:of\b|running|building|developing|working|in\b|experience)|.{0,40}\bexperience)",
        text,
        re.I,
    )
    minimum = min(map(int, years), default=0)
    if minimum:
        warnings.append(
            f"Check {minimum}+ years of experience against your internship and work dates."
        )
    batches = re.findall(
        r"(?:batch|graduat(?:ing|es?|ion)|class)(?:\s+(?:of|in|by|from|year))?[:\s-]+(20[2-4]\d)",
        text,
        re.I,
    )
    if batches and p.get("year") and p["year"] not in text:
        warnings.append(
            "Check graduation eligibility. Listing mentions "
            + ", ".join(set(batches))
            + "."
        )
    for requirement in (
        r"\b(?:CGPA|GPA)\s*(?:of|>=|:|above)?\s*\d+(?:\.\d+)?(?: and above)?",
        r"\b(?:20\d\d )?graduates of [\w ]{2,40} only\b",
        r"available from \w+ 20\d\d to \w+ 20\d\d",
    ):
        found = re.search(requirement, text, re.I)
        if found and found[0].lower() not in cv.lower():
            warnings.append("Confirm eligibility — " + found[0] + ".")
    if re.search(
        r"(?:ph\.?d|master['’]?s|mba).{0,40}(required|mandatory)|(?:require[sd]?|must have)\b.{0,25}(master['’]?s|ph\.?d|mba)",
        text,
        re.I,
    ) and not re.search(r"master|mba|ph\.?d", p.get("education", ""), re.I):
        warnings.append("Check advanced degree requirement.")
    risk = any(
        re.search(
            r"\b(?:pay|send|transfer)\b.{0,24}(?:deposit|registration fee|processing fee|money|crypto)|(?:refundable|training|application|registration) (?:fee|deposit)|share.{0,20}(?:otp|password|bank details)",
            s,
            re.I,
        )
        for s in re.split(r"[.!?\n]", text)
        if not re.search(
            r"never ask|not ask|do not (?:charge|pay|send)|no fees|will never", s, re.I
        )
    )
    if risk:
        warnings.append(
            "Possible scam. Verify payment or sensitive data requests independently."
        )
    if "unpaid" in text.lower():
        warnings.append("Check pay. Listing mentions unpaid work.")
    fit = None
    score = None
    reason = "Add your resume and a complete description to score this role."
    if cv and desc.strip() and not matched:
        reason = "No recognized skills overlap with your saved profile. Review the description manually."
    if cv and desc.strip() and matched:
        coverage = len(matched) / len(terms) if terms else 0.5
        if use_semantic and semantic_available():
            fit = float((embed(text) @ embed(cv).T).max(axis=1).mean())
        location = max(0, 10 - city_rank(j.get("location", "")) * 2)
        entry = re.search(
            r"\b(intern|graduate|new grad|fresher|internship|junior|entry.level)\b",
            j["title"],
            re.I,
        )
        experience = 0 if minimum >= 2 else 8 if minimum else 20 if entry else 13
        role = (
            10
            if is_sales(j)
            or re.search(
                r"software|backend|python|solutions|machine learning|\bai\b|pre.sales|product engineer|forward deployed|\bsde\b",
                j["title"],
                re.I,
            )
            else 0
        )
        semantic = (
            max(0, min(30, round(fit * 60)))
            if fit is not None
            else round(coverage * 30)
        )
        score = round(coverage * 30) + semantic + location + experience + role
        reason = (
            f"{len(matched)}/{len(terms)} listed keywords ({round(coverage * 30)}/30, neutral if none). "
            + (
                "MiniLM content similarity"
                if fit is not None
                else "Keyword similarity"
            )
            + f" {semantic}/30. Preferred city {location}/10. Entry-level compatibility {experience}/20. Target role {role}/10."
        )
    index = sum((score or 0) >= n for n in [50, 70, 85])
    return dict(
        score=score,
        label=LABELS[index] if score is not None else "Unscored",
        matched=matched,
        missing=missing,
        warnings=warnings,
        risk=risk,
        years=minimum,
        reason=reason,
        advice="Verify before applying"
        if warnings
        else ["Review manually", "Consider applying", "Apply", "Prioritize"][index]
        if score is not None
        else "Review manually",
        potential=["Limited", "Possible", "Promising", "High"][index]
        if score is not None and not warnings
        else "Uncertain",
    )


def excerpts(p, question, n=2):
    lines = [
        line.strip("• ")
        for line in re.split(r"\n(?![a-z])", evidence(p))
        if len(line) > 18
    ]
    if not lines:
        return []
    if semantic_available():
        q = embed(question[:600])
        return sorted(lines, key=lambda s: float((embed(s) @ q.T).max()), reverse=True)[
            :n
        ]
    return sorted(
        lines,
        key=lambda s: len(set(question.lower().split()) & set(s.lower().split())),
        reverse=True,
    )[:n]
