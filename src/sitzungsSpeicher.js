// Sitzungsspeicher in Dateien unter data/sitzungen/ (statt MemoryStore).
// Grund: MemoryStore raeumt abgelaufene Sitzungen nie auf (Speicher waechst mit jedem
// Gastbesuch) und verliert alle Anmeldungen bei einem Neustart/Update, womit
// "Angemeldet bleiben" wirkungslos waere. Dateinamen sind SHA-256 der Sitzungs-ID,
// damit nie eine Eingabe in einen Pfad gelangt.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Store } = require('express-session');

const STANDARD_DAUER_MS = 24 * 60 * 60 * 1000; // Sitzungen ohne Ablauf (Browsersitzung): 1 Tag ohne Aktivitaet
const MAX_DATEIEN = 20000;

class DateiSpeicher extends Store {
  constructor(ordner, { aufraeumenMs = 60 * 60 * 1000 } = {}) {
    super();
    this.ordner = ordner;
    this.beruehrt = new Map();
    fs.mkdirSync(ordner, { recursive: true, mode: 0o700 });
    this.timer = setInterval(() => this.aufraeumen(), aufraeumenMs);
    this.timer.unref();
    setImmediate(() => this.aufraeumen());
  }

  datei(sid) {
    const name = crypto.createHash('sha256').update(String(sid)).digest('hex');
    return path.join(this.ordner, `${name}.json`);
  }

  static ablauf(sess) {
    const exp = sess && sess.cookie && sess.cookie.expires;
    if (exp) return new Date(exp).getTime();
    return Date.now() + STANDARD_DAUER_MS;
  }

  get(sid, cb) {
    fs.readFile(this.datei(sid), 'utf8', (err, text) => {
      if (err) return cb(err.code === 'ENOENT' ? null : err, null);
      try {
        const { bis, sess } = JSON.parse(text);
        if (!bis || bis < Date.now()) {
          fs.unlink(this.datei(sid), () => {});
          return cb(null, null);
        }
        return cb(null, sess);
      } catch {
        fs.unlink(this.datei(sid), () => {});
        return cb(null, null);
      }
    });
  }

  set(sid, sess, cb = () => {}) {
    const ziel = this.datei(sid);
    const tmp = `${ziel}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const inhalt = JSON.stringify({ bis: DateiSpeicher.ablauf(sess), sess });
    fs.writeFile(tmp, inhalt, { mode: 0o600 }, (err) => {
      if (err) return cb(err);
      fs.rename(tmp, ziel, (err2) => {
        if (err2) fs.unlink(tmp, () => {});
        cb(err2 || null);
      });
    });
  }

  // Nur Ablaufzeit verlaengern: hoechstens alle 10 Minuten je Sitzung schreiben
  // (sonst eine Datei-Schreibung je Vorschaubild in der Galerie)
  touch(sid, sess, cb = () => {}) {
    const jetzt = Date.now();
    const zuletzt = this.beruehrt.get(sid) || 0;
    if (jetzt - zuletzt < 10 * 60 * 1000) return cb(null);
    this.beruehrt.set(sid, jetzt);
    if (this.beruehrt.size > 50000) this.beruehrt.clear();
    this.set(sid, sess, cb);
  }

  destroy(sid, cb = () => {}) {
    this.beruehrt.delete(sid);
    fs.unlink(this.datei(sid), (err) => cb(err && err.code !== 'ENOENT' ? err : null));
  }

  // Abgelaufene und kaputte Dateien entfernen; bei Ueberlauf die aeltesten zuerst.
  aufraeumen() {
    let namen;
    try {
      namen = fs.readdirSync(this.ordner).filter((n) => /^[0-9a-f]{64}\.json(\..+\.tmp)?$/.test(n));
    } catch {
      return 0;
    }
    const jetzt = Date.now();
    const lebend = [];
    let entfernt = 0;
    for (const n of namen) {
      const p = path.join(this.ordner, n);
      try {
        if (n.endsWith('.tmp')) {
          if (jetzt - fs.statSync(p).mtimeMs > 60000) { fs.unlinkSync(p); entfernt += 1; }
          continue;
        }
        const { bis } = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (!bis || bis < jetzt) { fs.unlinkSync(p); entfernt += 1; } else lebend.push({ p, bis });
      } catch {
        try { fs.unlinkSync(p); entfernt += 1; } catch { /* schon weg */ }
      }
    }
    if (lebend.length > MAX_DATEIEN) {
      lebend.sort((a, b) => a.bis - b.bis);
      for (const { p } of lebend.slice(0, lebend.length - MAX_DATEIEN)) {
        try { fs.unlinkSync(p); entfernt += 1; } catch { /* egal */ }
      }
    }
    return entfernt;
  }
}

module.exports = { DateiSpeicher };
