const express = require('express');
const path = require('path');
const crypto = require('crypto');

const dataStore = require('../dataStore');
const adminAuth = require('../adminAuth');
const zf = require('../zweiFaktor');
const QRCode = require('qrcode');
const csrf = require('../middleware/csrf');
const { requireAdmin, adminNetzGate, validateId } = require('../middleware/auth');
const sicherheit = require('../sicherheit');
const netz = require('../netz');
const { audit } = require('../audit');
const { loginLimiter, settingsLimiter } = require('../middleware/rateLimit');
const { streamZip } = require('../utils/zip');
const { sendeMedium, ablegen } = require('../utils/medien');
const { eventQrDataUrl, eventUrl } = require('../utils/qr');
const backupScheduler = require('../backupScheduler');
const basisUrl = require('../basisUrl');
const config = require('../config');
const { TEMPLATES } = config;

const { asyncSafe } = require('../utils/asyncSafe');
const router = asyncSafe(express.Router());

router.use(adminNetzGate);
router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
router.use(csrf.ensureToken);
router.use(async (req, res, next) => { res.locals.tfaAn = await zf.istAktiv(); next(); });

router.use((req, res, next) => {
  res.locals.templateLabel = (id) => (TEMPLATES.find((t) => t.id === id) || { label: id }).label;
  res.locals.statusLabel = (s) => ({ pending: 'zu prüfen', approved: 'freigegeben', rejected: 'abgelehnt' }[s] || s);
  next();
});

// IDs aus der URL nie ungeprueft in Dateipfade lassen
router.param('id', validateId);
router.param('photoId', validateId);
router.param('guestFolder', (req, res, next, value) => {
  if (!/^[a-z0-9-]{1,80}$/.test(value)) return res.status(404).end();
  next();
});

router.get('/passwort-vergessen', (req, res) => res.render('admin/passwort-vergessen'));

router.get('/login', async (req, res) => {
  if (req.session.isAdmin) return res.redirect('/admin');
  res.render('admin/login', { error: null, erstzugang: await adminAuth.erstzugangAnzeigen() });
});

// Schliesst die Anmeldung ab: Session-ID erneuern, Laufzeit gemaess Einstellung setzen
async function meldeAn(req, res) {
  const s = await sicherheit.lese();
  req.session.regenerate(async (err) => {
    if (err) return res.status(500).render('error', { title: 'Fehler', message: 'Anmeldung fehlgeschlagen.' });
    req.session.isAdmin = true;
    req.session.pwStand = await adminAuth.passwortStand();
    if (s.sessionDays) {
      req.session.cookie.maxAge = s.sessionDays * 24 * 60 * 60 * 1000;
      req.session.adminBis = Date.now() + req.session.cookie.maxAge;
    } else {
      req.session.cookie.maxAge = null; // Cookie nur fuer die Browsersitzung
    }
    audit('anmeldung-ok', req);
    res.redirect('/admin');
  });
}

router.post('/login', loginLimiter, csrf.verifyToken, async (req, res) => {
  const ergebnis = await adminAuth.verifyLogin(req.body.username, req.body.password);
  if (!ergebnis.ok) {
    audit('anmeldung-fehlgeschlagen', req);
    req.app.locals.schutz.vermerke(req.schutzQuelle, 'abgewiesen');
    return res.status(401).render('admin/login', { error: 'Benutzername oder Passwort stimmt nicht.', erstzugang: await adminAuth.erstzugangAnzeigen() });
  }
  if (!ergebnis.mustChange && (await zf.istAktiv())) {
    // Zweiter Faktor: erst nach dem Code gilt die Anmeldung
    return req.session.regenerate((err) => {
      if (err) return res.status(500).render('error', { title: 'Fehler', message: 'Anmeldung fehlgeschlagen.' });
      req.session.pending2fa = { bis: Date.now() + 5 * 60 * 1000, versuche: 0 };
      res.redirect('/admin/login/2fa');
    });
  }
  return meldeAn(req, res);
});

router.get('/login/2fa', (req, res) => {
  const p = req.session.pending2fa;
  if (!p || p.bis < Date.now()) return res.redirect('/admin/login');
  res.render('admin/login-2fa', { error: null });
});

