// Fotos und Videos liegen verschlüsselt auf der Platte (AFENC2, AES-256-GCM, Standard AppFactory 3.19).
// Hier: Ausliefern (mit Bereichsanfragen für Videos), Ablegen und Verschlüsseln des Bestands.
const fs = require('fs');
const path = require('path');
const ev = require('../export-verschluesselung');
const ruhe = require('../ruhe-verschluesselung');
const { DATA_DIR, EVENTS_DIR } = require('../config');

let key = null;
const datenKey = () => (key ||= ev.datenschluessel(DATA_DIR));

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.mov': 'video/quicktime' };

/** Klartextdatei an Ort und Stelle verschlüsseln (nach der Verarbeitung). */
const ablegen = (datei) => ruhe.verschluesselDatei(datei, datenKey());
const groesse = (datei) => ruhe.groesseKlar(datei);
const lesestrom = (datei) => ruhe.oeffneLesestrom(datei, datenKey());
const istVerschluesselt = (datei) => ruhe.istDateiVerschluesselt(datei);
const leseJson = (datei, fallback) => ruhe.leseJson(datei, datenKey(), fallback);
const schreibeJson = (datei, obj) => ruhe.schreibeJson(datei, obj, datenKey());

/** Entschlüsselt ausliefern; unterstützt einen Bereich (Range) und Download-Namen. */
async function sendeMedium(req, res, datei, { downloadName = null } = {}) {
  let gesamt;
  try { gesamt = groesse(datei); } catch { return res.status(404).end(); }
  const mime = MIME[path.extname(datei).toLowerCase()] || 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (downloadName) res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
  let start = 0; let ende = gesamt - 1;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (m && (m[1] || m[2])) {
    if (m[1] === '') { start = Math.max(0, gesamt - Number(m[2])); } else { start = Number(m[1]); if (m[2] !== '') ende = Math.min(ende, Number(m[2])); }
    if (start > ende || start >= gesamt) { res.status(416).setHeader('Content-Range', `bytes */${gesamt}`); return res.end(); }
    res.status(206).setHeader('Content-Range', `bytes ${start}-${ende}/${gesamt}`);
  }
  res.setHeader('Content-Length', String(gesamt === 0 ? 0 : ende - start + 1));
  if (req.method === 'HEAD' || gesamt === 0) return res.end();
  try {
    for await (const c of ruhe.leseBereich(datei, datenKey(), start, ende)) { if (!res.write(c)) await new Promise((r) => res.once('drain', r)); }
    res.end();
  } catch { res.destroy(); }
}

/** Beim Start: alles Vorhandene verschlüsseln (wiederholbar). */
async function verschluesseleBestand(log = console) {
  let json = 0;
  const jsonDateien = [path.join(DATA_DIR, 'admin-config.json')];
  const stapel = [EVENTS_DIR];
  while (stapel.length) {
    const d = stapel.pop();
    let liste; try { liste = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of liste) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stapel.push(p);
      else if (e.isFile() && e.name.endsWith('.json')) jsonDateien.push(p);
    }
  }
  for (const p of jsonDateien) {
    try {
      if (fs.existsSync(p) && !ev.istRuheVerschluesselt(fs.readFileSync(p))) { schreibeJson(p, leseJson(p, null)); json++; }
    } catch (e) { log.error('[verschlüsselung]', path.basename(p), e.message); }
  }
  let dateien = 0;
  try {
    dateien = await ruhe.verschluesselOrdner(EVENTS_DIR, datenKey(), (p) => !p.endsWith('.json') && !p.endsWith('.tmp') && p.includes(`${path.sep}uploads${path.sep}`));
  } catch (e) { log.error('[verschlüsselung] Dateien:', e.message); }
  if (json || dateien) log.log(`[verschlüsselung] ${json} Konfigurationsdatei(en) und ${dateien} Medien verschlüsselt.`);
}

module.exports = { leseJson, schreibeJson, ablegen, groesse, lesestrom, istVerschluesselt, sendeMedium, verschluesseleBestand, datenKey };
