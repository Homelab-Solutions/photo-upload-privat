// 2FA (TOTP) für den Admin-Zugang. Geheimnis verschlüsselt in data/admin-config.json, Wiederherstellungscodes nur als Hash.
const crypto = require('crypto');
const dataStore = require('./dataStore');
const config = require('./config');
const totp = require('./utils/totp');

const key = () => crypto.createHash('sha256').update(String(config.SESSION_SECRET) + 'totp-v1').digest();

function enc(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join(':');
}

function dec(payload) {
  const [iv, tag, data] = String(payload || '').split(':').map((x) => Buffer.from(x || '', 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

async function lese() {
  const cfg = (await dataStore.getAdminConfig()) || {};
  return { cfg, t: cfg.totp || null };
}

async function istAktiv() {
  const { t } = await lese();
  return !!(t && t.on);
}

// Prüft Authenticator- oder Wiederherstellungscode und merkt sich den Verbrauch
async function pruefe(eingabe) {
  const { cfg, t } = await lese();
  if (!t || !t.on) return false;
  const text = String(eingabe || '').trim();
  let geheimnis = null;
  try { geheimnis = dec(t.secretEnc); } catch { return false; }
  const z = totp.pruefeCode(geheimnis, text, t.counter || 0);
  if (z !== null) {
    await dataStore.saveAdminConfig({ ...cfg, totp: { ...t, counter: z } });
    return true;
  }
  const rest = totp.verbrauche(t.recovery || [], text);
  if (rest) {
    await dataStore.saveAdminConfig({ ...cfg, totp: { ...t, recovery: rest } });
    return true;
  }
  return false;
}

async function aktiviere(geheimnis, code) {
  const z = totp.pruefeCode(geheimnis, code);
  if (z === null) return null;
  const { cfg } = await lese();
  const r = totp.neueWiederherstellungscodes();
  await dataStore.saveAdminConfig({ ...cfg, totp: { on: true, secretEnc: enc(geheimnis), counter: z, recovery: r.hashes } });
  return r.klar;
}

// Neue Wiederherstellungscodes (alte werden ungueltig); Rueckgabe: Klartext-Codes
async function neueCodes() {
  const { cfg, t } = await lese();
  if (!t || !t.on) return null;
  const r = totp.neueWiederherstellungscodes();
  await dataStore.saveAdminConfig({ ...cfg, totp: { ...t, recovery: r.hashes } });
  return r.klar;
}

async function restCodes() {
  const { t } = await lese();
  return t && t.on ? (t.recovery || []).length : 0;
}

async function ausschalten() {
  const { cfg } = await lese();
  const { totp: _weg, ...rest } = cfg;
  await dataStore.saveAdminConfig(rest);
}

module.exports = { istAktiv, pruefe, aktiviere, ausschalten, neueCodes, restCodes, totp };
