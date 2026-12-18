// Netzbereiche (IP/CIDR) fuer Zugriffsbeschraenkung und Anmelde-Ausnahme.
// Bewusst eng: keine Gesamtnetze (IPv4 mindestens /16, IPv6 mindestens /48).
const net = require('net');

const MAX_EINTRAEGE = 20;

function normalisiere(ip) {
  const s = String(ip || '').trim();
  const m = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return m ? m[1] : s;
}

function parseNetz(text) {
  const [adr, pre, rest] = String(text).trim().split('/');
  if (rest !== undefined) return null;
  const adresse = normalisiere(adr);
  const fam = net.isIP(adresse);
  if (!fam) return null;
  const max = fam === 4 ? 32 : 128;
  const bits = pre === undefined ? max : /^\d{1,3}$/.test(pre) ? parseInt(pre, 10) : NaN;
  if (!(bits >= 0 && bits <= max)) return null;
  if (bits < (fam === 4 ? 16 : 48)) return null;
  return { adresse, bits, fam, text: pre === undefined ? adresse : `${adresse}/${bits}` };
}

// Liefert { netze: [...], fehler: [...] } aus Freitext (Zeilen, Komma oder Leerzeichen getrennt)
function parseListe(text) {
  const teile = String(text || '').split(/[\s,;]+/).filter(Boolean);
  const netze = [];
  const fehler = [];
  if (teile.length > MAX_EINTRAEGE) fehler.push(`Höchstens ${MAX_EINTRAEGE} Einträge.`);
  for (const t of teile.slice(0, MAX_EINTRAEGE)) {
    const n = parseNetz(t);
    if (n) netze.push(n.text);
    else fehler.push(`„${t.slice(0, 60)}“ ist kein gültiger Eintrag (IP oder Netz wie 192.168.1.0/24; nicht größer als /16).`);
  }
  return { netze: [...new Set(netze)], fehler };
}

function passt(ip, liste) {
  const adresse = normalisiere(ip);
  const fam = net.isIP(adresse);
  if (!fam || !Array.isArray(liste) || !liste.length) return false;
  const bl = new net.BlockList();
  for (const eintrag of liste) {
    const n = parseNetz(eintrag);
    if (!n) continue;
    if (n.bits === (n.fam === 4 ? 32 : 128)) bl.addAddress(n.adresse, n.fam === 4 ? 'ipv4' : 'ipv6');
    else bl.addSubnet(n.adresse, n.bits, n.fam === 4 ? 'ipv4' : 'ipv6');
  }
  return bl.check(adresse, fam === 4 ? 'ipv4' : 'ipv6');
}

// Weitergeleitete Adressen sind nur vertrauenswuerdig, wenn TRUST_PROXY gesetzt ist.
function hatProxyKopf(req) {
  const h = req.headers || {};
  return !!(h['x-forwarded-for'] || h.forwarded || h['x-real-ip']);
}

module.exports = { normalisiere, parseNetz, parseListe, passt, hatProxyKopf };
