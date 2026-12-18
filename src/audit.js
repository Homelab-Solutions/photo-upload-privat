// Einfaches Audit-Log (JSON je Zeile) unter data/audit.log. Enthaelt nie Passwoerter, Codes oder Tokens.
const fs = require('fs');
const { AUDIT_LOG_PATH } = require('./config');

const MAX_BYTES = 2 * 1024 * 1024;

function audit(event, req, detail = {}) {
  try {
    const ip = req ? String(req.ip || '').replace(/^::ffff:/, '') : undefined;
    const zeile = JSON.stringify({ t: new Date().toISOString(), e: event, ip, ...detail });
    try {
      if (fs.statSync(AUDIT_LOG_PATH).size > MAX_BYTES) fs.renameSync(AUDIT_LOG_PATH, `${AUDIT_LOG_PATH}.1`);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    fs.appendFileSync(AUDIT_LOG_PATH, `${zeile}\n`, { mode: 0o600 });
  } catch (err) {
    console.error('Audit-Log nicht schreibbar:', err.message);
  }
}

module.exports = { audit };