router.post('/login/2fa', loginLimiter, csrf.verifyToken, async (req, res) => {
  const p = req.session.pending2fa;
  if (!p || p.bis < Date.now() || p.versuche >= 5) return req.session.regenerate(() => res.redirect('/admin/login'));
  if (!(await zf.pruefe(req.body.code))) {
    p.versuche += 1;
    audit('2fa-fehlgeschlagen', req);
    req.app.locals.schutz.vermerke(req.schutzQuelle, 'abgewiesen');
    return res.status(401).render('admin/login-2fa', { error: 'Der Code stimmt nicht.' });
  }
  return meldeAn(req, res);
});

router.post('/logout', csrf.verifyToken, (req, res) => {
  if (!req.session.isAdmin) return res.redirect('/admin/login');
  audit('abmeldung', req);
  req.session.destroy(() => res.redirect('/admin/login'));
});

router.use(requireAdmin);

// ---------- Pflichtwechsel des Erstpassworts ----------

router.get('/passwort-aendern', async (req, res) => {
  if (!(await adminAuth.mussWechseln())) return res.redirect('/admin');
  res.render('admin/passwort-aendern', { error: null, mindest: adminAuth.MIN_LAENGE });
});

router.post('/passwort-aendern', settingsLimiter, csrf.verifyToken, async (req, res) => {
  if (!(await adminAuth.mussWechseln())) return res.redirect('/admin');
  const { currentPassword, newPassword, newPasswordRepeat } = req.body;
  const zeige = (error) => res.status(400).render('admin/passwort-aendern', { error, mindest: adminAuth.MIN_LAENGE });
  if (!(await adminAuth.verifyPassword(currentPassword))) {
    audit('passwort-wechsel-fehlgeschlagen', req);
    return zeige('Das aktuelle Passwort stimmt nicht.');
  }
  if (newPassword !== newPasswordRepeat) return zeige('Die neuen Passwörter stimmen nicht überein.');
  const fehler = adminAuth.pruefeNeuesPasswort(newPassword, adminAuth.benutzername(await dataStore.getAdminConfig()));
  if (fehler) return zeige(fehler);
  await adminAuth.changePassword(newPassword);
  req.session.pwStand = await adminAuth.passwortStand();
  audit('passwort-erstwechsel', req);
  res.redirect('/admin');
});

router.get('/', async (req, res) => {
  const events = await dataStore.listEvents();
  const withStats = await Promise.all(
    events.map(async (e) => ({ event: e, stats: await dataStore.getEventStats(e.id) }))
  );
  res.render('admin/dashboard', { events: withStats });
});

// ---------- Globale Einstellungen ----------

async function renderSettings(res, overrides = {}) {
  res.render('admin/settings', {
    tfa: { on: await zf.istAktiv(), setup: null, codes: null, error: null, rest: await zf.restCodes() },
    baseUrl: await basisUrl.lese(),
    domainError: null,
    domainSaved: false,
    passwordError: null,
    passwordSuccess: false,
    sicherheit: await sicherheit.lese(),
    sicherheitFehler: null,
    sicherheitGespeichert: false,
    clientIp: netz.normalisiere(res.req.ip),
    proxyOk: config.TRUST_PROXY,
    ...overrides,
  });
}

router.get('/einstellungen', (req, res) => {
  renderSettings(res);
});

router.post('/einstellungen/domain', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const value = basisUrl.pruefe(req.body.baseUrl);
  if (!value) {
    return renderSettings(res, {
      baseUrl: String(req.body.baseUrl || '').slice(0, 200),
      domainError: 'Bitte eine gültige URL eingeben, z.B. https://fotos.meine-domain.de',
    });
  }
  await basisUrl.speichere(value);
  audit('basis-url-geaendert', req);
  renderSettings(res, { baseUrl: value, domainSaved: true });
});

