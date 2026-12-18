/**
 * Verwaltung des Admin-Zugangs.
 *
 * Passwort und Benutzername leben in data/admin-config.json (Hash mit bcrypt).
 * Erstzugang (nur wenn noch kein Hash existiert): ADMIN_USER/ADMIN_PASSWORD aus der
 * Umgebung, ohne ADMIN_PASSWORD der Standard admin/admin. In beiden Faellen muss das
 * Passwort bei der ersten Anmeldung geaendert werden (mustChange). Solange das
 * Standardpasswort gilt, zeigt die Anmeldeseite den Zugang an; ein selbst gesetztes
 * Passwort wird nie angezeigt.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const dataStore = require('./dataStore');
const { ADMIN_USER, ADMIN_PASSWORD } = require('./config');

const SALT_ROUNDS = 12;
const STANDARD_PASSWORT = 'admin';
const MIN_LAENGE = 10;
const MAX_LAENGE = 72; // bcrypt kuerzt darueber stillschweigend

const HAEUFIGE = new Set([
  'password', 'passwort', 'passwort123', 'password123', '1234567890', '12345678910', 'qwertzuiop', 'qwertyuiop',
  'adminadmin', 'administrator', 'eventsnap', 'willkommen', 'willkommen1', 'changeme123',
]);

let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), SALT_ROUNDS);
  return dummyHash;
}

function gleich(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

async function ensureMigrated() {
  const existing = await dataStore.getAdminConfig();
  if (existing && existing.passwordHash) return;

  const passwort = ADMIN_PASSWORD || STANDARD_PASSWORT;
  const now = new Date().toISOString();
  await dataStore.saveAdminConfig({
    ...(existing || {}),
    createdAt: (existing && existing.createdAt) || now,
    username: ADMIN_USER,
    passwordHash: await bcrypt.hash(passwort, SALT_ROUNDS),
    passwordUpdatedAt: now,
    mustChange: true,
    usesDefaultPassword: passwort === STANDARD_PASSWORT,
  });
}

function benutzername(cfg) {
  return (cfg && cfg.username) || ADMIN_USER;
}

// Prueft Benutzername und Passwort in gleichbleibender Zeit. Liefert { ok, mustChange }.
async function verifyLogin(username, plainPassword) {
  const cfg = await dataStore.getAdminConfig();
  const hash = cfg && cfg.passwordHash ? cfg.passwordHash : await getDummyHash();
  const nameOk = gleich(String(username || '').trim(), benutzername(cfg));
  const pwOk = await bcrypt.compare(String(plainPassword || '').slice(0, 200), hash);
  const ok = !!(cfg && cfg.passwordHash && nameOk && pwOk);
  if (ok && bcrypt.getRounds(cfg.passwordHash) < SALT_ROUNDS) {
    await dataStore.saveAdminConfig({ ...cfg, passwordHash: await bcrypt.hash(plainPassword, SALT_ROUNDS) });
  }
  return { ok, mustChange: ok && !!cfg.mustChange };
}

async function verifyPassword(plainPassword) {
  const cfg = await dataStore.getAdminConfig();
  if (!cfg || !cfg.passwordHash || !plainPassword) return false;
  return bcrypt.compare(String(plainPassword).slice(0, 200), cfg.passwordHash);
}

// Gibt eine Fehlermeldung zurueck oder null, wenn das Passwort zulaessig ist.
function pruefeNeuesPasswort(neu, username) {
  const pw = String(neu || '');
  if (pw.length < MIN_LAENGE) return `Das neue Passwort muss mindestens ${MIN_LAENGE} Zeichen lang sein.`;
  if (Buffer.byteLength(pw) > MAX_LAENGE) return `Das neue Passwort darf höchstens ${MAX_LAENGE} Byte lang sein.`;
  const klein = pw.toLowerCase();
  if (klein === STANDARD_PASSWORT || HAEUFIGE.has(klein)) return 'Dieses Passwort ist zu leicht zu erraten.';
  if (username && klein.includes(String(username).toLowerCase()) && klein.length < MIN_LAENGE + 4) {
    return 'Das Passwort darf nicht aus dem Benutzernamen bestehen.';
  }
  if (new Set(pw).size < 5) return 'Das Passwort braucht mehr verschiedene Zeichen.';
  return null;
}

async function changePassword(newPassword) {
  const cfg = await dataStore.getAdminConfig();
  await dataStore.saveAdminConfig({
    ...(cfg || {}),
    passwordHash: await bcrypt.hash(newPassword, SALT_ROUNDS),
    passwordUpdatedAt: new Date().toISOString(),
    mustChange: false,
    usesDefaultPassword: false,
    migratedFromEnv: false,
  });
}

// Fuer die Anmeldeseite: nur true, solange der Wechsel offen ist UND das Standardpasswort gilt.
async function erstzugangAnzeigen() {
  const cfg = await dataStore.getAdminConfig();
  return !!(cfg && cfg.mustChange && cfg.usesDefaultPassword);
}

// Zeitstempel der letzten Passwortaenderung: Sitzungen mit altem Stand werden ungueltig
async function passwortStand() {
  const cfg = await dataStore.getAdminConfig();
  return (cfg && cfg.passwordUpdatedAt) || null;
}

async function mussWechseln() {
  const cfg = await dataStore.getAdminConfig();
  return !!(cfg && cfg.mustChange);
}

module.exports = {
  ensureMigrated, verifyLogin, verifyPassword, changePassword, pruefeNeuesPasswort,
  erstzugangAnzeigen, mussWechseln, passwortStand, benutzername, STANDARD_PASSWORT, MIN_LAENGE,
};
