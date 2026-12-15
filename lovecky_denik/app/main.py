"""Lovecký deník – server (FastAPI + SQLite). Běží jako aplikace Home Assistantu přes Ingress."""
import datetime as dt
import io
import json
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook
from openpyxl.styles import Font
from PIL import Image, ImageOps

from . import importer, svs_pdf
from .species import SPECIES_BY_KOD, DRUHY_LOVU, VYUZITI, meta

VERSION = "0.1.0"
DATA = os.environ.get("DATA_DIR", "/data")
PHOTOS = os.path.join(DATA, "photos")
DB_PATH = os.path.join(DATA, "lovecky_denik.db")
SABLONA = os.path.join(DATA, "svs_vzor7_prazdny.pdf")
PODPIS = os.path.join(DATA, "podpis.png")
STATIC = os.path.join(os.path.dirname(__file__), "static")
PLOMBA_RE = re.compile(r"^CZ\d{8}$")

os.makedirs(PHOTOS, exist_ok=True)

SCHEMA = """
CREATE TABLE IF NOT EXISTS nastaveni (klic TEXT PRIMARY KEY, hodnota TEXT);
CREATE TABLE IF NOT EXISTS plomby (
  id INTEGER PRIMARY KEY,
  cislo TEXT NOT NULL UNIQUE,
  datum_prijmu TEXT,
  stav TEXT NOT NULL DEFAULT 'volna',
  duvod TEXT,
  zdroj TEXT DEFAULT 'app',
  vytvoreno TEXT
);
CREATE TABLE IF NOT EXISTS ulovky (
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL,
  cas TEXT,
  druh TEXT NOT NULL,
  druh_popis TEXT,
  pohlavi TEXT NOT NULL DEFAULT 'neurceno',
  kategorie TEXT,
  vek INTEGER,
  hmotnost REAL,
  plomba TEXT,
  druh_lovu TEXT DEFAULT 'individualni',
  vyuziti TEXT,
  lat REAL,
  lon REAL,
  foto TEXT,
  poznamka TEXT,
  vzorek_stav TEXT,
  vzorek_datum TEXT,
  svs_poznamka TEXT,
  zdroj TEXT DEFAULT 'app',
  vytvoreno TEXT,
  upraveno TEXT
);
CREATE INDEX IF NOT EXISTS ix_ulovky_datum ON ulovky(datum);
CREATE INDEX IF NOT EXISTS ix_ulovky_plomba ON ulovky(plomba);
"""

PROFIL_KEYS = ["nazev", "adresa", "psc", "ic", "dic", "telefon", "fax", "email",
               "honitba_kod", "ku", "honitba_adresa", "okres", "jmeno", "druhy",
               "mapa_lat", "mapa_lon"]
ULOVEK_FIELDS = ["datum", "cas", "druh", "druh_popis", "pohlavi", "kategorie", "vek", "hmotnost",
                 "plomba", "druh_lovu", "vyuziti", "lat", "lon", "foto", "poznamka",
                 "vzorek_stav", "vzorek_datum", "svs_poznamka"]


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    try:
        yield con
        con.commit()
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()


with db() as _c:
    _c.executescript(SCHEMA)


def now():
    return dt.datetime.now().isoformat(timespec="seconds")


app = FastAPI(title="Lovecký deník", docs_url=None, redoc_url=None)


@app.exception_handler(ValueError)
async def _value_error(_req: Request, exc: ValueError):
    return JSONResponse({"detail": str(exc)}, status_code=400)


# ---------- meta & nastavení ----------

@app.get("/api/meta")
def get_meta():
    m = meta()
    m["verze"] = VERSION
    return m


def nacti_profil(con):
    rows = con.execute("SELECT klic, hodnota FROM nastaveni").fetchall()
    p = {r["klic"]: json.loads(r["hodnota"]) for r in rows}
    return {k: p.get(k) for k in PROFIL_KEYS}


@app.get("/api/nastaveni")
def get_nastaveni():
    with db() as con:
        p = nacti_profil(con)
    p["ma_sablonu"] = os.path.exists(SABLONA)
    p["ma_podpis"] = os.path.exists(PODPIS)
    return p