router.post('/einstellungen/passwort', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const { currentPassword, newPassword, newPasswordRepeat } = req.body;

  if (!currentPassword || !newPassword || !newPasswordRepeat) {
    return renderSettings(res, { passwordError: 'Bitte alle Felder ausfüllen.' });
  }
  const valid = await adminAuth.verifyPassword(currentPassword);
  if (!valid) {
    return renderSettings(res, { passwordError: 'Aktuelles Passwort ist falsch.' });
  }
  if (newPassword !== newPasswordRepeat) {
    return renderSettings(res, { passwordError: 'Die neuen Passwörter stimmen nicht überein.' });
  }
  const fehler = adminAuth.pruefeNeuesPasswort(newPassword, adminAuth.benutzername(await dataStore.getAdminConfig()));
  if (fehler) return renderSettings(res, { passwordError: fehler });

  await adminAuth.changePassword(newPassword);
  req.session.pwStand = await adminAuth.passwortStand();
  audit('passwort-geaendert', req);
  renderSettings(res, { passwordSuccess: true });
});

router.post('/einstellungen/sicherheit', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const b = req.body;
  const zeige = (fehler) => renderSettings(res, { sicherheitFehler: fehler });
  if (!(await adminAuth.verifyPassword(b.password))) {
    audit('sicherheit-passwort-falsch', req);
    return zeige('Zum Ändern der Sicherheitseinstellungen bitte das aktuelle Passwort eingeben.');
  }
  const tage = parseInt(b.sessionDays, 10);
  if (!sicherheit.SESSION_TAGE.includes(tage)) return zeige('Ungültige Angabe für „Angemeldet bleiben“.');
  const login = netz.parseListe(b.loginNetze);
  const admin = netz.parseListe(b.adminNetze);
  if (login.fehler.length || admin.fehler.length) return zeige([...login.fehler, ...admin.fehler].join(' '));
  if (admin.netze.length && !netz.passt(req.ip, admin.netze)) {
    return zeige('Die eigene Adresse muss in „Admin-Bereich nur aus diesen Netzen“ enthalten sein, sonst sperrst du dich aus.');
  }
  const pflicht = b.tfaPflicht === 'on';
  if (pflicht && !(await zf.istAktiv())) return zeige('2FA erzwingen geht erst, wenn 2FA eingerichtet ist.');
  await sicherheit.speichere({ sessionDays: tage, loginNetze: login.netze, adminNetze: admin.netze, tfaPflicht: pflicht });
  audit('sicherheit-geaendert', req, { sessionDays: tage, loginNetze: login.netze.length, adminNetze: admin.netze.length, tfaPflicht: pflicht });
  renderSettings(res, { sicherheitGespeichert: true });
});

router.post('/einstellungen/2fa/start', settingsLimiter, csrf.verifyToken, async (req, res) => {
  if (await zf.istAktiv()) return res.redirect('/admin/einstellungen');
  const geheimnis = zf.totp.neuesGeheimnis();
  req.session.totpSetup = geheimnis;
  const qr = await QRCode.toDataURL(zf.totp.otpauthUri(geheimnis, 'admin', 'EventSnap'), { margin: 1, width: 220 });
  renderSettings(res, { tfa: { on: false, setup: { geheimnis, qr }, codes: null, error: null } });
});

router.post('/einstellungen/2fa/aktivieren', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const geheimnis = req.session.totpSetup;
  if (!geheimnis) return res.redirect('/admin/einstellungen');
  const codes = await zf.aktiviere(geheimnis, req.body.code);
  if (codes) audit('2fa-aktiviert', req);
  if (!codes) {
    const qr = await QRCode.toDataURL(zf.totp.otpauthUri(geheimnis, 'admin', 'EventSnap'), { margin: 1, width: 220 });
    return renderSettings(res, { tfa: { on: false, setup: { geheimnis, qr }, codes: null, error: 'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.' } });
  }
  delete req.session.totpSetup;
  renderSettings(res, { tfa: { on: true, setup: null, codes, error: null } });
});

router.post('/einstellungen/2fa/ausschalten', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const ok = (await adminAuth.verifyPassword(req.body.password || '')) && (await zf.pruefe(req.body.code));
  if (!ok) return renderSettings(res, { tfa: { on: true, setup: null, codes: null, error: 'Passwort oder Code stimmt nicht.' } });
  if ((await sicherheit.lese()).tfaPflicht) {
    return renderSettings(res, { tfa: { on: true, setup: null, codes: null, error: '2FA ist als Pflicht eingestellt. Erst die Pflicht unter „Sicherheit“ ausschalten.' } });
  }
  await zf.ausschalten();
  audit('2fa-ausgeschaltet', req);
  renderSettings(res);
});

