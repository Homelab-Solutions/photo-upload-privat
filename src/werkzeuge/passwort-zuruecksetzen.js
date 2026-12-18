// Notfall: setzt das Admin-Passwort neu (z. B. vergessen).
// Aufruf im Container:  docker exec -it <Containername> node src/werkzeuge/passwort-zuruecksetzen.js "<neues Passwort>"
// Danach werden alle bestehenden Admin-Sitzungen ungueltig.
const adminAuth = require('../adminAuth');
const dataStore = require('../dataStore');
const { audit } = require('../audit');

(async () => {
  const neu = String(process.argv[2] || '');
  const cfg = await dataStore.getAdminConfig();
  const fehler = adminAuth.pruefeNeuesPasswort(neu, adminAuth.benutzername(cfg));
  if (fehler) { console.error(fehler); process.exit(1); }
  await adminAuth.changePassword(neu);
  audit('passwort-notfall-zurueckgesetzt', null);
  console.log('Admin-Passwort wurde neu gesetzt. Bestehende Sitzungen sind ungueltig.');
})().catch((e) => { console.error(e.message); process.exit(1); });
