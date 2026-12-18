// Notfall: schaltet 2FA des Admin-Zugangs aus (z. B. Telefon und Wiederherstellungscodes verloren).
// Aufruf im Container:  docker exec -it <Containername> node src/werkzeuge/2fa-zuruecksetzen.js
require('../zweiFaktor').ausschalten().then(() => { console.log('2FA ist ausgeschaltet. Bitte nach der Anmeldung neu einrichten.'); }).catch((e) => { console.error(e.message); process.exit(1); });