router.post('/einstellungen/2fa/codes', settingsLimiter, csrf.verifyToken, async (req, res) => {
  const ok = (await adminAuth.verifyPassword(req.body.password || '')) && (await zf.pruefe(req.body.code));
  if (!ok) {
    audit('2fa-codes-fehlgeschlagen', req);
    return renderSettings(res, { tfa: { on: true, setup: null, codes: null, error: 'Passwort oder Code stimmt nicht.' } });
  }
  const codes = await zf.neueCodes();
  audit('2fa-codes-neu', req);
  renderSettings(res, { tfa: { on: true, setup: null, codes, neu: true, error: null } });
});

router.get('/events/new', (req, res) => {
  res.render('admin/event-form', {
    mode: 'create',
    event: {
      name: '',
      template: TEMPLATES[0].id,
      password: crypto.randomBytes(4).toString('hex'),
      uploadWindow: { start: '', end: '' },
      visibilityWindow: { start: '', end: '' },
      showUploaderNames: false,
      backup: { enabled: false, intervalHours: 24 },
    },
    templates: TEMPLATES,
  });
});

router.post('/events', csrf.verifyToken, async (req, res) => {
  const event = await dataStore.createEvent(parseEventForm(req.body));
  backupScheduler.scheduleEvent(event);
  res.redirect(`/admin/events/${event.id}`);
});

router.get('/events/:id', async (req, res) => {
  const event = await dataStore.getEvent(req.params.id);
  if (!event) return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Event existiert nicht.' });
  const stats = await dataStore.getEventStats(event.id);
  const base = await basisUrl.lese();
  const qr = await eventQrDataUrl(base, event.id, event.password);
  res.render('admin/event-form', {
    mode: 'edit',
    event,
    templates: TEMPLATES,
    stats,
    qr,
    guestUrl: eventUrl(base, event.id, event.password),
  });
});

router.post('/events/:id', csrf.verifyToken, async (req, res) => {
  if (!(await dataStore.getEvent(req.params.id))) {
    return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Event existiert nicht.' });
  }
  const event = await dataStore.updateEvent(req.params.id, parseEventForm(req.body));
  backupScheduler.scheduleEvent(event);
  res.redirect(`/admin/events/${event.id}`);
});

router.post('/events/:id/delete', csrf.verifyToken, async (req, res) => {
  backupScheduler.clearSchedule(req.params.id);
  await dataStore.deleteEvent(req.params.id);
  res.redirect('/admin');
});

router.post('/events/:id/backup-now', csrf.verifyToken, async (req, res) => {
  if (!(await dataStore.getEvent(req.params.id))) {
    return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Event existiert nicht.' });
  }
  await dataStore.backupEvent(req.params.id);
  res.redirect(`/admin/events/${req.params.id}`);
});