@app.put("/api/nastaveni")
async def put_nastaveni(req: Request):
    body = await req.json()
    with db() as con:
        for k in PROFIL_KEYS:
            if k in body:
                con.execute("INSERT INTO nastaveni(klic,hodnota) VALUES(?,?) "
                            "ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota",
                            (k, json.dumps(body[k], ensure_ascii=False)))
    return get_nastaveni()


@app.post("/api/nastaveni/sablona")
async def upload_sablona(soubor: UploadFile = File(...)):
    data = await soubor.read()
    if not data.startswith(b"%PDF"):
        raise ValueError("Soubor není PDF.")
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    text = reader.pages[0].extract_text() or ""
    if "vzor č. 7" not in text:
        raise ValueError("PDF nevypadá jako formulář SVS vzor č. 7.")
    with open(SABLONA, "wb") as f:
        f.write(data)
    return {"ok": True}


@app.post("/api/nastaveni/podpis")
async def upload_podpis(soubor: UploadFile = File(...)):
    data = await soubor.read()
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img).convert("RGBA")
    except Exception:
        raise ValueError("Soubor není obrázek.")
    img.thumbnail((1200, 450))
    # bílé pozadí → průhledné, ořez okrajů
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if r > 235 and g > 235 and b > 235:
                px[x, y] = (255, 255, 255, 0)
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    img.save(PODPIS)
    return {"ok": True}


@app.get("/api/nastaveni/podpis.png")
def get_podpis():
    if not os.path.exists(PODPIS):
        raise HTTPException(404)
    return FileResponse(PODPIS, headers={"Cache-Control": "no-store"})


@app.delete("/api/nastaveni/podpis")
def del_podpis():
    if os.path.exists(PODPIS):
        os.remove(PODPIS)
    return {"ok": True}


# ---------- plomby ----------

def parse_plomby(text):
    """Čísla plomb ve formátu CZ + 8 číslic, oddělená mezerou/čárkou/řádkem.
    Rozsah: CZ11163250-CZ11163255 nebo CZ11163250-55 (koncové číslice)."""
    cisla, chyby = [], []
    text = text.upper()
    pat = re.compile(r"(?:CZ)?\s*(\d{2})\s?(\d{6})(?:\s*[-–]\s*(?:(?:CZ)?\s*(\d{2})\s?(\d{6})|(\d{1,6})(?!\d)))?")
    zbytek, pos = [], 0
    for m in pat.finditer(text):
        zbytek.append(text[pos:m.start()])
        pos = m.end()
        start = m.group(1) + m.group(2)
        if m.group(3):
            end = m.group(3) + m.group(4)
        elif m.group(5):
            end = start[: 8 - len(m.group(5))] + m.group(5)
        else:
            cisla.append("CZ" + start)
            continue
        a, b = int(start), int(end)
        if b < a or b - a > 200:
            chyby.append(m.group(0).strip())
            continue
        cisla.extend(f"CZ{n:08d}" for n in range(a, b + 1))
    zbytek.append(text[pos:])
    chyby += [t for t in re.split(r"[,\s;]+", " ".join(zbytek)) if t]
    seen, uniq = set(), []
    for c in cisla:
        if c not in seen:
            seen.add(c)
            uniq.append(c)
    return uniq, chyby


@app.get("/api/plomby")
def get_plomby():
    with db() as con:
        rows = con.execute(
            "SELECT p.*, u.id AS ulovek_id, u.datum AS ulovek_datum, u.druh AS ulovek_druh "
            "FROM plomby p LEFT JOIN ulovky u ON u.plomba = p.cislo ORDER BY p.cislo").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["stav"] = "pouzita" if d["ulovek_id"] else ("zrusena" if d["stav"] == "zrusena" else "volna")
        out.append(d)
    return out


