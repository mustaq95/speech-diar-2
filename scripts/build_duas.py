"""Cut the Tawaf and Sa'i du'as out of Rafiq-ul-Haramayn (English) for the counter screen.

The Arabic is kept exactly as printed: each du'a's green Arabic is cropped from the page (handwritten notes in the
PDF are left out) and saved as an image; the book's English translation is taken from its text layer.
Output (git-ignored, like the books, because the book is copyrighted): web/public/books/duas/*.webp + duas.json.
Usage: python3 scripts/build_duas.py   (needs poppler-utils and Pillow)
"""
import json
import os
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "books-src", "rafiq-ul-haramayn-en.pdf")
OUT = os.path.join(ROOT, "web", "public", "books", "duas")
DPI = 220

# (id, page, text that ends just above the Arabic, text that starts just below it). Pages are PDF page numbers.
SECTIONS = [
    ("tawaf-start", 85, "recite this Du", "Perform Istil"),
    ("tawaf-yemeni", 84, "as well:", "Our Rab!"),
    *[(f"tawaf-{i + 1}", p, f"Supplication of {w} round", "Translation:")
      for i, (w, p) in enumerate([("first", 83), ("second", 85), ("third", 87), ("fourth", 89), ("fifth", 91), ("sixth", 93), ("seventh", 94)])],
    ("sai-safa-verse", 103, "then recite the following Du", "Translation:"),
    ("sai-safa", 104, "of mount", "Translation:"),
    ("sai-descend", 109, "when descending", "Translation:"),
    ("sai-green", 110, "between green marks", "Translation:"),
]
# Short du'as the book gives without a translation next to them.
GIVEN = {
    "tawaf-start": ("Bismillāhi wal-ḥamdu lillāhi wallāhu akbar, waṣ-ṣalātu was-salāmu ‘alā rasūlillāh",
                    "In the name of Allah, all praise is for Allah, Allah is the Greatest, and blessings and peace be upon the Messenger of Allah."),
    "tawaf-yemeni": ("Rabbanā ātinā fi d-dunyā ḥasanatan wa fi l-ākhirati ḥasanatan wa qinā ‘adhāba n-nār",
                     "Our Rab! Grant us good in this world and good in the Hereafter and save us from the torment of hell-fire."),
}


def words(page: int):
    """Words on a page with their boxes (PDF points), in reading order."""
    with tempfile.NamedTemporaryFile(suffix=".html") as f:
        subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-bbox", PDF, f.name], check=True)
        html = open(f.name, encoding="utf-8").read()
    out = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', html):
        out.append((float(m[1]), float(m[2]), float(m[3]), float(m[4]), re.sub(r"&\w+;", "", m[5])))
    return out


def find(page: int, phrase: str, below: float = 0):
    """Top and bottom (points) of the first line below `below` where `phrase` starts, or None."""
    ws = words(page)
    first = phrase.split()[0]
    for i, w in enumerate(ws):
        if w[1] > below and w[4].startswith(first):
            text = " ".join(x[4] for x in ws[i:i + 8])
            if text.startswith(phrase) or phrase in text:
                return w[1], w[3]
    return None


def render(page: int) -> Image.Image:
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-r", str(DPI), "-png", "-hide-annotations", PDF, f"{d}/p"], check=True)
        return Image.open(f"{d}/{os.listdir(d)[0]}").convert("RGB")


def green_box(img: Image.Image, y0: float, y1: float):
    """Bounding box of the green Arabic between two heights (points)."""
    s = DPI / 72
    top, bot = int(y0 * s), int(y1 * s)
    px, w = img.load(), img.width
    xs, ys = [], []
    for y in range(top, bot, 2):
        for x in range(0, w, 2):
            r, g, b = px[x, y]
            if g > r + 45 and g > b + 15:
                xs.append(x); ys.append(y)
    if not xs:
        return None
    pad = int(6 * s)
    return max(min(xs) - pad, 0), max(min(ys) - pad, 0), min(max(xs) + pad, w), min(max(ys) + pad, img.height)


def translation(page: int, nth: int = 0) -> str:
    """The book's `nth` English translation paragraph on `page`, joined across page breaks."""
    text = ""
    for p in (page, page + 1, page + 2):
        t = subprocess.run(["pdftotext", "-f", str(p), "-l", str(p), "-layout", PDF, "-"], capture_output=True, text=True).stdout
        lines = t.splitlines()
        if not text:
            hits = [n for n, l in enumerate(lines) if "Translation:" in l]
            if len(hits) <= nth:
                return ""
            i = hits[nth]
            lines = lines[i:]
        else:
            lines = lines[1:]  # running header
            while lines and not lines[0].strip():
                lines.pop(0)
        para, ended = [], False
        for n, l in enumerate(lines):
            if not l.strip():
                if para and any(x.strip() for x in lines[n + 1:]):  # a blank line ends it only if more text follows on this page
                    ended = True
                    break
                continue
            para.append(l.strip())
        text += " " + " ".join(para)
        if ended or re.search(r"[.!?”\"]\s*$", re.sub(r"[\x00-\x1f\s]+$", "", text)):  # carry on to the next page only mid-sentence
            break
    t = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text.split("Translation:", 1)[-1])  # honorific glyphs extract as control codes
    t = re.sub(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]+", " ", t)  # honorific glyphs extract as stray Arabic
    t = re.sub(r"%(?:[\s'+,*)]|\((?=[\s']))+", " ﷺ ", t)  # the Prophet's honorific extracts as "%  ' + (' , * )"
    t = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ue000-\uf8ff]", "", t)  # direction marks, private glyphs
    t = re.sub(r"\s+([!.,;:])", r"\1", re.sub(r"\s{2,}", " ", t)).strip()
    t = re.sub(r"\s*❁.*$", "", t)
    return t


def main():
    os.makedirs(OUT, exist_ok=True)
    items = {}
    for sid, page, after, before in SECTIONS:
        imgs, p, y0 = [], page, find(page, after)[1] + 1
        while True:
            img = render(p)
            end = find(p, before, y0)
            y1 = end[0] - 1 if end else img.height * 72 / DPI - 40  # stop above the page footer
            box = green_box(img, y0, y1)
            if box:
                crop = img.crop(box)
                name = f"{sid}-{len(imgs) + 1}.webp"
                crop.save(os.path.join(OUT, name), "WEBP", quality=82)
                imgs.append({"src": f"/books/duas/{name}", "w": crop.width, "h": crop.height})
            if end or p > page + 3:
                break
            p, y0 = p + 1, 45  # below the running header
        tr, en = GIVEN.get(sid, (None, None))
        nth = sum(1 for w in words(p) if w[4].startswith("Translation:") and end and w[1] < end[0])
        items[sid] = {"page": page, "imgs": imgs, "en": en or translation(p, nth), **({"tr": tr} if tr else {})}
        print(f"{sid}: {len(imgs)} image(s), pages {page}-{p}, translation {len(items[sid]['en'])} chars")
    with open(os.path.join(ROOT, "web", "public", "books", "duas.json"), "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
