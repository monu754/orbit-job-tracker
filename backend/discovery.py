import html
import os
import re
import threading
import time
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import parse_qs, urlsplit

import httpx
from bs4 import BeautifulSoup

from .verification import CLOSED, closing_date

GREENHOUSE = os.getenv(
    "GREENHOUSE",
    "stripe,twilio,okta,cloudflare,rubrik,databricks,mongodb,grafanalabs,groww,coinbase,reddit,razorpaysoftwareprivatelimited,elastic,zscaler,toast,gitlab,instawork,airbnb,newrelic,workato,samsara,lyft,"
    "datadog,druva,purestorage,hackerrank,anthropic,sumologic,"
    "enterpret,devrev,energyexemplarllc,coherehealth,nice,anaplan",
).split(",")
LEVER = os.getenv("LEVER", "meesho,zeta,cred,paytm,jumpcloud,Wayground,hevodata,weekdayworks,drivetrain").split(",")
SALES = re.compile(
    r"\b(?:sales|presales|pre[ -]sales|account executive|account representative|"
    r"business development|SDR|BDR|solutions? (?:consultant|engineer)|inside sales|"
    r"account manager|salesperson|salesman|telesales|telemarketing|business development representative)\b",
    re.I,
)
ROLE = re.compile(
    r"engineer|developer|pre.sales|solutions? consultant|data scien|sde|machine learning|technical intern|software intern|python|ai intern",
    re.I,
)
REGION = re.compile(
    r"\b(?:india|bengaluru|bangalore|hyderabad|pune|gurgaon|gurugram|mumbai|delhi|chennai|noida)\b",
    re.I,
)
SENIOR = re.compile(
    r"\b(senior|staff|manager|director|lead|principal|sr\.?|architect|head|iii|iv|vp|chief|distinguished)\b",
    re.I,
)
CITIES = ["bengaluru", "hyderabad", "pune", "mumbai", "gurgaon"]


def is_sales(fields):
    choice = fields.get("category", "auto")
    return (
        bool(SALES.search(fields["title"])) if choice == "auto" else choice == "sales"
    )


def city_rank(location):
    location = (
        location.lower()
        .replace("bangalore", "bengaluru")
        .replace("gurugram", "gurgaon")
    )
    return next((i for i, c in enumerate(CITIES) if c in location), 5)


def plain(value):
    return re.sub(
        r"\s+",
        " ",
        BeautifulSoup(html.unescape(value), "html.parser").get_text(" ", strip=True),
    ).strip()[:45000]


def url_ok(url):
    parts = urlsplit(url)
    return (
        parts.scheme == "https"
        and bool(parts.hostname)
        and not parts.username
        and "\\" not in url
        and not re.search(r"[\s\x00-\x1f]", url)
    )


def fetch(board, lever=False, single=""):
    if not re.fullmatch(r"[\w-]+", board) or (
        single and not re.fullmatch(r"[\w-]+", single)
    ):
        raise ValueError("Invalid board or listing")
    if lever:
        url = (
            f"https://api.lever.co/v0/postings/{board}"
            + ("/" + single if single else "")
            + "?mode=json"
        )
    else:
        url = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs" + (
            "/" + single if single else "?content=true"
        )
    r = httpx.get(url, timeout=20)
    r.raise_for_status()
    data = r.json()
    items = [data] if single else data if lever else data["jobs"]
    results = []
    for j in items:
        posting = str(j.get("id") or "")
        if not re.fullmatch(r"[\w-]+", posting) or (single and posting != single):
            continue
        if (
            j.get("isActive") is False
            or j.get("closed")
            or str(j.get("status", "")).lower()
            in {"closed", "expired", "archived", "draft", "unpublished"}
        ):
            continue
        title = j["text" if lever else "title"]
        location = (
            j["categories"].get("location", "") if lever else j["location"]["name"]
        ) or ""
        if not single and (
            not REGION.search(location)
            or not (ROLE.search(title) or SALES.search(title))
            or SENIOR.search(title)
        ):
            continue
        if lever:
            body = "\n".join(
                [
                    j.get("descriptionPlain", ""),
                    *[
                        a["text"] + " " + plain(a["content"])
                        for a in j.get("lists", [])
                    ],
                    j.get("additionalPlain", ""),
                ]
            )
            link = j["hostedUrl"]
            pay = j.get("salaryRange") or {}
            salary = (
                f"{pay.get('currency')} {pay.get('min')}–{pay.get('max')} / {pay.get('interval')}"
                if pay
                else ""
            )
        else:
            body = plain(j["content"] or "")
            link = j["absolute_url"]
            salary = ""
        if not url_ok(link) or not body.strip() or CLOSED.search(title + " " + body):
            continue
        deadline = closing_date(body)
        until = str(
            j.get("validThrough")
            or j.get("expires_at")
            or j.get("application_deadline")
            or ""
        )
        if deadline and (not until or deadline < until[:10]):
            until = deadline
        name = j.get("company_name") or {
            "grafanalabs": "Grafana Labs",
            "mongodb": "MongoDB",
            "phonepe": "PhonePe",
            "highlevel": "HighLevel",
              "enterpret": "Enterpret",
              "devrev": "DevRev",
              "energyexemplarllc": "Energy Exemplar",
              "coherehealth": "Cohere Health",
              "nice": "NICE",
              "anaplan": "Anaplan",
              "Wayground": "Wayground",
              "hevodata": "Hevo Data",
              "weekdayworks": "Weekday",
              "drivetrain": "Drivetrain",
        }.get(board, board.capitalize())
        pay_text = re.search(
            r"(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d+)?(?:\s*(?:-|–|to)\s*(?:₹|INR|Rs\.?)?\s*[\d,]+(?:\.\d+)?)?\s*(?:LPA|lakhs?|per (?:month|year|annum)|/\s*(?:mo|month|year))|\b\d+(?:\.\d+)?(?:\s*[-–]\s*\d+)?\s*LPA\b",
            body,
            re.I,
        )
        if not salary and pay_text:
            salary = pay_text[0]
            if re.search(
                r"up\s*to\s*$",
                body[max(0, pay_text.start() - 12) : pay_text.start()],
                re.I,
            ):
                salary = "Up to " + salary
        base = re.search(
            r"\bbase (?:stipend|salary|pay)\s*:?\s*(₹[\d,]+ per month)", body, re.I
        )
        bonus = re.search(
            r"performance incentives?\s*:?\s*up\s*to\s*(₹[\d,]+ per month)", body, re.I
        )
        if base and bonus:
            salary = base[1] + " base + up to " + bonus[1] + " incentive"
        commitment = (j.get("categories") or {}).get("commitment") or (
            "Full-time" if re.search(r"\bfull[ -]time\b", body, re.I) else "Unspecified"
        )
        results.append(
            dict(
                title=title,
                company=name,
                location=location,
                url=link,
                salary=salary,
                feed=board,
                posting=posting,
                validUntil=until,
                deadline=deadline or until[:10],
                description=body[:45000].strip(),
                source="Lever" if lever else "Greenhouse",
                type="Internship"
                if re.search(r"intern\b|internship", title, re.I)
                else commitment,
            )
        )
    return results