@app.post("/api/plomby/nahled")
async def nahled_plomb(req: Request):
    body = await req.json()
    cisla, chyby = parse_plomby(body.get("text", ""))
    with db() as con:
        existuji = {r[0] for r in con.execute("SELECT cislo FROM plomby")}
    return {"nove": [c for c in cisla if c not in existuji],
            "existujici": [c for c in cisla if c in existuji], "chyby": chyby}


@app.post("/api/plomby")
async def prijmi_plomby(req: Request):
    body = await req.json()
    cisla, chyby = parse_plomby(body.get("text", ""))
    if chyby:
        raise ValueError("Neplatná čísla: " + ", ".join(chyby))
    datum = body.get("datum") or dt.date.today().isoformat()
    pridano = []
    with db() as con:
        for c in cisla:
            cur = con.execute("INSERT OR IGNORE INTO plomby(cislo, datum_prijmu, stav, vytvoreno) "
                              "VALUES(?,?,'volna',?)", (c, datum, now()))
            if cur.rowcount:
                pridano.append(c)
    return {"pridano": pridano, "preskoceno": [c for c in cisla if c not in pridano]}


@app.patch("/api/plomby/{pid}")
async def uprav_plombu(pid: int, req: Request):
    body = await req.json()
    with db() as con:
        if "stav" in body:
            if body["stav"] not in ("volna", "zrusena"):
                raise ValueError("Neplatný stav.")
            con.execute("UPDATE plomby SET stav=?, duvod=? WHERE id=?",
                        (body["stav"], body.get("duvod") if body["stav"] == "zrusena" else None, pid))
        if "datum_prijmu" in body:
            con.execute("UPDATE plomby SET datum_prijmu=? WHERE id=?", (body["datum_prijmu"], pid))
    return {"ok": True}


@app.delete("/api/plomby/{pid}")
def smaz_plombu(pid: int):
    with db() as con:
        r = con.execute("SELECT p.cislo, (SELECT COUNT(*) FROM ulovky u WHERE u.plomba=p.cislo) n "
                        "FROM plomby p WHERE id=?", (pid,)).fetchone()
        if not r:
            raise HTTPException(404)
        if r["n"]:
            raise ValueError("Plomba je použitá na úlovku, nejde smazat.")
        con.execute("DELETE FROM plomby WHERE id=?", (pid,))
    return {"ok": True}


# ---------- fotky ----------

def _gps_from_exif(img):
    try:
        exif = img.getexif()
        gps = exif.get_ifd(0x8825)
        if not gps:
            return None, None

        def conv(v, ref):
            d, m, s = [float(x) for x in v]
            val = d + m / 60 + s / 3600
            return -val if ref in ("S", "W") else val
        lat = conv(gps[2], gps.get(1, "N"))
        lon = conv(gps[4], gps.get(3, "E"))
        if lat == 0 and lon == 0:
            return None, None
        return round(lat, 7), round(lon, 7)
    except Exception:
        return None, None


def _datetime_from_exif(img):
    try:
        exif = img.getexif()
        raw = exif.get_ifd(0x8769).get(36867) or exif.get(306)
        if raw:
            d = dt.datetime.strptime(str(raw)[:19], "%Y:%m:%d %H:%M:%S")
            return d.strftime("%Y-%m-%d"), d.strftime("%H:%M")
    except Exception:
        pass
    return None, None


@app.post("/api/foto")
async def nahraj_foto(soubor: UploadFile = File(...)):
    data = await soubor.read()
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:
        raise ValueError("Fotku se nepodařilo načíst (podporováno JPEG, PNG, WebP).")
    lat, lon = _gps_from_exif(img)
    datum, cas = _datetime_from_exif(img)
    img = ImageOps.exif_transpose(img).convert("RGB")
    name = uuid.uuid4().hex
    big = img.copy()
    big.thumbnail((1600, 1600))
    big.save(os.path.join(PHOTOS, name + ".jpg"), "JPEG", quality=85)
    img.thumbnail((360, 360))
    img.save(os.path.join(PHOTOS, name + "_t.jpg"), "JPEG", quality=80)
    return {"foto": name, "lat": lat, "lon": lon, "datum": datum, "cas": cas}


