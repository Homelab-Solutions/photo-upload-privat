// Sicherheitseinstellungen des Admins (data/admin-config.json, Schluessel "sicherheit").
// Konservative Standardwerte: Anmeldung nur fuer die Sitzung, keine Netzlisten, 2FA optional.
const dataStore = require('./dataStore');

const SESSION_TAGE = [0, 30, 90, 180, 270, 365];
const STANDARD = { sessionDays: 0, loginNetze: [], adminNetze: [], tfaPflicht: false };

async function lese() {
  const cfg = (await dataStore.getAdminConfig()) || {};
  const s = cfg.sicherheit || {};
  return {
    sessionDays: SESSION_TAGE.includes(s.sessionDays) ? s.sessionDays : STANDARD.sessionDays,
    loginNetze: Array.isArray(s.loginNetze) ? s.loginNetze : [],
    adminNetze: Array.isArray(s.adminNetze) ? s.adminNetze : [],
    tfaPflicht: s.tfaPflicht === true,
  };
}

async function speichere(neu) {
  const cfg = (await dataStore.getAdminConfig()) || {};
  await dataStore.saveAdminConfig({ ...cfg, sicherheit: { ...(cfg.sicherheit || {}), ...neu } });
}

module.exports = { lese, speichere, SESSION_TAGE };
