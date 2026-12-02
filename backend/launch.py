"""Restore local dependencies and launch the frozen Studio build on Windows."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener
import webbrowser


ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
ENV = ROOT / ".venv"
PYTHON = ENV / "Scripts" / "python.exe"
HOST, PORT = "127.0.0.1", 8765
URL = f"http://{HOST}:{PORT}"
NPM = (os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", "npm.cmd")


def run(command, cwd=ROOT):
    subprocess.run(command, cwd=cwd, check=True)


def fingerprint(paths):
    digest = hashlib.sha256()
    for path in sorted(paths):
        digest.update(path.relative_to(ROOT).as_posix().encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def refresh(marker, expected, available, command, cwd=ROOT):
    if available.is_file() and marker.is_file() and marker.read_text("ascii") == expected:
        return
    marker.unlink(missing_ok=True)
    run(command, cwd)
    if not available.is_file():
        raise RuntimeError(f"Setup completed without creating {available.relative_to(ROOT)}.")
    marker.write_text(expected, encoding="ascii")


def check_prerequisites():
    if sys.version_info[:2] != (3, 13):
        raise RuntimeError("Install Python 3.13 for Windows.")
    if not shutil.which("node.exe") or not shutil.which("npm.cmd"):
        raise RuntimeError("Install Node.js 22.12 or later with npm and add it to PATH.")
    node = subprocess.check_output(["node.exe", "--version"], text=True).strip().removeprefix("v")
    version = tuple(map(int, node.split(".")[:2]))
    if version < (22, 12):
        raise RuntimeError(f"Node.js 22.12 or later is required. Found {node}.")
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            probe.bind((HOST, PORT))
        except OSError as exc:
            raise RuntimeError(f"{URL} is already in use. Stop the other server and try again.") from exc
    return node


def restore(node):
    if not PYTHON.is_file():
        print("Creating the local Python environment…", flush=True)
        run([sys.executable, "-m", "venv", str(ENV)])
    requirement = ROOT / "requirements.txt"
    refresh(ENV / ".runtime-stamp", fingerprint([requirement]),
            ENV / "Lib" / "site-packages" / "fastapi" / "__init__.py",
            [str(PYTHON), "-m", "pip", "install", "-r", "requirements.txt"])

    package_files = [FRONTEND / name for name in ("package.json", "package-lock.json")]
    dependency_key = f"{node}:{fingerprint(package_files)}"
    refresh(FRONTEND / "node_modules" / ".lock-stamp", dependency_key,
            FRONTEND / "node_modules" / ".bin" / "vite.cmd",
            [*NPM, "ci", "--no-audit", "--no-fund"], FRONTEND)

    build_files = [*package_files, *(FRONTEND / "src").rglob("*"), *(FRONTEND / "public").rglob("*"),
                   FRONTEND / "index.html", FRONTEND / "vite.config.ts", FRONTEND / "tsconfig.json"]
    build_key = f"{dependency_key}:{fingerprint([path for path in build_files if path.is_file()])}"
    refresh(FRONTEND / "dist" / ".build-stamp", build_key, FRONTEND / "dist" / "index.html",
            [*NPM, "run", "build"], FRONTEND)


def serve():
    opener = build_opener(ProxyHandler({}))
    child = subprocess.Popen([str(PYTHON), "-X", "utf8", "-m", "uvicorn", "backend.main:app",
                              "--host", HOST, "--port", str(PORT), "--no-access-log"], cwd=ROOT)
    try:
        for _ in range(120):
            if child.poll() is not None:
                raise RuntimeError(f"The local server stopped with exit code {child.returncode}.")
            try:
                with opener.open(URL + "/api/health", timeout=1) as response:
                    if json.load(response).get("status") == "ok":
                        break
            except (URLError, TimeoutError):
                pass
            time.sleep(.25)
        else:
            raise RuntimeError(f"The local server did not become ready at {URL}.")
        print(f"VoxSense Studio is running at {URL}. Press Ctrl+C to stop.", flush=True)
        if os.environ.get("VOXSENSE_NO_BROWSER") != "1":
            if not webbrowser.open(URL):
                print(f"Open {URL} in your browser.", flush=True)
        return child.wait()
    except KeyboardInterrupt:
        return 0
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait()


if __name__ == "__main__":
    try:
        restore(check_prerequisites())
        sys.exit(serve())
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        print(f"VoxSense could not start: {exc}", file=sys.stderr)
        sys.exit(1)
