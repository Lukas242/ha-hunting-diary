/* Lovecký deník – frontend (bez frameworku). Funguje pod HA Ingress díky relativním cestám. */
(() => {
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const view = $('#view');

const S = {meta: null, nast: null, ulovky: [], plomby: [], maps: [], f: null};
const COLORS = {prase:'#5b3a29', srnec:'#c27c2c', jelen:'#8a5a2b', danek:'#b8860b', muflon:'#6d5b8c',
  liska:'#e0641b', jezevec:'#555b52', kuna_skalni:'#7a6a58', kuna_lesni:'#4f6b3a', psik:'#5f7d99', ostatni:'#8d918a'};
const KAT_FILTR = [['mlade','mládě'],['samec1','samec I. tř.'],['samec2','samec II. tř.'],['samec3','samec III. tř.'],['samice_d','dospělá samice']];
const SAMICE_D = new Set(['samice','loncacka','bachyne']);

const ICON = {
  list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  map:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  chart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  cog:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  pin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  cam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
};
const NAV = [['ulovky','Úlovky','list'],['mapa','Mapa','map'],['plomby','Plomby','tag'],['prehledy','Přehledy','chart'],['nastaveni','Nastavení','cog']];

// ---------- pomocné ----------
async function api(path, opt = {}) {
  const o = {...opt};
  if (o.json !== undefined) { o.body = JSON.stringify(o.json); o.headers = {'Content-Type':'application/json'}; delete o.json; }
  const r = await fetch('api/' + path, o);
  if (!r.ok) {
    let msg = 'Chyba ' + r.status;
    try { const j = await r.json(); if (j.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail); } catch {}
    throw new Error(msg);
  }
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r;
}
function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, bad ? 5000 : 2500);
}
function dialog(html, buttons) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}<div class="row" style="justify-content:flex-end;margin-top:16px">${
      buttons.map((b, i) => `<button data-i="${i}" class="${b.cls || ''}">${esc(b.label)}</button>`).join('')}</div></div>`;
    m.hidden = false;
    const done = v => { m.hidden = true; m.innerHTML = ''; res(v); };
    $$('button[data-i]', m).forEach(b => b.onclick = () => done(buttons[+b.dataset.i].value));
    m.onclick = e => { if (e.target === m) done(null); };
    const inp = $('input,textarea', m); if (inp) inp.focus();
  });
}
const confirmDlg = (text, ok = 'Smazat', cls = 'danger') => dialog(`<p>${esc(text)}</p>`, [{label:'Zrušit', value:false}, {label:ok, value:true, cls}]);

const pad = n => String(n).padStart(2, '0');
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d}. ${+m}. ${y}`; };
const fmtPlomba = p => p ? `${p.slice(0, 4)} ${p.slice(4)}` : '';
const fmtKg = v => v == null ? '' : `${String(Math.round(v * 10) / 10).replace('.', ',')} kg`;
const myslRok = iso => { const [y, m] = iso.split('-').map(Number); return m >= 4 ? y : y - 1; };
const myslLabel = y => `${y}/${String(y + 1).slice(2)}`;
const sp = kod => S.meta.druhy.find(d => d.kod === kod) || {nazev: kod, kategorie: []};
const label = (list, kod) => (S.meta[list].find(x => x.kod === kod) || {}).nazev || '';
const druhNazev = u => u.druh === 'ostatni' && u.druh_popis ? u.druh_popis : sp(u.druh).nazev;
function katNazev(u, kratce) {
  const k = sp(u.druh).kategorie.find(k => k.kod === u.kategorie);
  return k ? (kratce && k.kratce || k.nazev) : '';
}
function popisKusu(u) {
  const kat = katNazev(u, true);
  const poh = u.pohlavi === 'neurceno' ? '' : u.pohlavi;
  if (u.kategorie === 'mlade') return [kat, poh].filter(Boolean).join(', ');
  return kat || poh || 'pohlaví neurčeno';
}
function vzorekBadge(u) {
  if (u.druh !== 'prase' || !u.vzorek_stav) return '';
  const cls = {ceka:'warn', odevzdano:'ok', negativni:'ok', pozitivni:'bad', import:'mute', neodevzdava:'mute'}[u.vzorek_stav] || 'mute';
  const t = {ceka:'Vzorek čeká', odevzdano:'Odevzdáno', negativni:'Negativní', pozitivni:'POZITIVNÍ', import:'Archiv', neodevzdava:'Bez vzorku'}[u.vzorek_stav];
  return `<span class="badge ${cls}">${t}</span>`;
}
const enabledDruhy = () => { const sel = S.nast.druhy; return S.meta.druhy.filter(d => !sel || !sel.length || sel.includes(d.kod)); };

function cleanupMaps() { S.maps.forEach(m => m.remove()); S.maps = []; }
function baseLayers() {
  const orto = L.tileLayer('https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}',
    {maxZoom: 20, maxNativeZoom: 19, attribution: 'Ortofoto © ČÚZK'});
  const ztm = L.tileLayer('https://ags.cuzk.gov.cz/arcgis1/rest/services/ZTM_WM/MapServer/tile/{z}/{y}/{x}',
    {maxZoom: 20, maxNativeZoom: 17, attribution: 'ZTM © ČÚZK'});
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap'});
  const hon = L.tileLayer.wms('https://geoportal.uhul.cz/wms_mysl/service.svc/get', {
    layers: 'Honitby_hranice,Honitby_nazev_1,Honitby_kod_1,Honitby_nazev_2,Honitby_kod_2,Honitby_nazev_3,Honitby_kod_3',
    format: 'image/png', transparent: true, version: '1.3.0', attribution: 'Honitby © ÚHÚL'});
  return {orto, ztm, osm, hon};
}
function makeMap(el, opts = {}) {
  const L_ = baseLayers();
  const map = L.map(el, {zoomControl: true, layers: [L_.orto, L_.hon], ...opts});
  L.control.layers({'Letecká': L_.orto, 'Topografická': L_.ztm, 'OpenStreetMap': L_.osm}, {'Hranice honiteb': L_.hon}).addTo(map);
  L.control.scale({imperial: false}).addTo(map);
  S.maps.push(map);
  return map;
}
function defaultCenter() {
  const n = S.nast;
  if (n.mapa_lat && n.mapa_lon) return [[+n.mapa_lat, +n.mapa_lon], 14];
  const pts = S.ulovky.filter(u => u.lat);
  if (pts.length) {
    const lat = pts.reduce((a, u) => a + u.lat, 0) / pts.length, lon = pts.reduce((a, u) => a + u.lon, 0) / pts.length;
    return [[lat, lon], 14];
  }
  return [[49.8, 15.5], 7];
}
const dotIcon = kod => L.divIcon({className: '', iconSize: [18, 18], iconAnchor: [9, 9],
  html: `<span style="display:block;width:18px;height:18px;border-radius:50%;background:${COLORS[kod] || '#888'};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.4)"></span>`});