function parseEventForm(body) {
  const toIso = (v) => {
    const d = v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
  };
  const template = TEMPLATES.some((t) => t.id === body.template) ? body.template : TEMPLATES[0].id;
  const name = String(body.name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || 'Neues Event';
  const password = String(body.password || '').trim().slice(0, 60) || crypto.randomBytes(4).toString('hex');
  return {
    name,
    template,
    password,
    uploadWindow: { start: toIso(body.uploadStart), end: toIso(body.uploadEnd) },
    visibilityWindow: { start: toIso(body.visibilityStart), end: toIso(body.visibilityEnd) },
    showUploaderNames: body.showUploaderNames === 'on',
    archived: body.archived === 'on',
    backup: {
      enabled: body.backupEnabled === 'on',
      intervalHours: Math.min(720, Math.max(1, parseInt(body.backupIntervalHours, 10) || 24)),
    },
  };
}

// ---------- Foto-Moderation ----------

router.get('/events/:id/moderate', async (req, res) => {
  const event = await dataStore.getEvent(req.params.id);
  if (!event) return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Event existiert nicht.' });
  const photos = await dataStore.getMetadata(event.id);

  const groups = new Map();
  for (const p of photos) {
    if (!groups.has(p.guestFolder)) groups.set(p.guestFolder, { guestName: p.guestName, guestFolder: p.guestFolder, photos: [] });
    groups.get(p.guestFolder).photos.push(p);
  }
  const guestGroups = Array.from(groups.values()).sort((a, b) => a.guestName.localeCompare(b.guestName));
  for (const g of guestGroups) {
    g.photos.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  }

  res.render('admin/moderate', { event, guestGroups });
});

router.post('/events/:id/photos/:photoId/approve', csrf.verifyToken, async (req, res) => {
  await dataStore.updatePhotoStatus(req.params.id, req.params.photoId, 'approved');
  res.redirect(req.get('referer') || `/admin/events/${req.params.id}/moderate`);
});

router.post('/events/:id/photos/:photoId/reject', csrf.verifyToken, async (req, res) => {
  await dataStore.updatePhotoStatus(req.params.id, req.params.photoId, 'rejected');
  res.redirect(req.get('referer') || `/admin/events/${req.params.id}/moderate`);
});

router.post('/events/:id/photos/:photoId/delete', csrf.verifyToken, async (req, res) => {
  await dataStore.deletePhoto(req.params.id, req.params.photoId);
  res.redirect(req.get('referer') || `/admin/events/${req.params.id}/moderate`);
});

router.post('/events/:id/bulk', csrf.verifyToken, async (req, res) => {
  const ids = Array.isArray(req.body.photoIds) ? req.body.photoIds : [req.body.photoIds].filter(Boolean);
  const { action } = req.body;
  if (action === 'approve') await dataStore.updatePhotosStatusBulk(req.params.id, ids, 'approved');
  else if (action === 'reject') await dataStore.updatePhotosStatusBulk(req.params.id, ids, 'rejected');
  else if (action === 'delete') await dataStore.deletePhotosBulk(req.params.id, ids);
  res.redirect(req.get('referer') || `/admin/events/${req.params.id}/moderate`);
});

// ---------- Medien & Downloads ----------

router.get('/events/:id/media/:photoId/:variant(thumb|original)', async (req, res) => {
  const photo = await dataStore.getPhoto(req.params.id, req.params.photoId);
  if (!photo) return res.status(404).end();
  const paths = dataStore.paths(req.params.id);
  if (req.params.variant === 'thumb' && photo.thumbFilename) {
    return sendeMedium(req, res, path.join(paths.thumbsDir(photo.guestFolder), paths.safeFile(photo.thumbFilename)));
  }
  return sendeMedium(req, res, path.join(paths.originalDir(photo.guestFolder), paths.safeFile(photo.storedFilename)));
});

function uniqueArcNames(photos) {
  const seen = new Map();
  return photos.map((p) => {
    let name = p.originalFilename;
    const count = seen.get(name) || 0;
    seen.set(name, count + 1);
    if (count > 0) {
      const ext = path.extname(name);
      const base = path.basename(name, ext);
      name = `${base}_${count}${ext}`;
    }
    return { photo: p, arcName: name };
  });
}

router.get('/events/:id/download-all', async (req, res) => {
  const event = await dataStore.getEvent(req.params.id);
  if (!event) return res.status(404).render('error', { title: 'Nicht gefunden', message: 'Event existiert nicht.' });
  const photos = await dataStore.getMetadata(req.params.id);
  const paths = dataStore.paths(req.params.id);
  const files = uniqueArcNames(photos).map(({ photo, arcName }) => ({
    filePath: path.join(paths.originalDir(photo.guestFolder), paths.safeFile(photo.storedFilename)),
    arcName: `${photo.guestName}/${arcName}`,
  }));
  await streamZip(res, `${event.name.replace(/[^a-z0-9]+/gi, '_')}_alle.zip`, files);
});

router.get('/events/:id/download-guest/:guestFolder', async (req, res) => {
  const photos = await dataStore.getPhotosByEvent(req.params.id, { guestFolder: req.params.guestFolder });
  if (!photos.length) return res.status(404).send('Keine Fotos gefunden.');
  const paths = dataStore.paths(req.params.id);
  const files = uniqueArcNames(photos).map(({ photo, arcName }) => ({
    filePath: path.join(paths.originalDir(photo.guestFolder), paths.safeFile(photo.storedFilename)),
    arcName,
  }));
  await streamZip(res, `${photos[0].guestName.replace(/[^a-z0-9]+/gi, '_')}.zip`, files);
});

module.exports = router;
