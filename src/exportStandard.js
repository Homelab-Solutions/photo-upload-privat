// Standard „Export, Verschlüsselung, 2FA“ (AppFactory 3.19): vollständiger, passwortgeschützter Export (AES-256-ZIP).
const express = require('express');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const dataStore = require('./dataStore');
const zf = require('./zweiFaktor');
const csrf = require('./middleware/csrf');
const { requireAdmin, adminNetzGate } = require('./middleware/auth');
const { audit } = require('./audit');
const ev = require('./export-verschluesselung');
const { registriere } = require('./export-routen');
const pkg = require('../package.json');

const DATEI = path.join(config.DATA_DIR, 'export-schluessel.json');

async function* eintraege() {
  yield { name: 'LIESMICH.txt', daten: `EventSnap – vollständiger Export (Version ${pkg.version}, ${new Date().toISOString().slice(0, 10)})

Je Veranstaltung ein Ordner veranstaltungen/<Nummer>-<Name>/ mit
  veranstaltung.json   Einstellungen der Veranstaltung (ohne Zugangs-Links)
  fotos.csv / fotos.json   alle Fotos mit Status, Gast, Zeit, Likes
  fotos/<Gast>/        die hochgeladenen Originale (Vorschaubilder sind nicht enthalten)

Die ZIP-Datei ist mit AES-256 verschlüsselt (Passwort = Entschlüsselungsschlüssel). Öffnen mit 7-Zip, WinZip, Keka oder The Unarchiver.
Sind Schlüssel und 12 Wiederherstellungs-Wörter verloren, lässt sich diese Datei nicht mehr öffnen.
` };
  let n = 0;
  for (const e of await dataStore.listEvents()) {
    n += 1;
    const ordner = `veranstaltungen/${String(n).padStart(3, '0')}-${String(e.name || e.title || e.id).replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(0, 50)}`;
    yield { name: `${ordner}/veranstaltung.json`, daten: JSON.stringify(e, null, 2) };
    const fotos = await dataStore.getMetadata(e.id);
    yield* ev.tabellenEintraege(ordner, 'fotos', fotos.map((f) => ({ ...f, likedBy: undefined })));
    const p = dataStore.paths(e.id);
    for (const f of fotos) {
      if (!f.guestFolder || !f.storedFilename) continue;
      let voll;
      try { voll = path.join(p.originalDir(f.guestFolder), p.safeFile(f.storedFilename)); } catch { continue; }
      if (fs.existsSync(voll)) yield { name: `${ordner}/fotos/${f.guestFolder}/${path.basename(voll)}`, daten: () => require('./utils/medien').lesestrom(voll) };
    }
  }
}

const router = express.Router();
router.use('/admin/export-alles', adminNetzGate, csrf.ensureToken);
registriere({
  app: router, express, appName: 'EventSnap', version: pkg.version, basis: '/admin/export-alles', zurueck: '/admin',
  requireAdmin: [requireAdmin, (req, res, next) => (req.session && req.session.isAdmin ? next() : res.status(403).type('text').send('Nur mit Anmeldung als Administrator.')),
    (req, res, next) => (req.method === 'POST' ? csrf.verifyToken(req, res, next) : next())],
  lade: () => { try { return JSON.parse(fs.readFileSync(DATEI, 'utf8')); } catch { return null; } },
  speichere: (d) => fs.writeFileSync(DATEI, JSON.stringify(d), { mode: 0o600 }),
  benutzer: () => 'admin', hat2fa: () => zf.istAktiv(),
  pruefe2fa: (req, code) => zf.pruefe(code),
  zusatzFelder: (req) => `<input type="hidden" name="_csrf" value="${req.session.csrfToken}">`,
  eintraege: () => eintraege(),
  audit: (req, aktion, ok) => audit('export-' + aktion + (ok ? '' : '-abgelehnt'), req),
});
module.exports = router;
