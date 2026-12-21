"""Server-owned proof of a recent, public vacancy. Never accept verification flags from a form."""

import re
import time
from datetime import datetime, timedelta, timezone

import httpx

TTL = 6 * 60 * 60
INDIA = timezone(timedelta(hours=5, minutes=30))
IDENTITY = ("company", "title", "location", "url", "description")
CLOSED = re.compile(
    r"\b(?:no longer (?:accepting applications|available|open)|(?:job|role|position|vacancy|posting|applications?) (?:has |have |is |are )?(?:been )?(?:filled|closed|expired)|applications? (?:are )?now closed|job (?:not found|removed))\b",
    re.I,
)
DATE_TEXT = re.compile(
    r"\b(?:applications? (?:deadline|close[sd]?|due)|apply (?:by|before)|closing date|last date (?:to apply|for applications?))\s*(?:is |on |of )?[:\-–]?\s*(\d{4}-\d\d-\d\d|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{1,2}(?:st|nd|rd|th)?[\s-]+[a-z]{3,9}[,\s-]+\d{4}|[a-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?[,\s]+\d{4})",
    re.I,
)


def closing_date(text):
    dates = []
    for match in DATE_TEXT.finditer(text):
        raw = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", match[1], flags=re.I)
        raw = re.sub(r"[,./\s-]+", " ", raw)
        for fmt in (
            "%Y %m %d",
            "%d %m %Y",
            "%d %B %Y",
            "%B %d %Y",
            "%d %b %Y",
            "%b %d %Y",
        ):
            try:
                dates.append(datetime.strptime(raw, fmt).date().isoformat())
                break
            except ValueError:
                pass
    return min(dates, default="")


def same_post(a, b):
    return all(
        " ".join(a.get(k, "").split()) == " ".join(b.get(k, "").split())
        for k in IDENTITY
    )


def proof(item, checked=None):
    return dict(
        at=checked or time.time(),
        board=item["feed"],
        source=item["source"],
        posting=item["posting"],
        until=item.get("validUntil", ""),
    )


def status(f, match, now=None):
    now = time.time() if now is None else now
    if f.get("inactive"):
        return "Closed"
    check = f.get("verification") or {}
    today = datetime.fromtimestamp(now, INDIA).date().isoformat()
    until = check.get("until")
    if until:
        try:
            expiry = datetime.fromisoformat(until)
            if len(until) == 10:
                if until < today:
                    return "Expired"
            elif (
                expiry if expiry.tzinfo else expiry.replace(tzinfo=INDIA)
            ).timestamp() <= now:
                return "Expired"
        except ValueError:
            return "Unverified"
    deadline = f.get("deadline")
    if deadline and deadline[:10] < today:
        return "Expired"
    if match.get("risk"):
        return "Flagged"
    if (
        not check.get("posting")
        or not check.get("board")
        or check.get("source") not in ("Greenhouse", "Lever")
    ):
        return "Unverified"
    if not 0 <= now - check["at"] < TTL:
        return "Stale"
    return "Verified"


def recheck(job):
    """Resolve an official posting again before any personal data leaves Orbit."""
    from .discovery import fetch, import_url

    f = job.fields
    old = f.get("verification") or {}
    new = {**f, "verification": None}
    try:
        item = (
            next(
                iter(fetch(old["board"], old["source"] == "Lever", old["posting"])),
                None,
            )
            if old
            else import_url(f["url"])
        )
        if item is None:
            new["inactive"] = True
        elif (
            item.get("posting")
            and same_post(f, item)
            and (not old or old["posting"] == item["posting"])
        ):
            new.update(
                verification=proof(item),
                feed=item["feed"],
                source=item["source"],
                inactive=False,
            )
            if not f.get("deadline") or f["deadline"] == f.get("feedDeadline"):
                new["deadline"] = item.get("deadline", "")
            new["feedDeadline"] = item.get("deadline", "")
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (404, 410):
            new["inactive"] = True
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        pass
    result = status(new, job.match)
    if result == "Verified":
        new["expiredAt"] = None
    if result in ("Closed", "Expired"):
        new["expiredAt"] = f.get("expiredAt") or time.time()
    job.fields = new
    return result