@app.get("/api/foto/{name}")
def get_foto(name: str, nahled: bool = False):
    if not re.fullmatch(r"[0-9a-f]{32}", name):
        raise HTTPException(404)
    path = os.path.join(PHOTOS, name + ("_t" if nahled else "") + ".jpg")
    if not os.path.exists(path):
        raise HTTPException(404)
    return FileResponse(path, headers={"Cache-Control": "max-age=31536000, immutable"})


# ---------- úlovky ----------

def _clean(body, con, ulovek_id=None):
    d = {k: body.get(k) for k in ULOVEK_FIELDS}
    for k, v in d.items():
        if isinstance(v, str):
            d[k] = v.strip() or None
    if not d["datum"] or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d["datum"]):
        raise ValueError("Vyplňte datum úlovku.")
    druh = SPECIES_BY_KOD.get(d["druh"])
    if not druh:
        raise ValueError("Vyberte druh zvěře.")
    if d["pohlavi"] not in ("samec", "samice", "neurceno"):
        raise ValueError("Vyberte pohlaví.")
    if not druh["kategorie"]:
        d["kategorie"] = None
        d["vek"] = None
    elif d["kategorie"] and d["kategorie"] not in {k["kod"] for k in druh["kategorie"]}:
        d["kategorie"] = None
    if not druh.get("popis"):
        d["druh_popis"] = None
    if d["cas"] and not re.fullmatch(r"\d{2}:\d{2}", d["cas"]):
        raise ValueError("Čas zadejte jako HH:MM.")
    for k in ("hmotnost", "lat", "lon"):
        if d[k] is not None:
            d[k] = float(str(d[k]).replace(",", "."))
    if d["vek"] is not None:
        d["vek"] = int(d["vek"])
    if d["plomba"]:
        p = d["plomba"].upper().replace(" ", "")
        if re.fullmatch(r"\d{8}", p):
            p = "CZ" + p
        if not PLOMBA_RE.match(p):
            raise ValueError("Plomba musí mít tvar CZ a 8 číslic.")
        jinde = con.execute("SELECT id FROM ulovky WHERE plomba=? AND id IS NOT ?", (p, ulovek_id)).fetchone()
        if jinde:
            raise ValueError(f"Plomba {p[:4]} {p[4:]} je už použitá na jiném úlovku.")
        d["plomba"] = p
    elif druh["splkat"] and d["druh_lovu"] not in ("uhyn", "srazeno"):
        raise ValueError("U spárkaté zvěře vyberte plombu.")
    if d["druh_lovu"] not in {k for k, _ in DRUHY_LOVU}:
        d["druh_lovu"] = "individualni"
    if d["vyuziti"] and d["vyuziti"] not in {k for k, _ in VYUZITI}:
        d["vyuziti"] = None
    if not druh.get("svs"):
        d["vzorek_stav"] = d["vzorek_datum"] = d["svs_poznamka"] = None
    elif not d["vzorek_stav"]:
        d["vzorek_stav"] = "ceka"
    if d["foto"] and not re.fullmatch(r"[0-9a-f]{32}", d["foto"]):
        d["foto"] = None
    return d


def _zajisti_plombu(con, cislo, datum):
    if cislo:
        con.execute("INSERT OR IGNORE INTO plomby(cislo, datum_prijmu, stav, zdroj, vytvoreno) "
                    "VALUES(?,?,'volna','auto',?)", (cislo, datum, now()))
        con.execute("UPDATE plomby SET stav='volna', duvod=NULL WHERE cislo=? AND stav='zrusena'", (cislo,))


@app.get("/api/ulovky")
def get_ulovky():
    with db() as con:
        return [dict(r) for r in con.execute("SELECT * FROM ulovky ORDER BY datum DESC, cas DESC, id DESC")]


@app.get("/api/ulovky/{uid}")
def get_ulovek(uid: int):
    with db() as con:
        r = con.execute("SELECT * FROM ulovky WHERE id=?", (uid,)).fetchone()
    if not r:
        raise HTTPException(404)
    return dict(r)


