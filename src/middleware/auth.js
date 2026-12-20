const crypto = require('crypto');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// router.param-Handler: Event- und Foto-IDs sind UUIDs. Alles andere (z.B. "..")
// wird abgewiesen, bevor es in einen Dateipfad gelangen kann.
function validateId(req, res, next, value) {
  if (!UUID_RE.test(value)) {
    return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Diese Seite existiert nicht.' });
  }
  next();
}

const adminAuth = require('../adminAuth');
const sicherheit = require('../sicherheit');
const zf = require('../zweiFaktor');
const netz = require('../netz');
const config = require('../config');
const { audit } = require('../audit');

const IDLE_MS = 12 * 60 * 60 * 1000; // Anmeldung "nur Sitzung": nach 12 h Inaktivitaet abgelaufen

// Zugriffsbeschraenkung fuer den Admin-Bereich (nur wenn der Admin Netze eingetragen hat)
async function adminNetzGate(req, res, next) {
  const s = await sicherheit.lese();
  if (s.adminNetze.length && !netz.passt(req.ip, s.adminNetze)) {
    audit('admin-zugriff-abgewiesen', req);
    return res.status(403).render('error', { title: 'Kein Zugriff', message: 'Der Admin-Bereich ist von dieser Adresse aus nicht erreichbar.' });
  }
  next();
}

// Anmelde-Ausnahme fuer eingetragene Netze. Nur mit verlaesslicher Client-Adresse:
// Kommt die Anfrage ueber einen Proxy (Weiterleitungs-Kopfzeilen), gilt sie nur mit TRUST_PROXY.
function ausnahmeNetz(req, s) {
  if (!s.loginNetze.length) return false;
  if (netz.hatProxyKopf(req) && !config.TRUST_PROXY) return false;
  return netz.passt(req.ip, s.loginNetze);
}

const WECHSEL_PFADE = new Set(['/passwort-aendern']);

async function requireAdmin(req, res, next) {
  const s = await sicherheit.lese();
  const mussWechseln = await adminAuth.mussWechseln();
  const eingeloggt = !!req.session.isAdmin;

  if (eingeloggt) {
    if (req.session.pwStand !== (await adminAuth.passwortStand())) {
      return req.session.destroy(() => res.redirect('/admin/login'));
    }
    const jetzt = Date.now();
    if (req.session.adminBis && req.session.adminBis < jetzt) {
      return req.session.destroy(() => res.redirect('/admin/login'));
    }
    if (!s.sessionDays) req.session.adminBis = jetzt + IDLE_MS;
  } else if (!mussWechseln && ausnahmeNetz(req, s)) {
    req.adminViaNetz = true;
    return next();
  } else {
    return res.redirect('/admin/login');
  }

  if (mussWechseln) {
    if (WECHSEL_PFADE.has(req.path) || (req.method === 'POST' && req.path === '/logout')) return next();
    return res.redirect('/admin/passwort-aendern');
  }
  if (s.tfaPflicht && !(await zf.istAktiv())) {
    if (req.path.startsWith('/einstellungen') || (req.method === 'POST' && req.path === '/logout')) return next();
    return res.redirect('/admin/einstellungen');
  }
  next();
}

// Kurzer Fingerabdruck des Event-Passworts: aendert der Admin das Passwort,
// sind bisherige Gast-Anmeldungen ungueltig.
function passwortStand(event) {
  return crypto.createHmac('sha256', config.SESSION_SECRET).update(String(event.password || '')).digest('hex').slice(0, 16);
}

function gastGueltig(req) {
  const { eventId } = req.params;
  const gs = req.session.events && req.session.events[eventId];
  if (!gs || !gs.authenticated) return null;
  if (req.event && gs.pwStand !== passwortStand(req.event)) {
    delete req.session.events[eventId];
    return null;
  }
  return gs;
}

function requireGuestAuth(req, res, next) {
  if (!gastGueltig(req)) return res.redirect(`/e/${req.params.eventId}`);
  next();
}

function requireGuestName(req, res, next) {
  const { eventId } = req.params;
  const guestSession = gastGueltig(req);
  if (!guestSession) {
    return res.redirect(`/e/${eventId}`);
  }
  if (!guestSession.guestName) {
    return res.redirect(`/e/${eventId}`);
  }
  next();
}

module.exports = { validateId, requireAdmin, adminNetzGate, IDLE_MS, requireGuestAuth, requireGuestName, passwortStand };
