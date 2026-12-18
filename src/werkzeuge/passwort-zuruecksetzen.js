// Notfall: setzt das Admin-Passwort neu (z. B. vergessen).
// Aufruf im Container:  docker exec -it <Containername> node src/werkzeuge/passwort-zuruecksetzen.js "<neues Passwort>"
const { changePassword } = require('../adminAuth');
const neu = String(process.argv[2] || '');
if (neu.length < 8) { console.error('Das neue Passwort braucht mindestens 8 Zeichen.'); process.exit(1); }
changePassword(neu).then(() => { console.log('Admin-Passwort wurde neu gesetzt.'); }).catch((e) => { console.error(e.message); process.exit(1); });
