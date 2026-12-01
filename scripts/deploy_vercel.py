"""Deploy this repo's tracked app files to the Vercel project `umrah-pass` (production).

Vercel builds web/ and the Python function in api/ on its side.
Needs a Vercel token: set VERCEL_TOKEN, or run where a proxy injects it for api.vercel.com.
Usage: python3 scripts/deploy_vercel.py
"""
import base64
import hashlib
import json
import os
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE = ("vercel.json", "requirements.txt", "api/", "web/")
EXCLUDE = ("web/e2e/", "api/test_")


BOOKS = "web/public/books"  # built by scripts/build_books.py; deployed but never committed (copyrighted)
API = "https://api.vercel.com"
HEADERS = {"Authorization": "Bearer " + os.environ.get("VERCEL_TOKEN", "proxy-injected")}


def upload(raw: bytes) -> str:
    """Send a large file to Vercel's file store once; the deployment then refers to it by SHA-1."""
    sha = hashlib.sha1(raw).hexdigest()
    req = urllib.request.Request(f"{API}/v2/files", data=raw, method="POST",
                                 headers={**HEADERS, "Content-Type": "application/octet-stream", "x-vercel-digest": sha})
    urllib.request.urlopen(req, timeout=300).read()
    return sha


def files():
    tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    books = sorted(os.path.relpath(os.path.join(d, n), ROOT) for d, _, ns in os.walk(os.path.join(ROOT, BOOKS)) for n in ns)  # incl. duas/
    for path in tracked + books:
        if path.startswith(INCLUDE) and not path.startswith(EXCLUDE):
            with open(os.path.join(ROOT, path), "rb") as f:
                raw = f.read()
            if len(raw) > 512 * 1024:
                yield {"file": path, "sha": upload(raw), "size": len(raw)}
                continue
            try:
                yield {"file": path, "data": raw.decode("utf-8")}
            except UnicodeDecodeError:  # images and other binary files
                yield {"file": path, "data": base64.b64encode(raw).decode(), "encoding": "base64"}


def main():
    body = {"name": "umrah-pass", "target": "production", "files": list(files()), "projectSettings": {"framework": None}}
    req = urllib.request.Request(
        f"{API}/v13/deployments?skipAutoDetectionConfirmation=1",
        data=json.dumps(body).encode(),
        headers={**HEADERS, "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.load(r)
    print(f"{len(body['files'])} files -> https://{d['url']} ({d.get('readyState')})")


if __name__ == "__main__":
    sys.exit(main())
