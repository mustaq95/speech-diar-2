"""Deploy this repo's tracked app files to the Vercel project `umrah-pass` (production).

Vercel builds web/ and the Python function in api/ on its side.
Needs a Vercel token: set VERCEL_TOKEN, or run where a proxy injects it for api.vercel.com.
Usage: python3 scripts/deploy_vercel.py
"""
import base64
import json
import os
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE = ("vercel.json", "requirements.txt", "api/", "web/")
EXCLUDE = ("web/e2e/", "api/test_")


def files():
    tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    for path in tracked:
        if path.startswith(INCLUDE) and not path.startswith(EXCLUDE):
            with open(os.path.join(ROOT, path), "rb") as f:
                raw = f.read()
            try:
                yield {"file": path, "data": raw.decode("utf-8")}
            except UnicodeDecodeError:  # images and other binary files
                yield {"file": path, "data": base64.b64encode(raw).decode(), "encoding": "base64"}


def main():
    body = {"name": "umrah-pass", "target": "production", "files": list(files()), "projectSettings": {"framework": None}}
    req = urllib.request.Request(
        "https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1",
        data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ.get("VERCEL_TOKEN", "proxy-injected"), "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.load(r)
    print(f"{len(body['files'])} files -> https://{d['url']} ({d.get('readyState')})")


if __name__ == "__main__":
    sys.exit(main())
