"""Single-origin deployment. Never use the desktop defaults in this process."""

import io
import json
import os
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import certifi
from fastapi import Depends, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy.engine import make_url


def configure():
    origin = os.getenv("RENDER_EXTERNAL_URL") or os.getenv("ORBIT_PUBLIC_URL", "")
    if not re.fullmatch(r"https://[a-zA-Z0-9.-]+", origin):
        raise RuntimeError("Set the external HTTPS origin.")
    value = os.getenv("DATABASE_URL", "")
    if not value.startswith(("postgresql://", "postgresql+psycopg://")):
        raise RuntimeError("Hosted Orbit requires a private PostgreSQL database.")
    db_url = make_url(value).set(drivername="postgresql+psycopg")
    if not db_url.host or not db_url.password or not db_url.database:
        raise RuntimeError("Incomplete database configuration.")
    db_url = db_url.update_query_dict(
        {"sslmode": "verify-full", "sslrootcert": certifi.where(), "connect_timeout": "15"}
    )
    os.environ.update(
        DATABASE_URL=db_url.render_as_string(hide_password=False),
        SECURE_COOKIE="1", ALLOW_SIGNUP=os.getenv("ALLOW_SIGNUP", "0"),
        ORBIT_LOCAL_APPLY="0", ORIGINS=origin,
        ORBIT_HOSTED="1",
    )
    return origin


def attach(app, current, origin, directory):
    @app.get("/healthz")
    def health():
        return {"ok": True}

    @app.get("/api/extension")
    def extension(user=Depends(current)):
        stream = io.BytesIO()
        with ZipFile(stream, "w", compression=ZIP_DEFLATED) as archive:
            for name in ("manifest.json", "popup.js", "popup.html", "fields.js", "autofill.js"):
                content = (Path("extension") / name).read_text(encoding="utf-8")
                if name == "manifest.json":
                    manifest = json.loads(content)
                    manifest["host_permissions"] = [origin + "/*"]
                    content = json.dumps(manifest)
                archive.writestr(name, content)
        return Response(stream.getvalue(), media_type="application/zip", headers={
            "Content-Disposition": 'attachment; filename="orbit-extension.zip"'
        })

    app.mount("/", StaticFiles(directory=directory, html=True), name="web")
    return app


def create_app():
    origin = configure()
    from .main import app, current
    return attach(app, current, origin, "out")
