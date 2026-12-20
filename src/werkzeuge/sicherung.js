// Gesamtsicherung des Datenordners (Events, Fotos, Einstellungen, 2FA, Audit-Log) als tar.gz.
// Nicht enthalten: backups/ (Event-Kopien), sitzungen/ (Anmeldungen), sicherungen/ (diese Archive).
//
//   docker exec <Container> node src/werkzeuge/sicherung.js erstellen
//   docker exec <Container> node src/werkzeuge/sicherung.js liste
//   docker exec <Container> node src/werkzeuge/sicherung.js wiederherstellen <Archiv>
//   danach: docker restart <Container>
//
// Archive liegen unter data/sicherungen/ (Modus 600). Beim Wiederherstellen wird das Archiv
// zuerst geprueft (keine absoluten Pfade, kein "..", keine Verknuepfungen/Geraete); der
// bisherige Stand wird nach data/sicherungen/vorher-<Zeit>/ verschoben, nicht geloescht.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('../config');

const ZIEL = path.join(DATA_DIR, 'sicherungen');
const AUSGENOMMEN = new Set(['backups', 'sitzungen', 'sicherungen']);
const NAME_RE = /^eventsnap-\d{8}-\d{6}\.tar\.gz$/;

function stempel() {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

function besitzerSetzen(pfad) {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const uid = parseInt(process.env.PUID || '99', 10);
  const gid = parseInt(process.env.PGID || '100', 10);
  if (!(uid > 0 && gid > 0)) return;
  execFileSync('chown', ['-R', `${uid}:${gid}`, pfad]);
}

function erstellen() {
  fs.mkdirSync(ZIEL, { recursive: true, mode: 0o700 });
  const teile = fs.readdirSync(DATA_DIR).filter((n) => !AUSGENOMMEN.has(n) && !n.endsWith('.tmp'));
  if (!teile.length) throw new Error('Datenordner ist leer, nichts zu sichern.');
  const datei = path.join(ZIEL, `eventsnap-${stempel()}.tar.gz`);
  const tmp = `${datei}.tmp`;
  execFileSync('tar', ['-czf', tmp, '-C', DATA_DIR, '--', ...teile]);
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, datei);
  besitzerSetzen(ZIEL);
  const groesse = fs.statSync(datei).size;
  console.log(`Sicherung erstellt: ${path.relative(DATA_DIR, datei)} (${(groesse / 1024 / 1024).toFixed(1)} MB)`);
  return datei;
}

function liste() {
  if (!fs.existsSync(ZIEL)) return console.log('Keine Sicherungen vorhanden.');
  const namen = fs.readdirSync(ZIEL).filter((n) => NAME_RE.test(n)).sort();
  if (!namen.length) return console.log('Keine Sicherungen vorhanden.');
  for (const n of namen) console.log(`${n}  ${(fs.statSync(path.join(ZIEL, n)).size / 1024 / 1024).toFixed(1)} MB`);
}

// Liefert die Eintragsnamen oder wirft bei unsicheren Eintraegen
function pruefeArchiv(datei) {
  const lang = execFileSync('tar', ['-tvzf', datei], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  for (const zeile of lang.split('\n').filter(Boolean)) {
    if (!'-d'.includes(zeile[0])) throw new Error(`Archiv enthält unzulässigen Eintrag (Typ ${zeile[0]}).`);
  }
  const namen = execFileSync('tar', ['-tzf', datei], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
  for (const n of namen) {
    if (n.startsWith('/') || n.split('/').includes('..')) throw new Error(`Archiv enthält unsicheren Pfad: ${n.slice(0, 80)}`);
    const oben = n.replace(/^\.\//, '').split('/')[0];
    if (AUSGENOMMEN.has(oben)) throw new Error(`Archiv enthält ausgenommenen Ordner: ${oben}`);
  }
  const oben = new Set(namen.map((n) => n.replace(/^\.\//, '').split('/')[0]));
  if (!oben.has('admin-config.json') && !oben.has('events')) throw new Error('Das ist keine EventSnap-Sicherung (admin-config.json und events/ fehlen).');
  return [...oben].filter(Boolean);
}

function wiederherstellen(angabe) {
  if (!angabe) throw new Error('Bitte das Archiv angeben (Name aus "liste" oder Pfad).');
  const datei = NAME_RE.test(angabe) ? path.join(ZIEL, angabe) : path.resolve(angabe);
  if (!fs.existsSync(datei)) throw new Error('Archiv nicht gefunden.');
  pruefeArchiv(datei);

  const s = stempel();
  const auspack = path.join(DATA_DIR, `.wiederherstellung-${s}`);
  fs.mkdirSync(auspack, { mode: 0o700 });
  try {
    execFileSync('tar', ['-xzf', datei, '-C', auspack]);
    const neu = fs.readdirSync(auspack);
    const vorher = path.join(ZIEL, `vorher-${s}`);
    fs.mkdirSync(vorher, { recursive: true, mode: 0o700 });
    for (const n of fs.readdirSync(DATA_DIR)) {
      if (AUSGENOMMEN.has(n) || n === path.basename(auspack)) continue;
      fs.renameSync(path.join(DATA_DIR, n), path.join(vorher, n));
    }
    for (const n of neu) fs.renameSync(path.join(auspack, n), path.join(DATA_DIR, n));
    // Alte Anmeldungen gelten nicht mehr
    const sitzungen = path.join(DATA_DIR, 'sitzungen');
    if (fs.existsSync(sitzungen)) for (const n of fs.readdirSync(sitzungen)) fs.rmSync(path.join(sitzungen, n), { force: true });
    besitzerSetzen(DATA_DIR);
    console.log(`Wiederhergestellt aus ${path.basename(datei)}. Bisheriger Stand: ${path.relative(DATA_DIR, vorher)}/`);
    console.log('Jetzt den Container neu starten (docker restart <Container>).');
  } finally {
    fs.rmSync(auspack, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const [befehl, arg] = process.argv.slice(2);
  try {
    if (befehl === 'erstellen') erstellen();
    else if (befehl === 'liste') liste();
    else if (befehl === 'wiederherstellen') wiederherstellen(arg);
    else {
      console.log('Aufruf: node src/werkzeuge/sicherung.js erstellen | liste | wiederherstellen <Archiv>');
      process.exit(2);
    }
  } catch (err) {
    console.error(`Fehler: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { erstellen, wiederherstellen, pruefeArchiv, liste };