// ---------- filtry ----------
const F_DEFAULT = {preset: 'mysl', od: '', do: '', q: '', druhy: [], pohlavi: [], kat: [], lov: [], vyuziti: [], vzorek: [], bezMista: false, bezFoto: false};
function loadF() { try { return {...F_DEFAULT, ...JSON.parse(localStorage.getItem('ld_filtr') || '{}')}; } catch { return {...F_DEFAULT}; } }
function saveF() { try { localStorage.setItem('ld_filtr', JSON.stringify(S.f)); } catch {} }
function presetRange(p) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1;
  const my = m >= 4 ? y : y - 1;
  const last = (yy, mm) => new Date(yy, mm, 0).getDate();
  switch (p) {
    case 'mysl': return [`${my}-04-01`, `${my + 1}-03-31`];
    case 'mysl_min': return [`${my - 1}-04-01`, `${my}-03-31`];
    case 'mesic': return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${last(y, m)}`];
    case 'mesic_min': { const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return [`${yy}-${pad(mm)}-01`, `${yy}-${pad(mm)}-${last(yy, mm)}`]; }
    case 'rok': return [`${y}-01-01`, `${y}-12-31`];
    case 'vse': return ['', ''];
    default: return [S.f.od, S.f.do];
  }
}
const PRESETS = [['mysl','Aktuální mysl. rok'],['mysl_min','Minulý mysl. rok'],['mesic','Tento měsíc'],['mesic_min','Minulý měsíc'],['rok','Letošní rok'],['vse','Vše'],['vlastni','Vlastní období']];
function filtered() {
  const f = S.f, [od, doo] = presetRange(f.preset), q = f.q.trim().toLowerCase().replace(/\s+/g, '');
  return S.ulovky.filter(u => {
    if (od && u.datum < od) return false;
    if (doo && u.datum > doo) return false;
    if (f.druhy.length && !f.druhy.includes(u.druh)) return false;
    if (f.pohlavi.length && !f.pohlavi.includes(u.pohlavi)) return false;
    if (f.kat.length && !f.kat.includes(SAMICE_D.has(u.kategorie) ? 'samice_d' : u.kategorie)) return false;
    if (f.lov.length && !f.lov.includes(u.druh_lovu)) return false;
    if (f.vyuziti.length && !f.vyuziti.includes(u.vyuziti)) return false;
    if (f.vzorek.length && !f.vzorek.includes(u.vzorek_stav)) return false;
    if (f.bezMista && u.lat) return false;
    if (f.bezFoto && u.foto) return false;
    if (q) {
      const hay = [u.plomba, druhNazev(u), u.poznamka, katNazev(u), u.druh_popis, fmtDate(u.datum)].join(' ').toLowerCase().replace(/\s+/g, '');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function activeFilterCount() {
  const f = S.f; return ['druhy','pohlavi','kat','lov','vyuziti','vzorek'].reduce((a, k) => a + (f[k].length ? 1 : 0), 0) + (f.bezMista ? 1 : 0) + (f.bezFoto ? 1 : 0);
}
function filterBar(onChange) {
  const f = S.f, n = activeFilterCount();
  const chipGroup = (key, items) => `<div class="chips">${items.map(([k, t]) =>
    `<button class="chip ${f[key].includes(k) ? 'on' : ''}" data-fk="${key}" data-fv="${esc(k)}">${esc(t)}</button>`).join('')}</div>`;
  const html = `
    <div class="chips" id="presets">${PRESETS.map(([k, t]) => `<button class="chip ${f.preset === k ? 'on' : ''}" data-p="${k}">${t}</button>`).join('')}</div>
    <div class="row" id="vlastni" style="margin-top:8px" ${f.preset === 'vlastni' ? '' : 'hidden'}>
      <input type="date" id="f-od" value="${esc(f.od)}" style="width:auto"> – <input type="date" id="f-do" value="${esc(f.do)}" style="width:auto">
    </div>
    <div class="searchbar">
      <input type="search" id="f-q" placeholder="Hledat plombu, druh, poznámku" value="${esc(f.q)}">
      <button id="f-toggle">Filtry${n ? ` (${n})` : ''}</button>
    </div>
    <div class="panel" id="f-panel" hidden>
      <h3>Druh</h3>${chipGroup('druhy', S.meta.druhy.filter(d => S.ulovky.some(u => u.druh === d.kod) || enabledDruhy().includes(d)).map(d => [d.kod, d.nazev]))}
      <h3>Pohlaví</h3>${chipGroup('pohlavi', S.meta.pohlavi.map(p => [p.kod, p.nazev]))}
      <h3>Věková kategorie</h3>${chipGroup('kat', KAT_FILTR)}
      <h3>Druh lovu</h3>${chipGroup('lov', S.meta.druhy_lovu.map(p => [p.kod, p.nazev]))}
      <h3>Využití</h3>${chipGroup('vyuziti', S.meta.vyuziti.map(p => [p.kod, p.nazev]))}
      <h3>Vzorek SVS</h3>${chipGroup('vzorek', S.meta.vzorek_stavy.map(p => [p.kod, p.nazev]))}
      <h3>Ostatní</h3><div class="chips">
        <button class="chip ${f.bezMista ? 'on' : ''}" data-fb="bezMista">Bez místa</button>
        <button class="chip ${f.bezFoto ? 'on' : ''}" data-fb="bezFoto">Bez fotky</button></div>
      <div class="row" style="margin-top:12px"><button id="f-reset">Zrušit filtry</button></div>
    </div>`;
  const bind = root => {
    const rerender = () => { saveF(); onChange(); };
    $$('[data-p]', root).forEach(b => b.onclick = () => {
      S.f.preset = b.dataset.p;
      if (S.f.preset === 'vlastni' && !S.f.od) [S.f.od, S.f.do] = presetRange('mysl');
      rerender();
    });
    const od = $('#f-od', root), doo = $('#f-do', root);
    if (od) od.onchange = () => { S.f.od = od.value; rerender(); };
    if (doo) doo.onchange = () => { S.f.do = doo.value; rerender(); };
    const q = $('#f-q', root); let t;
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.f.q = q.value; saveF(); onChange(true); }, 200); };
    $('#f-toggle', root).onclick = () => { const p = $('#f-panel', root); p.hidden = !p.hidden; S.panelOpen = !p.hidden; };
    if (S.panelOpen) $('#f-panel', root).hidden = false;
    $$('[data-fk]', root).forEach(b => b.onclick = () => {
      const arr = S.f[b.dataset.fk], v = b.dataset.fv, i = arr.indexOf(v);
      i >= 0 ? arr.splice(i, 1) : arr.push(v); rerender();
    });
    $$('[data-fb]', root).forEach(b => b.onclick = () => { S.f[b.dataset.fb] = !S.f[b.dataset.fb]; rerender(); });
    $('#f-reset', root).onclick = () => { Object.assign(S.f, {druhy: [], pohlavi: [], kat: [], lov: [], vyuziti: [], vzorek: [], bezMista: false, bezFoto: false, q: ''}); rerender(); };
  };
  return {html, bind};
}
function summary(list) {
  const by = {};
  list.forEach(u => { const k = sp(u.druh).nazev; by[k] = (by[k] || 0) + 1; });
  const parts = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} <b>${v}</b>`);
  return `<div class="summary"><span>Nalezeno <b>${list.length}</b></span>${parts.map(p => `<span>${p}</span>`).join('')}</div>`;
}

