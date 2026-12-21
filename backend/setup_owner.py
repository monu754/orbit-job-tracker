"""Provision a private local account. No public bootstrap endpoint."""

import secrets
import sys
from pathlib import Path

from argon2 import PasswordHasher

from .db import Event, Resume, Session, User, init
from .resume import extract, parse
from .service import scan


def setup(path):
    init()
    data = path.read_bytes()
    profile = parse(extract(path.name, data))
    if not profile["email"]:
        raise ValueError("Missing account email")
    folder = Path(".local")
    folder.mkdir(exist_ok=True)
    password = secrets.token_urlsafe(20)
    with Session() as db:
        user = User(
            email=profile["email"].lower(),
            password=PasswordHasher().hash(password),
            profile=profile,
        )
        db.add(user)
        db.flush()
        db.add(Resume(owner=user.id, name=path.name, data=data))
        db.add(
            Event(
                owner=user.id,
                kind="Resume",
                text="Imported resume and built your profile",
            )
        )
        file = folder / "sign-in.txt"
        file.write_text(
            f"Account email\n{user.email}\n\nInitial password\n{password}\n\nChange in Settings and delete this file.\n"
        )
        db.commit()
        uid = user.id
    print("Provisioned. Read .local/sign-in.txt", flush=True)
    scan(uid)


if __name__ == "__main__":
    setup(Path(sys.argv[1]))