def import_url(url):
    if not url_ok(url):
        raise ValueError("Use a valid HTTPS job URL")
    parts = urlsplit(url)
    path = parts.path.strip("/").split("/")
    if parts.hostname in (
        "stripe.com",
        "www.stripe.com",
        "www.rubrik.com",
        "www.databricks.com",
        "databricks.com",
        "careers.airbnb.com",
    ) and "gh_jid" in parse_qs(parts.query):
        return fetch(
            parts.hostname.split(".")[-2], False, parse_qs(parts.query)["gh_jid"][0]
        )[0]
    if (
        parts.hostname
        in (
            "job-boards.greenhouse.io",
            "boards.greenhouse.io",
            "job-boards.eu.greenhouse.io",
        )
        and len(path) >= 3
        and path[1] == "jobs"
    ):
        return fetch(path[0], False, path[2])[0]
    if parts.hostname == "jobs.lever.co" and len(path) >= 2:
        return fetch(path[0], True, path[1])[0]
    return dict(url=url, source=parts.hostname.removeprefix("www."))


_feed_cache = OrderedDict()
_feed_lock = threading.Lock()


def cached_fetch(board, lever):
    key = (board, lever)
    with _feed_lock:
        cached = _feed_cache.get(key)
        if cached and time.monotonic() - cached[0] < 300:
            _feed_cache.move_to_end(key)
            return cached[1]
    result = fetch(board, lever)
    checked_at = time.time()
    result = [dict(item, _checkedAt=checked_at) for item in result]
    with _feed_lock:
        now = time.monotonic()
        for old in [k for k, v in _feed_cache.items() if now - v[0] >= 300]:
            del _feed_cache[old]
        _feed_cache[key] = (now, result)
        _feed_cache.move_to_end(key)
        while len(_feed_cache) > (2 if os.getenv("ORBIT_HOSTED") == "1" else 16):
            _feed_cache.popitem(last=False)
    return result


def discover(extra=None, on_batch=None):
    jobs, errors = [], []
    extra = extra or {}
    sources = (
        list(dict.fromkeys(GREENHOUSE + extra.get("greenhouse", []))),
        list(dict.fromkeys(LEVER + extra.get("lever", []))),
    )
    with ThreadPoolExecutor(max_workers=2 if os.getenv("ORBIT_HOSTED") == "1" else 5) as pool:
        tasks = {
            pool.submit(cached_fetch if on_batch else fetch, b, l): b
            for l, boards in enumerate(sources)
            for b in boards
            if b
        }
        for future in as_completed(tasks):
            board = tasks.pop(future)
            try:
                batch = future.result()
            except Exception:
                errors.append(board)
                continue
            if not on_batch or os.getenv("ORBIT_HOSTED") != "1":
                jobs.extend(batch)
            if on_batch:
                on_batch(batch)
    return jobs, errors


if __name__ == "__main__":
    jobs, errors = discover()
    print("Unavailable", errors, "Found", len(jobs))
    from collections import Counter

    print(Counter(j["company"] for j in jobs))
    print(
        [
            j["title"]
            for j in jobs
            if re.search("grad|intern|fresher", j["title"], re.I)
        ][:30]
    )