// ---------- obrazovky ----------
function itemHtml(u) {
  const th = u.foto ? `<img class="thumb" src="api/foto/${u.foto}?nahled=1" alt="" loading="lazy">`
    : `<span class="thumb" style="background:${COLORS[u.druh] || '#888'}">${esc(sp(u.druh).nazev[0])}</span>`;
  const t2 = [fmtDate(u.datum) + (u.cas ? ' ' + u.cas : ''), u.plomba && fmtPlomba(u.plomba), u.hmotnost != null && fmtKg(u.hmotnost)].filter(Boolean).join(' · ');
  return `<a class="item" href="#/ulovek/${u.id}">${th}<div><div class="t1">${esc(druhNazev(u))} · ${esc(popisKusu(u))}</div>
    <div class="t2">${esc(t2)}</div></div><div class="icons">${vzorekBadge(u)}<span class="ic">${u.lat ? ICON.pin : ''}${u.foto ? ICON.cam : ''}</span></div></a>`;
}
function exportHref(list) { return 'api/export.xlsx?ids=' + list.map(u => u.id).join(','); }

function viewUlovky() {
  const fb = filterBar(() => viewUlovky());
  const list = filtered();
  view.innerHTML = `
    <div class="head"><h1>Úlovky</h1>
      <a class="btn desk" href="#/mapa">Na mapě</a>
      <a class="btn" href="${exportHref(list)}" target="_blank" rel="noopener">Export do Excelu</a>
      <a class="btn primary desk" href="#/novy">+ Nový úlovek</a></div>
    ${fb.html}
    <div id="results">${summary(list)}<div class="list">${list.map(itemHtml).join('') || '<p class="muted">Žádné úlovky pro zvolený filtr.</p>'}</div></div>
    <a class="fab" href="#/novy" aria-label="Nový úlovek">+</a>`;
  fb.bind(view);
  // vyhledávání mění jen výsledky, aby se neztratil fokus z pole
  const q = $('#f-q');
  q.oninput = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => {
    S.f.q = q.value; saveF(); const l = filtered();
    $('#results').innerHTML = `${summary(l)}<div class="list">${l.map(itemHtml).join('') || '<p class="muted">Žádné úlovky pro zvolený filtr.</p>'}</div>`;
  }, 200); }; })();
}

function viewDetail(id) {
  const u = S.ulovky.find(x => x.id === +id);
  if (!u) { view.innerHTML = '<p class="pad">Úlovek nenalezen. <a href="#/ulovky">Zpět</a></p>'; return; }
  const spc = sp(u.druh);
  const rows = [
    ['Datum', fmtDate(u.datum) + (u.cas ? ', ' + u.cas : '')],
    ['Druh', druhNazev(u)],
    ['Pohlaví', label('pohlavi', u.pohlavi)],
    spc.kategorie.length && ['Věková kategorie', katNazev(u) || '—'],
    u.vek != null && ['Věk', `${u.vek} ${u.vek === 1 ? 'rok' : u.vek < 5 ? 'roky' : 'let'}`],
    ['Hmotnost vyvrženého kusu', fmtKg(u.hmotnost) || '—'],
    ['Plomba', fmtPlomba(u.plomba) || '—'],
    ['Druh lovu', label('druhy_lovu', u.druh_lovu)],
    ['Využití', label('vyuziti', u.vyuziti) || '—'],
    u.lat && ['Souřadnice', `${u.lat.toFixed(6)}, ${u.lon.toFixed(6)}`],
    u.poznamka && ['Poznámka', u.poznamka],
  ].filter(Boolean);
  const svs = u.druh === 'prase' ? `
    <div class="card stack"><h2>Vzorek pro SVS</h2>
      <div class="row">${vzorekBadge(u)} ${u.vzorek_datum ? `<span class="muted small">odevzdáno ${fmtDate(u.vzorek_datum)}</span>` : ''}</div>
      <div id="svs-warn"></div>
      <div class="row">
        <a class="btn primary" id="svs-pdf" href="api/ulovky/${u.id}/svs.pdf" target="_blank" rel="noopener">Objednávka SVS (PDF)</a>
        ${u.vzorek_stav === 'ceka' ? '<button id="svs-odevzdano">Označit jako odevzdané</button>' : ''}
      </div>
      <div class="field" style="margin:0"><label for="svs-stav">Stav vzorku</label>
        <select id="svs-stav">${S.meta.vzorek_stavy.map(s => `<option value="${s.kod}" ${s.kod === u.vzorek_stav ? 'selected' : ''}>${s.nazev}</option>`).join('')}</select></div>
    </div>` : '';
  view.innerHTML = `
    <div class="head"><a class="btn ghost" href="#/ulovky" aria-label="Zpět">←</a><h1>${esc(druhNazev(u))}</h1>
      <a class="btn" href="#/upravit/${u.id}">Upravit</a></div>
    <div class="grid2">
      <div class="stack">
        <div class="card"><dl class="dl">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
        ${svs}
        <button class="danger" id="del">Smazat úlovek</button>
      </div>
      <div class="stack">
        ${u.lat ? '<div id="dmap" class="map"></div>' : '<div class="card muted">Místo úlovku není zadané.</div>'}
        ${u.foto ? `<a href="api/foto/${u.foto}" target="_blank" rel="noopener"><img class="photo" src="api/foto/${u.foto}" alt="Fotka úlovku"></a>` : ''}
      </div>
    </div>`;
  if (u.lat) {
    const m = makeMap($('#dmap')); m.setView([u.lat, u.lon], 16);
    L.marker([u.lat, u.lon], {icon: dotIcon(u.druh)}).addTo(m);
  }
  if (u.druh === 'prase') {
    const miss = [];
    if (!S.nast.ma_sablonu) miss.push('prázdný formulář SVS');
    if (!S.nast.honitba_kod) miss.push('číslo honitby');
    if (!S.nast.nazev) miss.push('údaje uživatele honitby');
    if (!S.nast.ma_podpis) miss.push('podpis (nepovinné)');
    if (miss.length) $('#svs-warn').innerHTML = `<div class="note warn">V <a href="#/nastaveni">Nastavení</a> doplňte: ${esc(miss.join(', '))}.</div>`;
    const setStav = async (stav, datum) => {
      try {
        const nu = await api('ulovky/' + u.id, {method: 'PUT', json: {...u, vzorek_stav: stav, vzorek_datum: datum !== undefined ? datum : u.vzorek_datum}});
        Object.assign(u, nu); toast('Uloženo'); viewDetail(u.id);
      } catch (e) { toast(e.message, true); }
    };
    const od = $('#svs-odevzdano'); if (od) od.onclick = () => setStav('odevzdano', isoToday());
    $('#svs-stav').onchange = e => setStav(e.target.value, e.target.value === 'odevzdano' && !u.vzorek_datum ? isoToday() : undefined);
  }
  $('#del').onclick = async () => {
    if (!await confirmDlg('Opravdu smazat tento úlovek? Plomba se vrátí mezi volné.')) return;
    try { await api('ulovky/' + u.id, {method: 'DELETE'}); await reload(); location.hash = '#/ulovky'; toast('Smazáno'); }
    catch (e) { toast(e.message, true); }
  };
}

