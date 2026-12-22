"""On-demand HiringCafe searches using its documented public connector."""

import re
import threading
import time
from collections import OrderedDict
from urllib.parse import urlsplit

import httpx

from .discovery import REGION

ENDPOINT = "https://hiringcafe.com/api/mcp"
_cache = OrderedDict()
_lock = threading.Lock()
_requests = threading.BoundedSemaphore(2)


def call_tool(name, arguments):
    key = (name, tuple(sorted(arguments.items())))
    with _lock:
        entry = _cache.get(key)
        if entry and time.monotonic() - entry[0] < 300:
            _cache.move_to_end(key)
            return entry[1]
    if not _requests.acquire(timeout=1):
        raise ValueError("HiringCafe search is busy")
    try:
        response = httpx.post(
            ENDPOINT,
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                  "params": {"name": name, "arguments": arguments}},
            headers={"Accept": "application/json, text/event-stream"},
            timeout=25,
        )
    finally:
        _requests.release()
    response.raise_for_status()
    payload = response.json()
    result = payload.get("result", {})
    if payload.get("error") or result.get("isError") or not result.get("content"):
        raise ValueError("HiringCafe returned no usable response")
    with _lock:
        _cache[key] = (time.monotonic(), result)
        _cache.move_to_end(key)
        while len(_cache) > 32:
            _cache.popitem(last=False)
    return result


def search(query, location):
    result = call_tool("search_jobs", {
        "search": query, "location": location, "limit": 25, "max_per_company": 1,
    })
    cards = result.get("_meta", {}).get("hiringcafe.com/job-cards", {}).get("jobs", [])
    return [
        {"id": c["id"], "title": c["title"], "company": c["company"],
         "url": c["url"], "meta": c.get("meta", [])}
        for c in cards
        if re.fullmatch(r"[a-zA-Z0-9]{8,40}", str(c.get("id", "")))
        and urlsplit(c.get("url", "")).hostname == "hiringcafe.com"
        and (not location or REGION.search(" ".join(c.get("meta", [])[:1])))
    ][:5]


def details(job_id):
    if not re.fullmatch(r"[a-zA-Z0-9]{8,40}", job_id):
        raise ValueError("Invalid HiringCafe job ID")
    result = call_tool("get_job_details", {"job_id": job_id})
    text = next((c.get("text", "") for c in result["content"] if c.get("type") == "text"), "")
    heading = re.search(r"^# \[([^\n]+?)\]\((https://hiringcafe\.com/job/[^\s)]+)\)", text)
    company = re.search(r"^\*\*([^\n]+)\*\*\s*$", text, re.M)
    location = re.search(r"^- \*\*Location:\*\* (.+)$", text, re.M)
    description = re.search(r"^## Full description\s*\n([\s\S]+)", text, re.M)
    pay = re.search(r"^- \*\*Compensation:\*\* (.+)$", text, re.M)
    if not heading or not company or not description or job_id not in heading[2]:
        raise ValueError("HiringCafe job details are unavailable")
    return {
        "title": heading[1], "url": heading[2], "company": company[1],
        "location": location[1] if location else "",
        "description": description[1].strip()[:45000],
        "salary": pay[1] if pay else "", "source": "HiringCafe", "status": "Saved",
    }
