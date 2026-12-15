"""Import úlovků z excelového exportu eMyslivosti (Úlovky > XLS, detailní přehled)."""
import datetime as dt
import io
import re

from openpyxl import load_workbook

from .species import SPECIES_BY_NAZEV, DRUHY_LOVU, VYUZITI

LOV_BY_NAZEV = {n.lower(): k for k, n in DRUHY_LOVU}
VYUZITI_BY_NAZEV = {n.lower(): k for k, n in VYUZITI}
TRIDA = {"i. věk. třída": 1, "ii. věk. třída": 2, "iii. věk. třída": 3}


def normalize_plomba(s):
    if not s:
        return None
    m = re.fullmatch(r"\s*CZ\s*(\d{2})\s*(\d{6})\s*", str(s), re.I)
    return f"CZ{m.group(1)}{m.group(2)}" if m else None


def _cell(row, idx, name):
    i = idx.get(name)
    return row[i] if i is not None and i < len(row) else None


def _kategorie(druh, pohlavi_raw, trida_raw, vek):
    """Vrátí (pohlavi, kategorie) podle sloupců eMyslivosti."""
    if not druh["kategorie"]:
        return None
    if pohlavi_raw == "mládě":
        return "mlade"
    trida = TRIDA.get((trida_raw or "").strip().lower())
    if pohlavi_raw == "samec" and trida:
        return f"samec{trida}"
    if pohlavi_raw == "samice":
        if druh["kod"] == "prase":
            if vek is None:
                return None
            return "loncacka" if vek <= 1 else "bachyne"
        return "samice"
    return None


def parse_export(data: bytes):
    """Vrátí (zaznamy, varovani). Záznamy jsou slovníky polí úlovku."""
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    hdr_i = next((i for i, r in enumerate(rows[:15]) if r and r[0] == "Datum úlovku"), None)
    if hdr_i is None:
        raise ValueError("V souboru chybí řádek se záhlavím „Datum úlovku“. Je to export úlovků z eMyslivosti?")
    idx = {str(h).strip(): i for i, h in enumerate(rows[hdr_i]) if h}
    out, warn = [], []
    for n, row in enumerate(rows[hdr_i + 1:], start=hdr_i + 2):
        datum = _cell(row, idx, "Datum úlovku")
        if not datum:
            continue
        if isinstance(datum, str):
            try:
                datum = dt.datetime.strptime(datum.strip(), "%d.%m.%Y")
            except ValueError:
                warn.append(f"Řádek {n}: neznámé datum „{datum}“, přeskočeno")
                continue
        druh_nazev = (_cell(row, idx, "Druh zvěře") or "").strip()
        druh = SPECIES_BY_NAZEV.get(druh_nazev.lower())
        popis = None
        if not druh:
            druh = SPECIES_BY_NAZEV["ostatní"]
            popis = druh_nazev or None
        p_raw = (_cell(row, idx, "Pohlaví") or "").strip() or None
        p_ml = (_cell(row, idx, "Pohlaví mláděte") or "").strip() or None
        vek = _cell(row, idx, "Věk")
        vek = int(vek) if isinstance(vek, (int, float)) else None
        if p_raw in ("samec", "samice"):
            pohlavi = p_raw
        elif p_raw == "mládě" and p_ml in ("samec", "samice"):
            pohlavi = p_ml
        else:
            pohlavi = "neurceno"
        kategorie = _kategorie(druh, p_raw, _cell(row, idx, "Věková třída"), vek)
        cas = _cell(row, idx, "Čas lovu")
        if isinstance(cas, dt.time):
            cas = cas.strftime("%H:%M")
        cas = cas if isinstance(cas, str) and re.fullmatch(r"\d{1,2}:\d{2}", cas.strip()) else None
        if cas:
            h, m = cas.strip().split(":")
            cas = f"{int(h):02d}:{m}"
        lat = lon = None
        gps = _cell(row, idx, "GPS souřadnice")
        if gps:
            try:
                a, b = [float(x) for x in str(gps).split(",")[:2]]
                if 48 < a < 52 and 11 < b < 19.5:
                    lat, lon = a, b
            except ValueError:
                pass
        plomba_raw = _cell(row, idx, "Číslo plomby")
        plomba = normalize_plomba(plomba_raw)
        if plomba_raw and not plomba:
            warn.append(f"Řádek {n}: neznámý formát plomby „{plomba_raw}“")
        hmot = _cell(row, idx, "Hmotnost vyvrženého kusu [kg] - HVK")
        hmot = float(hmot) if isinstance(hmot, (int, float)) else None
        lov = LOV_BY_NAZEV.get((_cell(row, idx, "Druh lovu") or "").strip().lower(), "individualni")
        vyuziti = VYUZITI_BY_NAZEV.get((_cell(row, idx, "Využití uloveného kusu") or "").strip().lower())
        pozn = []
        if (_cell(row, idx, "Osobní poznámka") or "").strip():
            pozn.append(str(_cell(row, idx, "Osobní poznámka")).strip())
        if _cell(row, idx, "Dosled") == "Ano":
            pozn.append("Dosled")
        out.append({
            "datum": datum.strftime("%Y-%m-%d"),
            "cas": cas,
            "druh": druh["kod"],
            "druh_popis": popis,
            "pohlavi": pohlavi,
            "kategorie": kategorie,
            "vek": vek,
            "hmotnost": hmot,
            "plomba": plomba,
            "druh_lovu": lov,
            "vyuziti": vyuziti,
            "lat": lat,
            "lon": lon,
            "poznamka": "; ".join(pozn) or None,
            "vzorek_stav": "import" if druh.get("svs") else None,
        })
    return out, warn