function viewForm(id) {
  const edit = id ? S.ulovky.find(x => x.id === +id) : null;
  if (id && !edit) { view.innerHTML = '<p class="pad">Úlovek nenalezen.</p>'; return; }
  const u = edit ? {...edit} : {datum: isoToday(), cas: '', druh: enabledDruhy()[0]?.kod || 'prase', pohlavi: '', kategorie: null,
    druh_lovu: 'individualni', vyuziti: null, plomba: null, lat: null, lon: null, foto: null, vzorek_stav: null};
  let dateTouched = !!edit;
  const volne = S.plomby.filter(p => p.stav === 'volna').map(p => p.cislo);
  if (u.plomba && !volne.includes(u.plomba)) volne.unshift(u.plomba);

  view.innerHTML = `
    <div class="head"><a class="btn ghost" href="${edit ? '#/ulovek/' + edit.id : '#/ulovky'}" aria-label="Zpět">←</a>
      <h1>${edit ? 'Upravit úlovek' : 'Nový úlovek'}</h1></div>
    <div class="grid2">
      <div class="card">
        <div class="field"><label>Druh zvěře</label><div class="chips" id="druhy">${enabledDruhy().map(d =>
          `<button class="chip" data-druh="${d.kod}">${esc(d.nazev)}</button>`).join('')}</div></div>
        <div class="field" id="w-popis"><label for="popis">Popis (např. toulavá kočka)</label><input id="popis" value="${esc(u.druh_popis || '')}"></div>
        <div class="field"><label>Pohlaví</label><div class="seg" id="pohlavi">${S.meta.pohlavi.map(p =>
          `<button data-p="${p.kod}">${p.nazev}</button>`).join('')}</div></div>
        <div class="field" id="w-kat"><label>Věková kategorie</label><div class="chips" id="kat"></div></div>
        <div class="fields">
          <div class="field"><label for="datum">Datum</label><input type="date" id="datum" value="${esc(u.datum)}"></div>
          <div class="field"><label for="cas">Čas</label><input type="time" id="cas" value="${esc(u.cas || '')}"></div>
          <div class="field"><label for="hmotnost">Hmotnost vyvrženého kusu (kg)</label><input id="hmotnost" inputmode="decimal" value="${u.hmotnost != null ? String(u.hmotnost).replace('.', ',') : ''}"></div>
          <div class="field" id="w-vek"><label for="vek">Věk v letech (nepovinné)</label><input id="vek" inputmode="numeric" value="${u.vek ?? ''}"></div>
        </div>
        <div class="field"><label for="plomba">Plomba</label>
          <select id="plomba"><option value="">— bez plomby —</option>${volne.map(c => `<option value="${c}" ${c === u.plomba ? 'selected' : ''}>${fmtPlomba(c)}</option>`).join('')}
          <option value="__jina">Jiné číslo…</option></select>
          <input id="plomba-jina" placeholder="CZ11163250" style="margin-top:6px" hidden>
          <div class="muted small" id="plomba-info">${volne.length ? '' : 'Ve skladu nejsou volné plomby. Přijměte je v sekci Plomby, nebo zadejte jiné číslo.'}</div></div>
        <div class="fields">
          <div class="field"><label for="lov">Druh lovu</label><select id="lov">${S.meta.druhy_lovu.map(x => `<option value="${x.kod}" ${x.kod === u.druh_lovu ? 'selected' : ''}>${x.nazev}</option>`).join('')}</select></div>
          <div class="field"><label for="vyuziti">Využití kusu</label><select id="vyuziti"><option value="">—</option>${S.meta.vyuziti.map(x => `<option value="${x.kod}" ${x.kod === u.vyuziti ? 'selected' : ''}>${x.nazev}</option>`).join('')}</select></div>
        </div>
        <div id="w-svs" class="panel">
          <h3>Vzorek pro SVS (bránice a pírko)</h3>
          <div class="field"><select id="vzorek">${S.meta.vzorek_stavy.map(s => `<option value="${s.kod}" ${s.kod === (u.vzorek_stav || 'ceka') ? 'selected' : ''}>${s.nazev}</option>`).join('')}</select></div>
          <div class="field" style="margin:0"><label for="svs-pozn">Doplnit do objednávky (např. ACH)</label><input id="svs-pozn" maxlength="14" value="${esc(u.svs_poznamka || '')}"></div>
          <div id="prodej-note"></div>
        </div>
        <div class="field"><label for="poznamka">Poznámka</label><textarea id="poznamka">${esc(u.poznamka || '')}</textarea></div>
      </div>
      <div class="stack">
        <div class="card">
          <label>Fotka</label>
          <div id="foto-box">${u.foto ? `<img class="photo" src="api/foto/${u.foto}" alt="">` : ''}</div>
          <div class="row" style="margin-top:8px">
            <label class="btn" style="margin:0;color:var(--ink)">${u.foto ? 'Vyměnit fotku' : 'Vybrat fotku'}<input type="file" id="foto" accept="image/*" hidden></label>
            <button id="foto-del" ${u.foto ? '' : 'hidden'}>Odebrat fotku</button></div>
          <div id="foto-note" style="margin-top:8px"></div>
        </div>
        <div class="card">
          <label>Místo úlovku – klepněte do mapy, bod jde přetáhnout</label>
          <div id="fmap" class="map"></div>
          <div class="row" style="margin-top:8px"><span class="muted small" id="coords"></span><button id="pos-del" class="ghost">Odebrat místo</button></div>
        </div>
        <button class="primary" id="save" style="width:100%">Uložit úlovek</button>
      </div>
    </div>`;

  // --- druh / pohlaví / kategorie
  const render = () => {
    const d = sp(u.druh);
    $$('#druhy [data-druh]').forEach(b => b.classList.toggle('on', b.dataset.druh === u.druh));
    $$('#pohlavi [data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === u.pohlavi));
    $('#w-popis').hidden = !d.popis;
    $('#w-kat').hidden = !d.kategorie.length;
    $('#w-vek').hidden = !d.kategorie.length;
    $('#w-svs').hidden = !d.svs;
    // bez zvoleného pohlaví vše; „neurčeno“ jen mládě; jinak mládě + kategorie daného pohlaví
    const kats = d.kategorie.filter(k => !u.pohlavi || !k.pohlavi || k.pohlavi === u.pohlavi);
    if (u.kategorie && !kats.some(k => k.kod === u.kategorie)) u.kategorie = null;
    $('#kat').innerHTML = kats.map(k => `<button class="chip ${k.kod === u.kategorie ? 'on' : ''}" data-k="${k.kod}">${esc(k.nazev)}</button>`).join('');
    $$('#kat [data-k]').forEach(b => b.onclick = () => { u.kategorie = u.kategorie === b.dataset.k ? null : b.dataset.k; render(); });
    $('#prodej-note').innerHTML = $('#vyuziti').value === 'prodej' ? '<div class="note warn" style="margin-top:8px">Prodává-li se kus do zvěřinového závodu, vzorek odebírá závod – lovec ho neodevzdává.</div>' : '';
  };
  $$('#druhy [data-druh]').forEach(b => b.onclick = () => { u.druh = b.dataset.druh; render(); });
  $$('#pohlavi [data-p]').forEach(b => b.onclick = () => { u.pohlavi = b.dataset.p; render(); });
  $('#vyuziti').onchange = render;
  $('#datum').oninput = $('#cas').oninput = () => dateTouched = true;
  $('#plomba').onchange = e => { $('#plomba-jina').hidden = e.target.value !== '__jina'; };
  render();

  // --- mapa
  const map = makeMap($('#fmap'));
  let marker = null;
  const setPos = (lat, lon, pan) => {
    u.lat = lat; u.lon = lon;
    if (lat == null) { if (marker) { map.removeLayer(marker); marker = null; } $('#coords').textContent = 'Místo nezadáno'; return; }
    if (!marker) {
      marker = L.marker([lat, lon], {draggable: true}).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); setPos(+p.lat.toFixed(7), +p.lng.toFixed(7)); });
    } else marker.setLatLng([lat, lon]);
    $('#coords').textContent = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    if (pan) map.setView([lat, lon], Math.max(map.getZoom(), 16));
  };
  if (u.lat) { map.setView([u.lat, u.lon], 16); setPos(u.lat, u.lon); }
  else { const [c, z] = defaultCenter(); map.setView(c, z); setPos(null); }
  map.on('click', e => setPos(+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)));
  $('#pos-del').onclick = () => setPos(null);

  // --- fotka
  $('#foto').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    $('#foto-note').innerHTML = '<div class="note">Nahrávám fotku…</div>';
    const fd = new FormData(); fd.append('soubor', file);
    try {
      const r = await api('foto', {method: 'POST', body: fd});
      u.foto = r.foto;
      $('#foto-box').innerHTML = `<img class="photo" src="api/foto/${r.foto}" alt="">`;
      $('#foto-del').hidden = false;
      const notes = [];
      if (r.lat) { setPos(r.lat, r.lon, true); notes.push('Místo převzato z fotky – zkontrolujte ho v mapě.'); }
      else notes.push('Fotka neobsahuje polohu, místo zadejte v mapě.');
      if (r.datum && !dateTouched) { $('#datum').value = r.datum; $('#cas').value = r.cas || ''; notes.push(`Datum a čas převzaty z fotky (${fmtDate(r.datum)} ${r.cas || ''}).`); }
      $('#foto-note').innerHTML = `<div class="note ${r.lat ? '' : 'warn'}">${esc(notes.join(' '))}</div>`;
    } catch (err) { $('#foto-note').innerHTML = `<div class="note bad">${esc(err.message)}</div>`; }
  };
  $('#foto-del').onclick = () => { u.foto = null; $('#foto-box').innerHTML = ''; $('#foto-del').hidden = true; $('#foto-note').innerHTML = ''; };

  // --- uložení
  $('#save').onclick = async () => {
    if (!u.pohlavi) { toast('Vyberte pohlaví.', true); return; }
    let plomba = $('#plomba').value;
    if (plomba === '__jina') plomba = $('#plomba-jina').value;
    const body = {...u, druh_popis: $('#popis').value, datum: $('#datum').value, cas: $('#cas').value || null,
      hmotnost: $('#hmotnost').value || null, vek: $('#vek').value || null, plomba: plomba || null,
      druh_lovu: $('#lov').value, vyuziti: $('#vyuziti').value || null, poznamka: $('#poznamka').value,
      vzorek_stav: $('#vzorek').value, svs_poznamka: $('#svs-pozn').value};
    if (body.vzorek_stav === 'odevzdano' && !body.vzorek_datum) body.vzorek_datum = isoToday();
    $('#save').disabled = true;
    try {
      const r = edit ? await api('ulovky/' + edit.id, {method: 'PUT', json: body}) : await api('ulovky', {method: 'POST', json: body});
      await reload(); toast('Úlovek uložen'); location.hash = '#/ulovek/' + r.id;
    } catch (e) { toast(e.message, true); $('#save').disabled = false; }
  };
}

