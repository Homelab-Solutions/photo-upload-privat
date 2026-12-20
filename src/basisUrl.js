// Basis-URL fuer QR-Codes und Gast-Links. Die Einstellung aus der Oberflaeche liegt in
// data/admin-config.json (bleibt bei Container-Updates erhalten und gilt sofort);
// ohne Einstellung gilt BASE_URL aus der Umgebung.
const dataStore = require('./dataStore');
const config = require('./config');

// Liefert die bereinigte Adresse (nur http/https, ohne Zugangsdaten, Pfad, Abfrage) oder null
function pruefe(wert) {
  const text = String(wert || '').trim();
  if (!text || text.length > 200 || /[\u0000-\u001f\u007f\s]/.test(text)) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || !u.hostname) return null;
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
}

async function lese() {
  const cfg = (await dataStore.getAdminConfig()) || {};
  return pruefe(cfg.baseUrl) || config.BASE_URL;
}

async function speichere(wert) {
  const cfg = (await dataStore.getAdminConfig()) || {};
  await dataStore.saveAdminConfig({ ...cfg, baseUrl: wert });
}

module.exports = { pruefe, lese, speichere };
