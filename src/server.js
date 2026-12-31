const express = require('express');
const session = require('express-session');
const compression = require('compression');
const path = require('path');
const fs = require('fs-extra');

const config = require('./config');
const { erzeugeSchutz, haerteServer } = require('./schutz.cjs');
const { DateiSpeicher } = require('./sitzungsSpeicher');
const adminAuth = require('./adminAuth');
const backupScheduler = require('./backupScheduler');
const guestRouter = require('./routes/guest');
const adminRouter = require('./routes/admin');

const app = express();

if (config.TRUST_PROXY) {
  app.set('trust proxy', 1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.disable('x-powered-by');

// Schutz gegen Suchläufe und Rateversuche (src/schutz.cjs), vor allen Routen. Interne Adressen werden nie gesperrt.
// Auf einer Feier teilen sich viele Gäste eine Adresse (ein WLAN): deshalb großzügige Grenzen.
app.locals.schutz = erzeugeSchutz({
  hinterProxy: process.env.HINTER_PROXY !== '0',
  maxJeMinute: 6000,
  maxAbgewiesen: 30,
  maxUnbekannt: 40,
  entsperrDatei: path.join(config.DATA_DIR, 'entsperren.txt'),
  melde: async (liste) => { for (const e of liste) console.log(`[schutz] ${e.grund}: ${e.adresse}${e.bis ? ` gesperrt bis ${e.bis}` : ''}`); },
});
app.use(app.locals.schutz.middleware);

// Health-Check (ohne Sitzung, fuer Docker/Reverse Proxy)
app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

app.use(compression());

app.use(express.urlencoded({ extended: true, limit: '100kb', parameterLimit: 2000 }));
app.use(express.json({ limit: '100kb' }));
app.use(
  express.static(path.join(__dirname, '..', 'public'), {
    maxAge: '1h',
    setHeaders: (res, file) => {
      if (/\.(css|js)$/.test(file)) res.setHeader('Cache-Control', 'public, max-age=300');
    },
  })
);

app.use(
  session({
    name: 'eventsnap.sid',
    secret: config.SESSION_SECRET,
    store: new DateiSpeicher(config.SESSIONS_DIR),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: 'auto', // nur ueber HTTPS gesetzt (mit TRUST_PROXY hinter Proxy)
      maxAge: 1000 * 60 * 60 * 24 * 14, // 14 Tage
    },
  })
);

app.get('/', (req, res) => res.redirect('/admin'));

app.use(require('./exportStandard'));
app.use('/admin', adminRouter);
app.use('/e/:eventId', guestRouter);

app.use((req, res) => {
  res.status(404).render('error', { title: 'Seite nicht gefunden', message: 'Diese Seite existiert nicht.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', { title: 'Fehler', message: 'Es ist ein unerwarteter Fehler aufgetreten.' });
});

async function start() {
  await fs.ensureDir(config.EVENTS_DIR);
  await fs.ensureDir(config.BACKUPS_DIR);
  await require('./utils/medien').verschluesseleBestand(console);
  await adminAuth.ensureMigrated();
  await backupScheduler.initSchedules();
  if (/^https:/i.test(config.BASE_URL) && !config.TRUST_PROXY) {
    console.warn('Hinweis: BASE_URL ist https, TRUST_PROXY aber nicht gesetzt. Hinter einem Reverse Proxy TRUST_PROXY=true setzen, sonst fehlen Client-Adresse und Secure-Cookie.');
  }
  if (await adminAuth.erstzugangAnzeigen()) {
    console.warn('Hinweis: Es gilt noch der Erstzugang admin/admin. Sofort anmelden und ein eigenes Passwort festlegen; die App bis dahin nicht ins Internet freigeben.');
  }

  const server = app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`EventSnap läuft auf http://0.0.0.0:${config.PORT}`);
  });
  // Großzügig: viele Fotos und Videos vom Handy über langsames Netz dauern länger als Nodes Standard von 5 Minuten.
  haerteServer(server, { requestMs: 2 * 60 * 60 * 1000 });
  const shutdown = (signal) => {
    console.log(`${signal} empfangen, fahre herunter ...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('Start fehlgeschlagen:', err);
  process.exit(1);
});