function viewMapa() {
  const fb = filterBar(() => viewMapa());
  const list = filtered();
  const druhy = [...new Set(list.map(u => u.druh))];
  view.innerHTML = `<div class="head"><h1>Mapa úlovků</h1></div>${fb.html}${summary(list)}
    <div id="bigmap" class="map big"></div>
    <div class="legend">${druhy.map(k => `<span><span class="sp-dot" style="background:${COLORS[k]}"></span>${esc(sp(k).nazev)}</span>`).join('')}
    ${list.some(u => !u.lat) ? `<span>${list.filter(u => !u.lat).length} úlovků bez místa</span>` : ''}</div>`;
  fb.bind(view);
  $('#f-q').oninput = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { S.f.q = $('#f-q').value; saveF(); viewMapa(); $('#f-q').focus(); }, 400); }; })();
  const map = makeMap($('#bigmap'));
  const cl = L.markerClusterGroup({maxClusterRadius: 40});
  list.filter(u => u.lat).forEach(u => {
    const m = L.marker([u.lat, u.lon], {icon: dotIcon(u.druh)});
    m.bindPopup(`<b>${esc(druhNazev(u))}</b> · ${esc(popisKusu(u))}<br>${fmtDate(u.datum)} ${esc(u.cas || '')}${u.plomba ? '<br>' + fmtPlomba(u.plomba) : ''}<br><a href="#/ulovek/${u.id}">Detail úlovku</a>`);
    cl.addLayer(m);
  });
  map.addLayer(cl);
  const b = cl.getBounds();
  if (b.isValid()) map.fitBounds(b.pad(0.15), {maxZoom: 16}); else { const [c, z] = defaultCenter(); map.setView(c, z); }
}

