"""Keep package-based test runs away from the workspace database."""

import os
import tempfile
from pathlib import Path

_workspace = tempfile.TemporaryDirectory(prefix="orbit-tests-")
os.environ["DATABASE_URL"] = "sqlite:///" + (Path(_workspace.name) / "test.db").as_posix()