@app.post("/api/ulovky")
async def novy_ulovek(req: Request):
    body = await req.json()
    with db() as con:
        d = _clean(body, con)
        _zajisti_plombu(con, d["plomba"], d["datum"])
        cols = ULOVEK_FIELDS + ["zdroj", "vytvoreno", "upraveno"]
        vals = [d[k] for k in ULOVEK_FIELDS] + ["app", now(), now()]
        cur = con.execute(f"INSERT INTO ulovky({','.join(cols)}) VALUES({','.join('?' * len(cols))})", vals)
        uid = cur.lastrowid
    return get_ulovek(uid)


@app.put("/api/ulovky/{uid}")
async def uprav_ulovek(uid: int, req: Request):
    body = await req.json()
    with db() as con:
        old = con.execute("SELECT * FROM ulovky WHERE id=?", (uid,)).fetchone()
        if not old:
            raise HTTPException(404)
        d = _clean(body, con, uid)
        _zajisti_plombu(con, d["plomba"], d["datum"])
        sets = ",".join(f"{k}=?" for k in ULOVEK_FIELDS)
        con.execute(f"UPDATE ulovky SET {sets}, upraveno=? WHERE id=?",
                    [d[k] for k in ULOVEK_FIELDS] + [now(), uid])
        if old["foto"] and old["foto"] != d["foto"]:
            _smaz_foto(old["foto"])
    return get_ulovek(uid)


def _smaz_foto(name):
    for suffix in ("", "_t"):
        p = os.path.join(PHOTOS, f"{name}{suffix}.jpg")
        if os.path.exists(p):
            os.remove(p)


@app.delete("/api/ulovky/{uid}")
def smaz_ulovek(uid: int):
    with db() as con:
        old = con.execute("SELECT foto FROM ulovky WHERE id=?", (uid,)).fetchone()
        if not old:
            raise HTTPException(404)
        con.execute("DELETE FROM ulovky WHERE id=?", (uid,))
    if old["foto"]:
        _smaz_foto(old["foto"])
    return {"ok": True}  # plomba zůstává v evidenci a je znovu volná


@app.get("/api/ulovky/{uid}/svs.pdf")
def svs(uid: int, datum: str | None = None):
    with db() as con:
        u = con.execute("SELECT * FROM ulovky WHERE id=?", (uid,)).fetchone()
        if not u:
            raise HTTPException(404)
        profil = nacti_profil(con)
    if u["druh"] != "prase":
        raise ValueError("Objednávka SVS je jen pro prase divoké.")
    if not os.path.exists(SABLONA):
        raise ValueError("Chybí prázdný formulář SVS. Nahrajte ho v Nastavení.")
    chyby = svs_pdf.chybejici_udaje(profil, u["plomba"])
    if chyby:
        raise ValueError("Doplňte: " + ", ".join(chyby) + ".")
    d = dt.date.fromisoformat(datum) if datum else dt.date.today()
    pdf = svs_pdf.vytvor_pdf(SABLONA, profil, u["plomba"], f"{d.day}.{d.month}.{d.year}",
                             u["svs_poznamka"], PODPIS)
    name = f"Objednavka SVS {u['plomba']}.pdf"
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{name}"'})


# ---------- import / export ----------

_import_cache = {}


@app.post("/api/import/nahled")
async def import_nahled(soubor: UploadFile = File(...)):
    zaznamy, varovani = importer.parse_export(await soubor.read())
    with db() as con:
        existujici = {(r["datum"], r["druh"], r["plomba"], r["cas"])
                      for r in con.execute("SELECT datum, druh, plomba, cas FROM ulovky")}
        plomby_pouzite = {r[0] for r in con.execute("SELECT plomba FROM ulovky WHERE plomba IS NOT NULL")}
    nove, duplicitni = [], 0
    for z in zaznamy:
        if (z["datum"], z["druh"], z["plomba"], z["cas"]) in existujici or (z["plomba"] and z["plomba"] in plomby_pouzite):
            duplicitni += 1
        else:
            nove.append(z)
    token = uuid.uuid4().hex
    _import_cache.clear()
    _import_cache[token] = nove
    pocty = {}
    for z in nove:
        pocty[SPECIES_BY_KOD[z["druh"]]["nazev"]] = pocty.get(SPECIES_BY_KOD[z["druh"]]["nazev"], 0) + 1
    return {
        "token": token, "celkem": len(zaznamy), "nove": len(nove), "duplicitni": duplicitni,
        "s_polohou": sum(1 for z in nove if z["lat"]), "s_plombou": sum(1 for z in nove if z["plomba"]),
        "od": min((z["datum"] for z in nove), default=None), "do": max((z["datum"] for z in nove), default=None),
        "druhy": pocty, "varovani": varovani,
    }