function viewPlomby() {
  const st = S.plombyFiltr || 'volna', q = (S.plombyQ || '').replace(/\s/g, '').toUpperCase();
  const cnt = k => S.plomby.filter(p => p.stav === k).length;
  const list = S.plomby.filter(p => (st === 'vse' || p.stav === st) && (!q || p.cislo.includes(q)))
    .sort((a, b) => st === 'pouzita' ? (b.ulovek_datum || '').localeCompare(a.ulovek_datum || '') : a.cislo.localeCompare(b.cislo));
  view.innerHTML = `
    <div class="head"><h1>Plomby</h1><span class="badge ok" style="font-size:14px">${cnt('volna')} volných</span></div>
    <div class="grid2">
      <div class="card stack"><h2>Přijmout plomby</h2>
        <div class="field" style="margin:0"><label for="p-datum">Datum naskladnění</label><input type="date" id="p-datum" value="${isoToday()}"></div>
        <div class="field" style="margin:0"><label for="p-text">Čísla plomb – jedno nebo více, i rozsah</label>
          <textarea id="p-text" placeholder="CZ11163250&#10;CZ11163252-CZ11163254"></textarea>
          <div class="muted small">Oddělte mezerou, čárkou nebo novým řádkem. Rozsah: CZ11163252-CZ11163254 nebo CZ11163252-54.</div></div>
        <div id="p-prev"></div>
        <button class="primary" id="p-ok" disabled>Naskladnit</button>
      </div>
      <div>
        <div class="chips">${[['volna','Volné'],['pouzita','Použité'],['zrusena','Zrušené'],['vse','Vše']].map(([k, t]) =>
          `<button class="chip ${st === k ? 'on' : ''}" data-st="${k}">${t} (${k === 'vse' ? S.plomby.length : cnt(k)})</button>`).join('')}</div>
        <div class="searchbar"><input type="search" id="p-q" placeholder="Hledat číslo plomby" value="${esc(S.plombyQ || '')}"></div>
        <div class="card" style="padding:4px 12px" id="p-list"></div>
      </div>
    </div>`;
  const renderList = l => $('#p-list').innerHTML = l.map(p => {
    const meta = p.stav === 'pouzita'
      ? `<a href="#/ulovek/${p.ulovek_id}">${esc(sp(p.ulovek_druh).nazev)}, ${fmtDate(p.ulovek_datum)}</a>`
      : p.stav === 'zrusena' ? `zrušena${p.duvod ? ': ' + esc(p.duvod) : ''}` : `naskladněna ${fmtDate(p.datum_prijmu)}`;
    const act = p.stav === 'volna' ? `<button data-zrus="${p.id}">Zrušit</button>`
      : p.stav === 'zrusena' ? `<button data-obnov="${p.id}">Obnovit</button><button class="ghost" data-smaz="${p.id}" aria-label="Smazat">✕</button>` : '';
    return `<div class="plomba-row"><span class="num">${fmtPlomba(p.cislo)}</span><span class="meta">${meta}</span>${act}</div>`;
  }).join('') || '<p class="muted">Žádné plomby.</p>';
  renderList(list);
  $$('[data-st]').forEach(b => b.onclick = () => { S.plombyFiltr = b.dataset.st; viewPlomby(); });
  const pq = $('#p-q'); pq.oninput = () => { S.plombyQ = pq.value; const qq = pq.value.replace(/\s/g, '').toUpperCase();
    renderList(S.plomby.filter(p => (st === 'vse' || p.stav === st) && (!qq || p.cislo.includes(qq)))); };
  $('#p-list').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.zrus) {
        S.lastDuvod = '';
        const d = await dialog('<h2>Zrušit plombu</h2><label for="duvod">Důvod</label><input id="duvod" placeholder="např. předáno jinému lovci, ztracena">',
          [{label: 'Zpět', value: null}, {label: 'Zrušit plombu', value: 'ok', cls: 'danger'}]);
        if (d !== 'ok') return;
        await api('plomby/' + b.dataset.zrus, {method: 'PATCH', json: {stav: 'zrusena', duvod: S.lastDuvod}});
      } else if (b.dataset.obnov) await api('plomby/' + b.dataset.obnov, {method: 'PATCH', json: {stav: 'volna'}});
      else if (b.dataset.smaz) { if (!await confirmDlg('Smazat plombu z evidence?')) return; await api('plomby/' + b.dataset.smaz, {method: 'DELETE'}); }
      await reload(); viewPlomby();
    } catch (err) { toast(err.message, true); }
  };
  let t;
  $('#p-text').oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const text = $('#p-text').value; if (!text.trim()) { $('#p-prev').innerHTML = ''; $('#p-ok').disabled = true; return; }
    const r = await api('plomby/nahled', {method: 'POST', json: {text}});
    $('#p-prev').innerHTML = [
      r.nove.length && `<div class="note">Nové (${r.nove.length}): ${r.nove.map(fmtPlomba).join(', ')}</div>`,
      r.existujici.length && `<div class="note warn" style="margin-top:6px">Už v evidenci: ${r.existujici.map(fmtPlomba).join(', ')}</div>`,
      r.chyby.length && `<div class="note bad" style="margin-top:6px">Nečitelné: ${esc(r.chyby.join(', '))}</div>`].filter(Boolean).join('');
    $('#p-ok').disabled = !r.nove.length || r.chyby.length > 0;
    $('#p-ok').textContent = r.nove.length ? `Naskladnit ${r.nove.length} ${r.nove.length === 1 ? 'plombu' : r.nove.length < 5 ? 'plomby' : 'plomb'}` : 'Naskladnit';
  }, 300); };
  $('#p-ok').onclick = async () => {
    try {
      const r = await api('plomby', {method: 'POST', json: {text: $('#p-text').value, datum: $('#p-datum').value}});
      toast(`Naskladněno ${r.pridano.length}`); await reload(); S.plombyFiltr = 'volna'; viewPlomby();
    } catch (e) { toast(e.message, true); }
  };
}
document.addEventListener('input', e => { if (e.target.id === 'duvod') S.lastDuvod = e.target.value; });

