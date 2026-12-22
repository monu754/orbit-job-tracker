import os
import json
from datetime import datetime, timezone

from dotenv import load_dotenv
from sqlalchemy import (
    JSON,
    Column,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    UniqueConstraint,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()
engine = create_engine(
    os.getenv("DATABASE_URL", "sqlite:///orbit.db"), pool_pre_ping=True, hide_parameters=True
)
Session = sessionmaker(engine, expire_on_commit=False)
Base = declarative_base()


def now():
    return datetime.now(timezone.utc).isoformat()


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False)
    password = Column(String, nullable=False)
    profile = Column(JSON, default=dict)
    auto = Column(Integer, default=1)
    last_scan = Column(Float, default=0)
    report = Column(JSON, default=dict)


class ApplicationDefaults(Base):
    __tablename__ = "application_defaults"
    owner = Column(ForeignKey("users.id"), primary_key=True)
    answers = Column(JSON, default=dict, nullable=False)


class Login(Base):
    __tablename__ = "sessions"
    digest = Column(String, primary_key=True)
    owner = Column(ForeignKey("users.id"), index=True)
    expires = Column(Float)


class Resume(Base):
    __tablename__ = "resumes"
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), index=True)
    name = Column(String)
    data = Column(LargeBinary)
    created = Column(String, default=now)


class ResumeProfile(Base):
    """A parsed upload, separate from the editable account profile."""

    __tablename__ = "resume_profiles"
    resume = Column(ForeignKey("resumes.id"), primary_key=True)
    profile = Column(JSON, nullable=False)


class Tailored(Base):
    """A reusable, immutable PDF for a particular profile and listing revision."""

    __tablename__ = "tailored_versions"
    owner = Column(ForeignKey("users.id"), primary_key=True)
    revision = Column(String(64), primary_key=True)
    resume = Column(ForeignKey("resumes.id"), nullable=False, unique=True)
    highlights = Column(JSON, nullable=False)


class Job(Base):
    __tablename__ = "jobs"
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), index=True)
    fingerprint = Column(String)
    fields = Column(JSON, nullable=False)
    match = Column(JSON, default=dict)
    created = Column(String, default=now)
    __table_args__ = (UniqueConstraint("owner", "fingerprint"),)


class Event(Base):
    __tablename__ = "events"
    id = Column(Integer, primary_key=True)
    owner = Column(ForeignKey("users.id"), index=True)
    job = Column(ForeignKey("jobs.id"), nullable=True)
    kind = Column(String)
    text = Column(String)
    created = Column(String, default=now)


def init():
    Base.metadata.create_all(engine)
    # Preserve preferences from installations that ran the earlier release.
    if inspect(engine).has_table("discovery_settings"):
        with Session.begin() as db:
            for owner, preferences, feedback in db.execute(text(
                "SELECT owner, preferences, feedback FROM discovery_settings"
            )):
                row = db.get(ApplicationDefaults, owner)
                answers = dict(row.answers or {}) if row else {}
                if "_discovery" in answers:
                    continue
                decode = lambda value: json.loads(value) if isinstance(value, str) else (value or {})
                answers["_discovery"] = dict(preferences=decode(preferences), feedback=decode(feedback))
                if row:
                    row.answers = answers
                else:
                    db.add(ApplicationDefaults(owner=owner, answers=answers))


def database():
    with Session() as db:
        yield db