@app.post("/api/import/potvrdit")
async def import_potvrdit(req: Request):
    token = (await req.json()).get("token")
    zaznamy = _import_cache.pop(token, None)
    if zaznamy is None:
        raise ValueError("Náhled importu vypršel, nahrajte soubor znovu.")
    with db() as con:
        for z in zaznamy:
            if z["plomba"]:
                con.execute("INSERT OR IGNORE INTO plomby(cislo, datum_prijmu, stav, zdroj, vytvoreno) "
                            "VALUES(?,?,'volna','import',?)", (z["plomba"], z["datum"], now()))
            cols = list(z.keys()) + ["zdroj", "vytvoreno", "upraveno"]
            con.execute(f"INSERT INTO ulovky({','.join(cols)}) VALUES({','.join('?' * len(cols))})",
                        list(z.values()) + ["import", now(), now()])
    return {"importovano": len(zaznamy)}


def _label(seznam, kod):
    return next((n for k, n in seznam if k == kod), kod or "")


@app.get("/api/export.xlsx")
def export(ids: str | None = None):
    if ids is not None:
        ids = [int(x) for x in ids.split(",") if x.strip().isdigit()]
    with db() as con:
        rows = [dict(r) for r in con.execute("SELECT * FROM ulovky ORDER BY datum, cas")]
    if ids is not None:
        ids = set(ids)
        rows = [r for r in rows if r["id"] in ids]
    wb = Workbook()
    ws = wb.active
    ws.title = "Úlovky"
    hdr = ["Datum", "Čas", "Druh", "Popis druhu", "Pohlaví", "Věková kategorie", "Věk (roky)",
           "Hmotnost vyvrženého kusu [kg]", "Plomba", "Druh lovu", "Využití", "Zem. šířka", "Zem. délka",
           "Vzorek SVS", "Poznámka"]
    ws.append(hdr)
    for c in ws[1]:
        c.font = Font(bold=True)
    from .species import VZOREK_STAVY, POHLAVI
    for r in rows:
        sp = SPECIES_BY_KOD.get(r["druh"], {"nazev": r["druh"], "kategorie": []})
        kat = next((k["nazev"] for k in sp["kategorie"] if k["kod"] == r["kategorie"]), "")
        ws.append([
            dt.date.fromisoformat(r["datum"]), r["cas"], sp["nazev"], r["druh_popis"],
            _label(POHLAVI, r["pohlavi"]), kat, r["vek"], r["hmotnost"],
            f"{r['plomba'][:4]} {r['plomba'][4:]}" if r["plomba"] else None,
            _label(DRUHY_LOVU, r["druh_lovu"]), _label(VYUZITI, r["vyuziti"]) if r["vyuziti"] else None,
            r["lat"], r["lon"], _label(VZOREK_STAVY, r["vzorek_stav"]) if r["vzorek_stav"] else None,
            r["poznamka"],
        ])
        ws.cell(ws.max_row, 1).number_format = "D.M.YYYY"
    for col, w in zip("ABCDEFGHIJKLMNO", [11, 7, 16, 14, 10, 24, 9, 12, 14, 26, 20, 11, 11, 18, 40]):
        ws.column_dimensions[col].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="ulovky.xlsx"'})


# ---------- frontend ----------

@app.get("/")
def index():
    return FileResponse(os.path.join(STATIC, "index.html"), headers={"Cache-Control": "no-cache"})


app.mount("/static", StaticFiles(directory=STATIC), name="static")