function viewPrehledy() {
  const roky = [...new Set(S.ulovky.map(u => myslRok(u.datum)))].sort((a, b) => b - a);
  const druhy = S.meta.druhy.filter(d => S.ulovky.some(u => u.druh === d.kod));
  const cnt = (r, d) => S.ulovky.filter(u => myslRok(u.datum) === r && u.druh === d).length;
  const fb = filterBar(() => viewPrehledy());
  const list = filtered();
  const det = S.meta.druhy.filter(d => list.some(u => u.druh === d.kod)).map(d => {
    const l = list.filter(u => u.druh === d.kod);
    const kg = l.reduce((a, u) => a + (u.hmotnost || 0), 0);
    return `<tr><td><span class="sp-dot" style="background:${COLORS[d.kod]}"></span>${esc(d.nazev)}</td><td class="n">${l.length}</td>
      <td class="n">${l.filter(u => u.pohlavi === 'samec' && u.kategorie !== 'mlade').length}</td>
      <td class="n">${l.filter(u => u.pohlavi === 'samice' && u.kategorie !== 'mlade').length}</td>
      <td class="n">${l.filter(u => u.kategorie === 'mlade').length}</td>
      <td class="n">${kg ? Math.round(kg) + ' kg' : ''}</td></tr>`;
  }).join('');
  view.innerHTML = `
    <div class="head"><h1>Přehledy</h1></div>
    <div class="card" style="margin-bottom:14px"><h2>Úlovky podle mysliveckých let</h2><div class="scroll"><table>
      <thead><tr><th>Mysl. rok</th>${druhy.map(d => `<th class="n">${esc(d.nazev)}</th>`).join('')}<th class="n">Celkem</th></tr></thead>
      <tbody>${roky.map(r => `<tr><td>${myslLabel(r)}</td>${druhy.map(d => `<td class="n">${cnt(r, d.kod) || ''}</td>`).join('')}
        <td class="n"><b>${S.ulovky.filter(u => myslRok(u.datum) === r).length}</b></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>Rozpad za zvolené období</h2>${fb.html}${summary(list)}
      <div class="scroll"><table><thead><tr><th>Druh</th><th class="n">Celkem</th><th class="n">Samci</th><th class="n">Samice</th><th class="n">Mláďata</th><th class="n">Hmotnost</th></tr></thead>
      <tbody>${det || '<tr><td colspan="6" class="muted">Žádné úlovky.</td></tr>'}</tbody></table></div></div>`;
  fb.bind(view);
}

function viewNastaveni() {
  const n = S.nast;
  const f = (k, l, ph = '', extra = '') => `<div class="field"><label for="n-${k}">${l}</label><input id="n-${k}" value="${esc(n[k] || '')}" placeholder="${esc(ph)}" ${extra}></div>`;
  view.innerHTML = `
    <div class="head"><h1>Nastavení</h1></div>
    <div class="grid2">
      <div class="card"><h2>Údaje pro objednávku SVS</h2>
        <p class="muted small">Objednavatel je uživatel honitby (spolek). Povinné pro proplacení příspěvku: číslo honitby a plomby.</p>
        ${f('nazev', 'Jméno / název uživatele honitby', 'Myslivecký spolek … z.s.')}
        <div class="fields">${f('adresa', 'Adresa')}${f('psc', 'PSČ')}${f('ic', 'IČ')}${f('dic', 'DIČ')}${f('telefon', 'Telefon')}${f('fax', 'Fax')}</div>
        ${f('email', 'E-mail')}
        <div class="fields">${f('honitba_kod', 'Číslo honitby (za CZ, 10 číslic)', '5302110065', 'inputmode="numeric"')}${f('ku', 'KÚ (6 číslic)', '641138', 'inputmode="numeric"')}</div>
        <div class="fields">${f('honitba_adresa', 'Adresa / identifikace honitby')}${f('okres', 'Okres')}</div>
        ${f('jmeno', 'Jméno a příjmení předávajícího (lovce)')}
        <button class="primary" id="n-save">Uložit údaje</button>
      </div>
      <div class="stack">
        <div class="card stack"><h2>Formulář SVS a podpis</h2>
          <div>${n.ma_sablonu ? '<div class="note">Prázdný formulář vzor č. 7 je nahraný.</div>' : '<div class="note warn">Nahrajte prázdný formulář SVS (vzor č. 7) uložený z Wordu jako PDF.</div>'}
            <label class="btn" style="margin-top:8px;color:var(--ink)">${n.ma_sablonu ? 'Nahrát nový formulář' : 'Nahrát formulář (PDF)'}<input type="file" id="n-sablona" accept="application/pdf" hidden></label></div>
          <div>${n.ma_podpis ? `<img class="sig" src="api/nastaveni/podpis.png?t=${Date.now()}" alt="Podpis">` : '<div class="note warn">Podpis není nahraný – objednávku pak podepíšete ručně.</div>'}
            <div class="row" style="margin-top:8px"><label class="btn" style="margin:0;color:var(--ink)">${n.ma_podpis ? 'Vyměnit podpis' : 'Nahrát podpis (obrázek)'}<input type="file" id="n-podpis" accept="image/*" hidden></label>
            ${n.ma_podpis ? '<button id="n-podpis-del" class="ghost">Odebrat</button>' : ''}</div>
            <p class="muted small">Stačí fotka podpisu na bílém papíře, bílé pozadí se odstraní.</p></div>
        </div>
        <div class="card"><h2>Druhy zvěře ve formuláři</h2><div class="chips" id="n-druhy">${S.meta.druhy.map(d =>
          `<button class="chip ${!n.druhy || !n.druhy.length || n.druhy.includes(d.kod) ? 'on' : ''}" data-d="${d.kod}">${esc(d.nazev)}</button>`).join('')}</div></div>
        <div class="card stack"><h2>Import z eMyslivosti</h2>
          <p class="muted small">Excelový export úlovků (Úlovky › XLS, nejlépe z Detailního přehledu). Úlovky, které už v deníku jsou, se přeskočí.</p>
          <label class="btn" style="color:var(--ink)">Vybrat soubor .xlsx<input type="file" id="n-import" accept=".xlsx" hidden></label>
          <div id="n-import-res"></div></div>
        <div class="card stack"><h2>Záloha</h2>
          <p class="muted small">Data jsou součástí záloh Home Assistantu. Navíc lze stáhnout všechny úlovky do Excelu.</p>
          <a class="btn" href="api/export.xlsx" target="_blank" rel="noopener">Stáhnout všechny úlovky (.xlsx)</a>
          <p class="muted small">Verze ${esc(S.meta.verze)}</p></div>
      </div>
    </div>`;
  $('#n-save').onclick = async () => {
    const body = {};
    ['nazev','adresa','psc','ic','dic','telefon','fax','email','honitba_kod','ku','honitba_adresa','okres','jmeno'].forEach(k => body[k] = $('#n-' + k).value.trim());
    body.honitba_kod = body.honitba_kod.replace(/^CZ/i, '').replace(/\s/g, '');
    if (body.honitba_kod && !/^\d{10}$/.test(body.honitba_kod)) { toast('Číslo honitby má 10 číslic.', true); return; }
    if (body.ku && !/^\d{6}$/.test(body.ku.replace(/\s/g, ''))) { toast('KÚ má 6 číslic.', true); return; }
    try { S.nast = await api('nastaveni', {method: 'PUT', json: body}); toast('Uloženo'); } catch (e) { toast(e.message, true); }
  };
  $$('#n-druhy [data-d]').forEach(b => b.onclick = async () => {
    b.classList.toggle('on');
    const sel = $$('#n-druhy .chip.on').map(x => x.dataset.d);
    if (!sel.length) { b.classList.add('on'); return; }
    S.nast = await api('nastaveni', {method: 'PUT', json: {druhy: sel}});
  });
  const upload = async (inp, path, ok) => {
    const file = inp.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('soubor', file);
    try { await api(path, {method: 'POST', body: fd}); S.nast = await api('nastaveni'); toast(ok); viewNastaveni(); }
    catch (e) { toast(e.message, true); }
  };
  $('#n-sablona').onchange = e => upload(e.target, 'nastaveni/sablona', 'Formulář nahrán');
  $('#n-podpis').onchange = e => upload(e.target, 'nastaveni/podpis', 'Podpis nahrán');
  const pd = $('#n-podpis-del'); if (pd) pd.onclick = async () => { await api('nastaveni/podpis', {method: 'DELETE'}); S.nast = await api('nastaveni'); viewNastaveni(); };
  $('#n-import').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    const box = $('#n-import-res'); box.innerHTML = '<div class="note">Čtu soubor…</div>';
    const fd = new FormData(); fd.append('soubor', file);
    try {
      const r = await api('import/nahled', {method: 'POST', body: fd});
      box.innerHTML = `<div class="note ${r.nove ? '' : 'warn'}">V souboru ${r.celkem} úlovků, nových ${r.nove}${r.duplicitni ? `, ${r.duplicitni} už v deníku je` : ''}.
        ${r.nove ? `<br>Období ${fmtDate(r.od)} – ${fmtDate(r.do)}, s místem ${r.s_polohou}, s plombou ${r.s_plombou}.<br>${Object.entries(r.druhy).map(([k, v]) => esc(k) + ' ' + v).join(', ')}` : ''}
        ${r.varovani.length ? '<br>' + esc(r.varovani.join('; ')) : ''}</div>
        ${r.nove ? `<button class="primary" id="n-import-ok" style="margin-top:8px">Importovat ${r.nove} úlovků</button>` : ''}`;
      const okb = $('#n-import-ok');
      if (okb) okb.onclick = async () => {
        okb.disabled = true;
        try { const x = await api('import/potvrdit', {method: 'POST', json: {token: r.token}}); await reload(); box.innerHTML = `<div class="note">Importováno ${x.importovano} úlovků.</div>`; }
        catch (err) { toast(err.message, true); okb.disabled = false; }
      };
    } catch (err) { box.innerHTML = `<div class="note bad">${esc(err.message)}</div>`; }
  };
}

// ---------- router ----------
async function reload() {
  [S.ulovky, S.plomby] = await Promise.all([api('ulovky'), api('plomby')]);
}
function nav(active) {
  const a = (k, t, ic) => `<a href="#/${k}" class="${k === active ? 'on' : ''}">${ic ? ICON[ic] : ''}${ic ? `<span>${t}</span>` : t}</a>`;
  $('#topnav').innerHTML = NAV.map(([k, t]) => a(k, t)).join('') + `<a href="#/novy" class="${active === 'novy' ? 'on' : ''}">+ Nový úlovek</a>`;
  $('#bottomnav').innerHTML = NAV.map(([k, t, ic]) => a(k, t, ic)).join('');
}
function route() {
  cleanupMaps();
  const [, page, id] = (location.hash || '#/ulovky').split('/');
  const sec = {ulovek: 'ulovky', upravit: 'ulovky', novy: 'novy'}[page] || page;
  nav(sec);
  window.scrollTo(0, 0);
  const fn = {ulovky: viewUlovky, ulovek: viewDetail, novy: viewForm, upravit: viewForm, mapa: viewMapa,
    plomby: viewPlomby, prehledy: viewPrehledy, nastaveni: viewNastaveni}[page] || viewUlovky;
  try { fn(id); } catch (e) { console.error(e); view.innerHTML = `<p class="pad">Chyba: ${esc(e.message)}</p>`; }
}
async function start() {
  try {
    [S.meta, S.nast] = await Promise.all([api('meta'), api('nastaveni')]);
    await reload();
  } catch (e) { view.innerHTML = `<p class="pad">Nepodařilo se načíst data: ${esc(e.message)}</p>`; return; }
  S.f = loadF();
  window.addEventListener('hashchange', route);
  route();
}
start();
})();
