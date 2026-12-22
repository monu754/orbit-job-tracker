"""User-controlled autofill answers, isolated from matching and cloud prompts."""

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .db import ApplicationDefaults

Choice = Literal["", "Yes", "No"]
RATING = r"^(?:[0-9]{1,5}|Unrated|N/A)?$"


class CustomField(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    label: str = Field(min_length=2, max_length=120)
    value: str = Field(min_length=1, max_length=1000)


class Answers(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=180
    )
    school: str = ""
    degree: str = ""
    major: str = ""
    employer: str = ""
    title: str = ""
    country: str = ""
    eligibleIndia: Choice = ""
    sponsorIndia: Choice = ""
    start: str = Field(default="", pattern=r"^(?:Q[1-4] 20\d{2})?$")
    deadline: str = ""
    cgpa: str = Field(default="", pattern=r"^(?:[0-9]{1,2}(?:\.[0-9]{1,3})?)?$")
    gradeScale: Literal["4", "5", "10"] = "10"
    codeforcesRating: str = Field(default="", pattern=RATING)
    codechefRating: str = Field(default="", pattern=RATING)
    currentEmployer: str = ""
    rubrikHistory: Choice = ""
    rubrikOnsite2027: Choice = ""
    resume: int | None = Field(None, gt=0)
    customFields: list[CustomField] = Field(default_factory=list, max_length=40)

    @model_validator(mode="after")
    def check_grade(self):
        if self.cgpa and float(self.cgpa) > int(self.gradeScale):
            raise ValueError("Grade must be within the selected scale.")
        labels = [field.label.casefold() for field in self.customFields]
        if len(labels) != len(set(labels)):
            raise ValueError("Custom field labels must be unique.")
        return self


def defaults(db, user):
    saved = db.get(ApplicationDefaults, user.id)
    values = dict(saved.answers or {}) if saved else {}
    values.pop("_discovery", None)
    return Answers.model_validate(values).model_dump()


def discovery_data(db, owner):
    saved = db.get(ApplicationDefaults, owner)
    return dict((saved.answers or {}).get("_discovery", {})) if saved else {}


def save_discovery(db, owner, value):
    saved = db.get(ApplicationDefaults, owner)
    if not saved:
        saved = ApplicationDefaults(owner=owner, answers={})
        db.add(saved)
    saved.answers = {**(saved.answers or {}), "_discovery": value}


def application_profile(profile, answers, location, verification=None):
    # Only send explicitly mapped fields to the local browser worker.
    fields = {
        k: profile.get(k, "")
        for k in (
            "name",
            "email",
            "phone",
            "linkedin",
            "github",
            "portfolio",
            "year",
            "location",
        )
    }
    fields.update(
        {
            k: v
            for k, v in answers.items()
            if k in Answers.model_fields
            and k not in {"resume", "rubrikHistory", "rubrikOnsite2027"}
            and v
        }
    )
    proof = verification or {}
    if proof.get("board") == "rubrik" and proof.get("source") == "Greenhouse":
        if answers.get("rubrikHistory"):
            fields["rubrikHistory"] = answers["rubrikHistory"]
        if proof.get("posting") == "8166537" and answers.get("rubrikOnsite2027"):
            fields["rubrikOnsite2027"] = answers["rubrikOnsite2027"]
    # Current employment and availability for a specific internship need separate answers.
    title, employer = answers.get("title", ""), answers.get("employer", "")
    if employer and re.search(r"\bintern(?:ship)?\b", title, re.I):
        for line in profile.get("experience", "").splitlines():
            if (
                title.casefold() in line.casefold()
                and employer.casefold() in line.casefold()
            ):
                fields["internship"] = title + " at " + employer
                break
    fields["indiaRole"] = bool(
        re.search(
            r"\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|gurgaon|gurugram|delhi|chennai|noida)\b",
            location,
            re.I,
        )
    )
    return fields
