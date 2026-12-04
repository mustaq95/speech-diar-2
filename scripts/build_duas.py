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
    # Madinah: Salam at the blessed grave, Al-Baqi', I'tikaf, farewell.
    ("md-nabi", 178, "also contrary to Sunna", "Salām be upon you O Prophet"),
    ("md-abubakr", 179, "Salām to him in these words", "Salām be upon you, O the successor"),
    ("md-umar", 179, "Salām to Sayyidunā Fārūq", "Salām be upon you, O the chief"),
    ("md-both", 180, "Ṣiddīq Akbar and Fārūq", "Salām be upon both"),
    ("md-itikaf", 184, "is as follows:", "Translation:"),
    ("md-baqi", 187, "Salām to those buried", "Salām be upon you, O the believers"),
    ("md-farewell", 188, "Al-Wada’ Yā", "Al-Wadā’ Tājdār"),
]
# Short du'as printed inside a sentence (no block to crop): the Arabic is typed here instead.
INLINE = {
    "md-enter": (175, "اَلصَّلٰوةُ وَالسَّلَامُ عَلَيْكَ يَا رَسُوْلَ اللّٰهِ · بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ"),
    "md-shafaah": (178, "اَسْئَلُكَ الشَّفَاعَةَ يَا رَسُوْلَ اللّٰهِ"),
}
# Short du'as the book gives without a translation next to them.
GIVEN = {
    "tawaf-start": ("Bismillāhi wal-ḥamdu lillāhi wallāhu akbar, waṣ-ṣalātu was-salāmu ‘alā rasūlillāh",
                    "In the name of Allah, all praise is for Allah, Allah is the Greatest, and blessings and peace be upon the Messenger of Allah."),
    "tawaf-yemeni": ("Rabbanā ātinā fi d-dunyā ḥasanatan wa fi l-ākhirati ḥasanatan wa qinā ‘adhāba n-nār",
                     "Our Rab! Grant us good in this world and good in the Hereafter and save us from the torment of hell-fire."),
    # Madinah: transliteration added here; English is the book's (the farewell has none in the book, so it is ours).
    "md-enter": ("Aṣ-ṣalātu was-salāmu ‘alayka yā Rasūlallāh … Bismillāhi r-Raḥmāni r-Raḥīm",
                 "Blessings and peace be upon you, O Messenger of Allah. (Pause a little, as if asking his permission to enter.) In the name of Allah, the Most Gracious, the Most Merciful. Then step in with your right foot."),
    "md-shafaah": ("As’aluka sh-shafā‘ata yā Rasūlallāh", "I am begging you for intercession, Yā Rasūlallāh ﷺ."),
    "md-nabi": ("As-salāmu ‘alayka ayyuha n-Nabiyyu wa raḥmatullāhi wa barakātuh. As-salāmu ‘alayka yā Rasūlallāh. As-salāmu ‘alayka yā khayra khalqillāh. "
                "As-salāmu ‘alayka yā shafī‘a l-mudhnibīn. As-salāmu ‘alayka wa ‘alā ālika wa aṣḥābika wa ummatika ajma‘īn",
                "Salām be upon you O Prophet ﷺ and Allah’s mercy and blessings! Salām be upon you O Rasūl of Allah ﷺ! Salām be upon you O the best of Allah’s creation! "
                "Salām be upon you O the one who will intercede for the sinners! Salām be upon you, upon your family, upon your companions and upon your entire Ummah!"),
    "md-abubakr": ("As-salāmu ‘alayka yā khalīfata Rasūlillāh. As-salāmu ‘alayka yā wazīra Rasūlillāh. As-salāmu ‘alayka yā ṣāḥiba Rasūlillāhi fi l-ghār, wa raḥmatullāhi wa barakātuh",
                   "Salām be upon you, O the successor of the Holy Prophet! Salām be upon you, O the vicegerent of the Holy Prophet! Salām be upon you, O the companion of the Holy Prophet in the cave Thawr! May mercies and blessings from Allah be upon you!"),
    "md-umar": ("As-salāmu ‘alayka yā amīra l-mu’minīn. As-salāmu ‘alayka yā mutammima l-arba‘īn. As-salāmu ‘alayka yā ‘izza l-Islāmi wa l-muslimīn, wa raḥmatullāhi wa barakātuh",
                "Salām be upon you, O the chief of the believers! Salām be upon you, O the one who completes the forty! O the one who is the dignity of Islam and the Muslims! May Salām, Allah’s mercy and blessings be upon you!"),
    "md-both": ("As-salāmu ‘alaykumā yā khalīfatay Rasūlillāh. As-salāmu ‘alaykumā yā wazīray Rasūlillāh. As-salāmu ‘alaykumā yā ḍajī‘ay Rasūlillāhi wa raḥmatullāhi wa barakātuh. "
                "As’alukumā sh-shafā‘ata ‘inda Rasūlillāhi ṣallallāhu ta‘ālā ‘alayhi wa ‘alaykumā wa bāraka wa sallam",
                "Salām be upon both of you, O the successors of the Holy Prophet! Salām be upon both of you, O the vicegerents of the Holy Prophet! Salām, Allah’s mercy and blessings be upon both of you "
                "who are resting beside the Holy Prophet ﷺ! I beg both of you to intercede with the Holy Prophet ﷺ for me. May Allah send Ṣalāt, Salām and blessings upon him and both of you!"),
    "md-itikaf": ("Nawaytu sunnata l-i‘tikāf", "I make the intention of Sunnah I’tikāf."),
    "md-baqi": ("As-salāmu ‘alaykum dāra qawmin mu’minīn, fa-innā in shā’ Allāhu bikum lāḥiqūn. Allāhumma-ghfir li-ahli l-Baqī‘i l-gharqad. Allāhumma-ghfir lanā wa lahum",
                "Salām be upon you, O the believers living here. If Allah wills, we are about to meet you. O Allah, forgive those buried in Baqī‘. O Allah, forgive us and them."),
    "md-farewell": ("Al-wadā‘u yā Rasūlallāh (×3). Al-firāqu yā Rasūlallāh (×3). Al-firāqu yā Ḥabīballāh, al-firāqu yā Nabiyyallāh, al-amānu yā Ḥabīballāh. "
                    "Lā ja‘alahu llāhu ta‘ālā ākhira l-‘ahdi minka wa lā min ziyāratika wa lā mina l-wuqūfi bayna yadayka illā min khayrin wa ‘āfiyatin wa ṣiḥḥatin wa salāmah. "
                    "In ‘ishtu in shā’ Allāhu ta‘ālā ji’tuk, wa in muttu fa-awda‘tu ‘indaka shahādatī wa amānatī wa ‘ahdī wa mīthāqī min yawminā hādhā ilā yawmi l-qiyāmah, "
                    "wa hiya shahādatu an lā ilāha illallāhu waḥdahu lā sharīka lah, wa ashhadu anna Muḥammadan ‘abduhu wa rasūluh. "
                    "Subḥāna rabbika rabbi l-‘izzati ‘ammā yaṣifūn, wa salāmun ‘ala l-mursalīn, wa l-ḥamdu lillāhi rabbi l-‘ālamīn. Āmīn, āmīn, āmīn, yā Rabba l-‘ālamīn, bi-ḥaqqi Ṭā-Hā wa Yā-Sīn",
                    "Farewell, O Messenger of Allah (three times). Parting, O Messenger of Allah (three times). Parting, O Beloved of Allah; parting, O Prophet of Allah; safety, O Beloved of Allah. "
                    "May Allah not make this my last time with you, nor my last visit, nor my last standing before you, except with goodness, well-being, health and safety. "
                    "If I live, Allah willing, I will come to you again; and if I die, I leave with you my testimony, my trust, my covenant and my pledge from this day until the Day of Judgement: "
                    "that there is no god but Allah alone, without partner, and I testify that Muhammad is His servant and His Messenger. Glorified is your Lord, the Lord of Honour, above what they describe; "
                    "peace be upon the Messengers; and all praise is for Allah, Lord of the worlds. Amin, amin, amin, O Lord of the worlds, by the right of Ṭā-Hā and Yā-Sīn. "
                    "(The book gives no English for this one; this translation is the app’s.)"),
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
    for sid, (page, ar) in INLINE.items():
        tr, en = GIVEN[sid]
        items[sid] = {"page": page, "imgs": [], "ar": ar, "tr": tr, "en": en}
    with open(os.path.join(ROOT, "web", "public", "books", "duas.json"), "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
