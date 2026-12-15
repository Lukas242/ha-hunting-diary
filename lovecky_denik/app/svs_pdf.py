"""Objednávka laboratorního vyšetření na svalovce u divokých prasat (SVS, vzor č. 7).

Podkladem je prázdný formulář uložený z Wordu jako PDF (verze 2025-12-19).
Údaje se dopisují na souřadnice změřené z formuláře vyplněného ve Wordu;
odchylka proti Wordu je do 0,25 bodu.
"""
import io
import os

from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

_FONT_CANDIDATES = [
    os.path.join(os.path.dirname(__file__), "fonts", "LiberationSans-Regular.ttf"),
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]
FONT = "FormSans"
for _f in _FONT_CANDIDATES:
    if os.path.exists(_f):
        pdfmetrics.registerFont(TTFont(FONT, _f))
        break
else:  # pragma: no cover
    raise RuntimeError("Chybí písmo LiberationSans-Regular.ttf")

PAGE_H = 841.92
SIZE = 10
_BASE = 0.905 * SIZE - 1.15  # kalibrováno proti vzoru z Wordu


def _y(top):
    return PAGE_H - (top + _BASE)


FIELDS = {  # pole: (x začátku hodnoty, horní hrana řádku)
    "nazev": (91.6, 192.0),
    "adresa": (63.7, 214.6),
    "psc": (472.2, 214.6),
    "ic": (42.1, 237.3),
    "telefon": (65.4, 260.0),
    "email": (60.5, 282.8),
    "honitba_adresa": (148.9, 368.0),
}
AFTER_LABEL = {  # pole, jejichž hodnota začíná hned za popiskem
    "dic": ("DIČ ", 302.9, 237.3),
    "fax": ("Fax ", 302.9, 260.0),
    "okres": ("Okres ", 26.6, 391.1),
}
DATUM = (61.6, 636.9)
HONITBA_X = [97.5, 111.7, 125.9, 140.1, 154.2, 168.4, 182.5, 196.7, 210.9, 225.2]
KU_X = [296.0, 310.1, 324.3, 338.6, 352.8, 366.9]
DIGITS_TOP = 345.9
PLOMBA_X = [148.5, 161.9, 175.5, 188.9, 202.6, 216.1, 229.6, 243.1]
ROW1_TOP = 432.6
CHECK_TOP, CHECK_BOTTOM = 432.05, 441.55
CHECK_PRASE = (45.96, 55.44)
CHECK_PIRKO = (324.55, 334.03)
POZNAMKA_X = 472.0  # za „Ostatní: Druh“ (např. ACH)
SIG_BOX = (408.0, 601.0, 552.0, 654.0)  # x0, top, x1, bottom
NAME_CENTER_X = 449.9 + 64.5 / 2  # střed jména pod podpisem ve vzoru
NAME_TOP = 642.4


def chybejici_udaje(profil, plomba):
    """Povinné údaje pro proplacení příspěvku: číslo honitby a číslo plomby."""
    chyby = []
    if len(digits(profil.get("honitba_kod"))) != 10:
        chyby.append("číslo honitby (10 číslic za CZ) v Nastavení")
    if len(digits(plomba)) != 8:
        chyby.append("číslo plomby úlovku")
    if not profil.get("nazev"):
        chyby.append("název uživatele honitby v Nastavení")
    if not profil.get("jmeno"):
        chyby.append("jméno předávajícího v Nastavení")
    return chyby


def digits(s):
    return "".join(ch for ch in str(s or "") if ch.isdigit())


def _overlay(profil, plomba, datum, poznamka, podpis_path):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(595.32, PAGE_H))
    c.setFont(FONT, SIZE)
    for key, (x, top) in FIELDS.items():
        val = (profil.get(key) or "").strip()
        if val:
            c.drawString(x, _y(top), val)
    for key, (label, x, top) in AFTER_LABEL.items():
        val = (profil.get(key) or "").strip()
        if val:
            c.drawString(x + pdfmetrics.stringWidth(label, FONT, SIZE), _y(top), val)
    for x, ch in zip(HONITBA_X, digits(profil.get("honitba_kod"))):
        c.drawString(x, _y(DIGITS_TOP), ch)
    for x, ch in zip(KU_X, digits(profil.get("ku"))):
        c.drawString(x, _y(DIGITS_TOP), ch)
    for x, ch in zip(PLOMBA_X, digits(plomba)):
        c.drawString(x, _y(ROW1_TOP), ch)
    c.setLineWidth(0.48)
    for x0, x1 in (CHECK_PRASE, CHECK_PIRKO):
        c.line(x0, PAGE_H - CHECK_TOP, x1, PAGE_H - CHECK_BOTTOM)
        c.line(x0, PAGE_H - CHECK_BOTTOM, x1, PAGE_H - CHECK_TOP)
    if poznamka:
        c.drawString(POZNAMKA_X, _y(ROW1_TOP), poznamka[:14])
    c.drawString(DATUM[0], _y(DATUM[1]), datum)
    if podpis_path and os.path.exists(podpis_path):
        x0, top, x1, bottom = SIG_BOX
        img = ImageReader(podpis_path)
        iw, ih = img.getSize()
        bw, bh = x1 - x0, bottom - top
        scale = min(bw / iw, bh / ih)
        w, h = iw * scale, ih * scale
        c.drawImage(img, x0 + (bw - w) / 2, PAGE_H - bottom + (bh - h) / 2, w, h, mask="auto")
    jmeno = (profil.get("jmeno") or "").strip()
    if jmeno:
        c.drawCentredString(NAME_CENTER_X, _y(NAME_TOP), jmeno)
    c.save()
    buf.seek(0)
    return buf


def vytvor_pdf(sablona_path, profil, plomba, datum, poznamka=None, podpis_path=None):
    page = PdfReader(sablona_path).pages[0]
    page.merge_page(PdfReader(_overlay(profil, plomba, datum, poznamka, podpis_path)).pages[0])
    out = PdfWriter()
    out.add_page(page)
    out.add_metadata({"/Title": f"Objednávka SVS – plomba {plomba}"})
    buf = io.BytesIO()
    out.write(buf)
    return buf.getvalue()
