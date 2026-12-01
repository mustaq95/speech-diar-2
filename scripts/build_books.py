"""Copy the book PDFs into the site and build a per-page text index for search.

The books are copyrighted (Maktaba-tul-Madinah), so they live only in books-src/ and web/public/books/,
both git-ignored: they ship to the live site via scripts/deploy_vercel.py but never to the public repo.
Usage: python3 scripts/build_books.py   (needs pdftotext from poppler-utils)
"""
import json
import os
import re
import shutil
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "books-src"), os.path.join(ROOT, "web", "public", "books")


def pages(pdf: str) -> list[str]:
    text = subprocess.run(["pdftotext", "-enc", "UTF-8", pdf, "-"], capture_output=True, text=True, check=True).stdout
    return [re.sub(r"\s+", " ", p).strip() for p in text.split("\f")][:-1]  # pdftotext ends with a form feed


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in sorted(os.listdir(SRC)):
        if name.endswith(".pdf"):
            shutil.copy(os.path.join(SRC, name), os.path.join(OUT, name))
            p = pages(os.path.join(SRC, name))
            with open(os.path.join(OUT, name[:-4] + ".json"), "w", encoding="utf-8") as f:
                json.dump(p, f, ensure_ascii=False, separators=(",", ":"))
            print(f"{name}: {len(p)} pages")


if __name__ == "__main__":
    main()
