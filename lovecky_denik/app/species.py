"""Číselníky: druhy zvěře, věkové kategorie, druhy lovu, využití.

Věkové třídy samců podle vyhlášky č. 553/2004 Sb., § 4 odst. 2.
"""

# kategorie: kód -> popisek; 'pohlavi' říká, pro které pohlaví se nabízí (None = vždy)
SPECIES = [
    {
        "kod": "prase", "nazev": "Prase divoké", "splkat": True, "svs": True,
        "kategorie": [
            {"kod": "mlade", "nazev": "sele", "pohlavi": None},
            {"kod": "samec1", "nazev": "lončák (I. tř., 1–2 roky)", "kratce": "lončák", "pohlavi": "samec"},
            {"kod": "samec2", "nazev": "kňour II. tř. (3–4 roky)", "kratce": "kňour II.", "pohlavi": "samec"},
            {"kod": "samec3", "nazev": "kňour III. tř. (5+ let)", "kratce": "kňour III.", "pohlavi": "samec"},
            {"kod": "loncacka", "nazev": "lončačka", "pohlavi": "samice"},
            {"kod": "bachyne", "nazev": "bachyně", "pohlavi": "samice"},
        ],
    },
    {
        "kod": "srnec", "nazev": "Srnec obecný", "splkat": True,
        "kategorie": [
            {"kod": "mlade", "nazev": "srnče", "pohlavi": None},
            {"kod": "samec1", "nazev": "srnec I. tř. (10 měs. – 2 roky)", "kratce": "srnec I.", "pohlavi": "samec"},
            {"kod": "samec2", "nazev": "srnec II. tř. (3–4 roky)", "kratce": "srnec II.", "pohlavi": "samec"},
            {"kod": "samec3", "nazev": "srnec III. tř. (5+ let)", "kratce": "srnec III.", "pohlavi": "samec"},
            {"kod": "samice", "nazev": "srna", "pohlavi": "samice"},
        ],
    },
    {
        "kod": "jelen", "nazev": "Jelen evropský", "splkat": True,
        "kategorie": [
            {"kod": "mlade", "nazev": "kolouch", "pohlavi": None},
            {"kod": "samec1", "nazev": "jelen I. tř. (1–4 roky)", "kratce": "jelen I.", "pohlavi": "samec"},
            {"kod": "samec2", "nazev": "jelen II. tř. (5–8 let)", "kratce": "jelen II.", "pohlavi": "samec"},
            {"kod": "samec3", "nazev": "jelen III. tř. (9+ let)", "kratce": "jelen III.", "pohlavi": "samec"},
            {"kod": "samice", "nazev": "laň", "pohlavi": "samice"},
        ],
    },
    {
        "kod": "danek", "nazev": "Daněk skvrnitý", "splkat": True,
        "kategorie": [
            {"kod": "mlade", "nazev": "danče", "pohlavi": None},
            {"kod": "samec1", "nazev": "daněk I. tř. (1–3 roky)", "kratce": "daněk I.", "pohlavi": "samec"},
            {"kod": "samec2", "nazev": "daněk II. tř. (4–6 let)", "kratce": "daněk II.", "pohlavi": "samec"},
            {"kod": "samec3", "nazev": "daněk III. tř. (7+ let)", "kratce": "daněk III.", "pohlavi": "samec"},
            {"kod": "samice", "nazev": "daněla", "pohlavi": "samice"},
        ],
    },
    {
        "kod": "muflon", "nazev": "Muflon", "splkat": True,
        "kategorie": [
            {"kod": "mlade", "nazev": "muflonče", "pohlavi": None},
            {"kod": "samec1", "nazev": "muflon I. tř. (1–3 roky)", "kratce": "muflon I.", "pohlavi": "samec"},
            {"kod": "samec2", "nazev": "muflon II. tř. (4–6 let)", "kratce": "muflon II.", "pohlavi": "samec"},
            {"kod": "samec3", "nazev": "muflon III. tř. (7+ let)", "kratce": "muflon III.", "pohlavi": "samec"},
            {"kod": "samice", "nazev": "muflonka", "pohlavi": "samice"},
        ],
    },
    {"kod": "liska", "nazev": "Liška obecná", "splkat": False, "kategorie": []},
    {"kod": "jezevec", "nazev": "Jezevec lesní", "splkat": False, "kategorie": []},
    {"kod": "kuna_skalni", "nazev": "Kuna skalní", "splkat": False, "kategorie": []},
    {"kod": "kuna_lesni", "nazev": "Kuna lesní", "splkat": False, "kategorie": []},
    {"kod": "psik", "nazev": "Psík mývalovitý", "splkat": False, "kategorie": []},
    {"kod": "ostatni", "nazev": "Ostatní", "splkat": False, "kategorie": [], "popis": True},
]

SPECIES_BY_KOD = {s["kod"]: s for s in SPECIES}
SPECIES_BY_NAZEV = {s["nazev"].lower(): s for s in SPECIES}

POHLAVI = [("samec", "samec"), ("samice", "samice"), ("neurceno", "neurčeno")]

DRUHY_LOVU = [
    ("individualni", "Individuální lov"),
    ("spolecny", "Společný lov"),
    ("uhyn", "Úhyn"),
    ("srazeno", "Sraženo dopravním prostředkem"),
    ("sanitarni", "Sanitární odlov"),
]

VYUZITI = [
    ("ponechani", "Ponechání lovci"),
    ("potreby_uzivatele", "Pro potřeby uživatele"),
    ("prodej", "Prodej"),
    ("likvidace", "Likvidace"),
]

VZOREK_STAVY = [
    ("ceka", "Čeká na odevzdání"),
    ("odevzdano", "Odevzdáno"),
    ("negativni", "Výsledek negativní"),
    ("pozitivni", "Výsledek pozitivní"),
    ("import", "Odevzdáno (import)"),
    ("neodevzdava", "Neodevzdává se"),
]


def meta():
    return {
        "druhy": SPECIES,
        "pohlavi": [{"kod": k, "nazev": n} for k, n in POHLAVI],
        "druhy_lovu": [{"kod": k, "nazev": n} for k, n in DRUHY_LOVU],
        "vyuziti": [{"kod": k, "nazev": n} for k, n in VYUZITI],
        "vzorek_stavy": [{"kod": k, "nazev": n} for k, n in VZOREK_STAVY],
    }
