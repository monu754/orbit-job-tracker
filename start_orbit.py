"""Launch both local processes with a single lifetime."""

import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import webbrowser

os.chdir(Path(__file__).parent)


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        return False


def start():
    if listening(3000) or listening(8010):
        sys.exit(
            "Port 3000 or 8010 is already occupied. If Orbit is running, open http://127.0.0.1:3000"
        )
    if not Path(".next/BUILD_ID").exists():
        sys.exit("Run npm run build before launching.")
    jobs = []
    try:
        jobs.append(
            subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "backend.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "8010",
                ]
            )
        )
        jobs.append(
            subprocess.Popen(
                [
                    "node",
                    "node_modules/next/dist/bin/next",
                    "start",
                    "--hostname",
                    "127.0.0.1",
                    "--port",
                    "3000",
                ]
            )
        )
        opened = False
        while all(job.poll() is None for job in jobs):
            if not opened and listening(3000) and listening(8010):
                opened = True
                webbrowser.open("http://127.0.0.1:3000")
            time.sleep(0.8)
        sys.exit("A service stopped. Check the output above.")
    except KeyboardInterrupt:
        pass
    finally:
        for job in jobs:
            if job.poll() is None:
                job.terminate()
        for job in jobs:
            job.wait()


if __name__ == "__main__":
    start()
