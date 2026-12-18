# EventSnap

Moderne, responsive Web-App zum Sammeln und Teilen von Gaeste-Fotos bei Feiern
(Hochzeit, Geburtstag, Firmenevent, ...). Multi-Event-faehig, JSON-basiert
(keine SQL-Datenbank), Docker-deploybar.

![Galerie](docs/screenshots/01-galerie.png)

## Features

- Admin-Dashboard: Events anlegen/bearbeiten/loeschen, QR-Code + Link pro Event
- Globale Admin-Einstellungen (`/admin/einstellungen`): Basis-URL/Domain aendern
  (Hinweis auf noetigen manuellen Neustart) sowie Admin-Passwort aendern (wirkt
  sofort, kein Neustart noetig)
- 8 Design-Templates, pro Event waehlbar: Elegante Hochzeit, Froehliche
  Geburtstagsparty, Firmenevent, Modern & Minimalistisch, Rustikales Fest,
  Bunte Party, Bordeaux & Gold, Petrol & Koralle
- Gast-Zugang per Link/QR-Code + Einmalpasswort, danach Namenserfassung (Session/Cookie)
- Foto-/Video-Upload (Mehrfachauswahl, Drag&Drop, Fortschrittsbalken), serverseitige
  Komprimierung + Thumbnail-Erstellung (sharp)
- Foto-Moderation gruppiert nach Gast, Freigeben/Ablehnen/Loeschen (einzeln oder in Bulk)
- Gaeste-Galerie mit Like-Funktion (ein Like pro Gast, umschaltbar), Grossansicht mit Pfeil-/Wischnavigation, Einzel-/Mehrfach-/Gesamt-Download als ZIP
- Anonymitaets-Schalter (Uploader-Namen anzeigen oder verbergen)
- Upload- und Sichtbarkeits-Zeitfenster unabhaengig voneinander konfigurierbar
- Optionales automatisches Backup pro Event (konfigurierbares Intervall)

## Screenshots

| Ansicht | Beschreibung |
|---|---|
| ![Galerie](docs/screenshots/01-galerie.png) | Galerie eines Events (Beispieldaten) im Design „Elegante Hochzeit“: freigegebene Fotos mit Uploader-Namen, Likes, Auswahl und Download. |
| ![Events](docs/screenshots/02-admin-events.png) | Admin-Übersicht: mehrere Events mit Design, Uploads, Freigaben, Gästen und Speicherbedarf. |
| ![Event mit QR-Code](docs/screenshots/03-admin-event-qr.png) | Event bearbeiten: Gast-Link, QR-Code, Statistik, ZIP-Download, Sicherung und Einstellungen. |
| ![Moderation](docs/screenshots/04-admin-moderation.png) | Moderation: Uploads nach Gast gruppiert, Filter nach Status, Freigeben, Ablehnen, Löschen. |
| ![Gast-Ansichten mobil](docs/screenshots/05-gast-mobil.png) | Gast auf dem Handy: Event-Passwort, Auswahl „Hochladen“ oder „Galerie“, Upload-Seite, Galerie. |
| ![Galerie Geburtstag](docs/screenshots/06-galerie-geburtstag.png) | Galerie im Design „Fröhliche Geburtstagsparty“. |
| ![Erstzugang](docs/screenshots/07-erstzugang.png) | Anmeldung: beim ersten Start gilt der Erstzugang admin/admin, danach muss ein eigenes Passwort gesetzt werden. |
| ![Sicherheit](docs/screenshots/08-admin-sicherheit.png) | Einstellungen: Passwort, Sicherheit (Cookie-Dauer, Netze, 2FA-Pflicht) und Zwei-Faktor-Anmeldung. |

Die Screenshots zeigen eine eigens angelegte Demo-Instanz mit erfundenen Events und Gästen. Die Bilder in den Galerien sind selbst erzeugte Grafiken (per Skript gezeichnet: Ballons, Torten, Lichterketten, Landschaften), keine Fotos und keine Personen. Fremde Logos kommen nicht vor.

## Bedienung

1. Unter `/admin` mit dem Admin-Passwort anmelden.
2. **Neues Event**: Name, Design-Template und Einmalpasswort für Gäste festlegen, optional Zeitfenster und Backup.
3. Auf der Event-Seite Link oder QR-Code an die Gäste geben.
4. Gäste öffnen den Link, geben ihren Namen an, wählen **Fotos hochladen** und senden ihre Dateien.
5. Unter **Fotos moderieren** Uploads auswählen und **Freigeben**, **Ablehnen** oder **Löschen**.
6. Freigegebene Fotos erscheinen in der Galerie; Gäste liken und laden herunter. Admin: **Alle Fotos als ZIP**.

## Fehlersuche

- QR-Code zeigt falsche Adresse: `BASE_URL` unter Einstellungen setzen und `docker compose restart` ausführen.
- Gäste sehen keine Fotos: Uploads müssen erst freigegeben werden; Sichtbarkeits-Zeitfenster des Events prüfen.
- Upload wird abgelehnt: erlaubte Formate JPG, PNG, HEIC, WEBP, MP4, MOV und Größenlimits (`MAX_UPLOAD_SIZE_IMAGE/VIDEO`) beachten.
- Hinter einem Reverse Proxy: `TRUST_PROXY=true` setzen.

## Architektur

Sämtliche Datenzugriffe (Events, Fotos, Metadaten, Likes, globale
Admin-Konfiguration, `.env`-Werte wie `BASE_URL`) laufen ausschliesslich ueber
`src/dataStore.js`. Routen und Views greifen nie direkt auf das Dateisystem zu,
sondern nur ueber die dort exportierten Funktionen (`getEvent`, `addPhoto`,
`updatePhotoStatus`, `getPhotosByEvent`, `getAdminConfig`, `setEnvValue`, ...).
Dadurch kann das Speicher-Backend spaeter (z.B. gegen eine SQL-Datenbank)
ausgetauscht werden, ohne Routen/Views anzufassen. Aktuell: reine JSON-Dateien
pro Event unter `data/events/{id}/`. Die Passwort-Hashing-Logik selbst liegt in
`src/adminAuth.js`, das ausschliesslich ueber `dataStore.js` persistiert.

```
data/
  admin-config.json     Globale Admin-Konfiguration (u.a. gehashtes Admin-Passwort)
  events/{event-id}/
    config.json        Event-Settings
    metadata.json       Foto-Metadaten (Uploader, Zeitstempel, Status, Likes)
    uploads/{guest-folder}/original/   Originaldateien (komprimiert)
    uploads/{guest-folder}/thumbs/     Thumbnails
  backups/{event-id}_{timestamp}/      Backups (optional, siehe unten)
```

Das Admin-Passwort wird ausschliesslich in `data/admin-config.json` verwaltet
(bcrypt-Hash, ueber `src/adminAuth.js` + `src/dataStore.js`). Beim allerersten Start
entsteht der Erstzugang (siehe Abschnitt "Erste Anmeldung").

## Setup (lokal ohne Docker)

```bash
npm install
cp .env.example .env   # Werte anpassen, siehe unten
npm start
```

Die App lauscht danach auf `0.0.0.0:$PORT` (Standard 3005).

## Setup (Docker)

```bash
cp .env.example .env   # Werte anpassen
docker compose up -d --build
```

Volume `./data` wird nach `/app/data` gemountet und enthaelt alle Events, Fotos
und Backups persistent.

## Umgebungsvariablen (.env)

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `ADMIN_USER` | nein (`admin`) | Benutzername des Admins, wird nur beim allerersten Start gelesen. |
| `ADMIN_PASSWORD` | nein | Startpasswort, wird **nur beim allerersten Start** gelesen. Leer = Standard `admin`. In beiden Faellen muss das Passwort bei der ersten Anmeldung geaendert werden. Danach wird der Wert ignoriert. |
| `SESSION_SECRET` | empfohlen | Geheimnis zum Signieren der Session-Cookies |
| `PORT` | nein (3005) | Port, auf dem die App lauscht |
| `BASE_URL` | ja fuer QR-Codes | Oeffentliche URL der App (z.B. `https://fotos.example.com`), wird zur Generierung der QR-Codes/Gast-Links verwendet. Aenderbar ueber `/admin/einstellungen`; erfordert danach einen manuellen Container-Neustart (`docker compose restart`), damit neue QR-Codes die neue Domain verwenden. |
| `MAX_UPLOAD_SIZE_IMAGE` | nein (20) | Max. Bildgroesse in MB |
| `MAX_UPLOAD_SIZE_VIDEO` | nein (100) | Max. Videogroesse in MB |
| `TRUST_PROXY` | nein | Auf `true` setzen, wenn die App hinter einem Reverse Proxy laeuft |

Zugangsdaten stehen ausschliesslich in `.env` (nie in `docker-compose.yml` oder
im Quellcode); `.env` ist in `.gitignore` ausgeschlossen. Das Admin-Passwort
selbst liegt nach der Erstmigration nicht mehr in `.env`, sondern gehasht in
`data/admin-config.json` (ebenfalls nicht in Git, da `data/` in `.gitignore`
steht).

## Erste Anmeldung

Ohne `ADMIN_PASSWORD` gilt beim ersten Start der Zugang **admin / admin**. Die
Anmeldeseite zeigt ihn an, solange er gilt. Nach der Anmeldung ist nur die Seite
„Eigenes Passwort festlegen“ erreichbar (serverseitig erzwungen). Ein selbst
gewaehltes Passwort wird nie angezeigt.

**Sicherheitshinweis:** Bis zur ersten Anmeldung kennt jeder diesen Zugang. Gleich
nach der Installation anmelden oder vorher `ADMIN_PASSWORD` setzen; die App
nicht ins Internet freigeben, bevor das Passwort geaendert ist.

## Betrieb im Internet

- **HTTPS** ueber einen Reverse Proxy (z. B. Nginx Proxy Manager) und `TRUST_PROXY=true`,
  `BASE_URL` mit `https://`. Nur dann sind Client-Adresse, Secure-Cookie und HSTS korrekt.
- Der App-Port (3005) sollte nur fuer den Proxy erreichbar sein, nicht direkt aus dem Internet.
- **2FA** fuer den Admin einrichten und bei Bedarf erzwingen (Einstellungen → Sicherheit).
- Optional den Admin-Bereich auf das eigene Netz oder VPN begrenzen
  (Einstellungen → „Admin-Bereich nur aus diesen Netzen“). Die Gaeste-Seiten bleiben erreichbar.
- Anmeldung ohne Passwort aus einem Netz nur fuer ein vertrauenswuerdiges Heimnetz
  und nur mit `TRUST_PROXY=true` hinter einem Proxy, der den Port nicht nach aussen oeffnet.
- Anmeldeversuche sind begrenzt (10 Fehlversuche je 15 Minuten und Adresse);
  Anmeldungen, Fehlversuche und Sicherheitsaenderungen stehen (ohne Passwoerter) in `data/audit.log`.
- Sicherheits-Header inkl. Content-Security-Policy (nur eigene Skripte) sind gesetzt.
- Sitzungen liegen im Arbeitsspeicher: nach einem Neustart muessen sich alle neu anmelden.

## Tests

`node --test test/auth.test.js` startet eine eigene Instanz mit temporaerem Datenordner
(nie die echten Daten) und prueft Erstzugang, Pflichtwechsel, Netzregeln und Anmeldebegrenzung.

## Admin-Passwort & Domain aendern

Im Admin-Bereich unter **Einstellungen** (`/admin/einstellungen`, Menuepunkt im
Dashboard):

- **Admin-Passwort aendern**: aktuelles Passwort bestaetigen, neues Passwort
  (mind. 10 Zeichen, nicht leicht zu erraten) zweimal eingeben. Wird sofort
  wirksam, kein Neustart noetig; alle anderen offenen Admin-Sitzungen werden
  beendet.
- **Sicherheit**: Dauer des Angemeldet-Bleibens (nur Sitzung, 1/3/6/9/12 Monate),
  Admin-Bereich nur aus bestimmten Netzen, Admin-Bereich ohne Anmeldung aus einem
  vertrauenswuerdigen Heimnetz, 2FA erzwingen. Jede Aenderung verlangt das
  aktuelle Passwort.
- **Basis-URL/Domain aendern**: Wert wird in die `.env` geschrieben (bestehende
  andere Variablen bleiben erhalten). Danach erscheint ein Hinweis, dass ein
  manueller Container-Neustart (`docker compose restart`) noetig ist, damit
  neu erzeugte QR-Codes/Gast-Links die neue Domain verwenden. Es erfolgt
  **kein** automatischer Neustart.

## Betrieb hinter Reverse Proxy

Die App aktiviert bei `TRUST_PROXY=true` intern `app.set('trust proxy', 1)`,
damit Express Client-IP und Protokoll (`X-Forwarded-*`) korrekt auswertet.
Empfohlener Betrieb: eigene Subdomain im Nginx Proxy Manager (oder aehnlich)
mit HTTPS-Terminierung am Proxy, Weiterleitung an `http://<host>:3005`. Setze
`BASE_URL` auf die oeffentliche HTTPS-Adresse, damit generierte QR-Codes und
Gast-Links korrekt sind.

## Backups

Pro Event im Admin-Bereich aktivierbar ("Automatisches Backup aktivieren" +
Intervall in Stunden). Ein Backup kopiert `data/events/{id}` komplett nach
`data/backups/{id}_{timestamp}`. Zusaetzlich kann jederzeit manuell im
Event-Bearbeiten-Dialog ueber "Jetzt sichern" ein Backup ausgeloest werden.
Backups werden nicht automatisch geloescht/rotiert – bei Bedarf manuell im
`data/backups/`-Ordner aufraeumen.

## Sicherheit

- Datei-Uploads werden per Dateiendung auf jpg/jpeg/png/heic/heif/webp/mp4/mov
  geprueft, Groessenlimits gelten separat fuer Bilder und Videos.
- Login-Endpunkte (Admin + Gast-Event-Passwort) sind rate-limitiert.
- Gaeste-Namen werden vor Anzeige/Verwendung als Ordnername bereinigt.
- Alle zustandsaendernden Formulare sind per Session-CSRF-Token geschuetzt.
- Event-, Foto- und Gast-IDs aus der URL werden vor jeder Dateioperation geprueft
  (UUID bzw. `[a-z0-9-]`), damit keine Pfade wie `..` in Dateizugriffe gelangen.
- Fehlt `SESSION_SECRET` (oder ist ein Platzhalter), erzeugt die App einmalig ein
  Zufallsgeheimnis unter `data/.session-secret` statt eines festen Standardwerts.
- Admin-Login erneuert die Session-ID; Passwortversuche per Link (`?pwd=`) sind
  begrenzt und werden zeitkonstant verglichen; Sicherheits-Header
  (`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`), Cookie `secure` automatisch bei HTTPS.
- Bilder, die nicht verarbeitet werden koennen (z.B. HEIC ohne Decoder), werden mit
  Hinweis abgelehnt statt unbrauchbar gespeichert. Das Upload-Formular bietet kein
  HEIC an, damit iPhones automatisch JPG senden.
- `GET /healthz` liefert `{"status":"ok"}` (Docker-HEALTHCHECK).

## Download

Über **Code → Download ZIP** oder unter **Releases** auf GitHub.

## Lizenz

MIT-Lizenz, siehe die Datei `LICENSE` im Projekt.

---

## English summary

EventSnap collects guest photos at events: share a QR code, guests upload from their phones, you moderate, everyone browses the gallery. JSON-based (no SQL database), runs with `docker compose up -d --build` (port 3005).

## Container-Image und Unraid

Image: `ghcr.io/homelab-solutions/photo-upload-privat`, Daten unter `/app/data`, Unraid-Vorlage: `templates/photo-upload-privat.xml`.
Erstzugang beim ersten Start: **admin / admin** (Passwortwechsel wird erzwungen; alternativ `ADMIN_PASSWORD` setzen). `BASE_URL` muss die Adresse für die Gäste sein.

**Start:** Container mit Port 3005 (Weboberfläche) und dem Datenordner `/app/data` anlegen. Der Container passt die Besitzer des Datenordners an `PUID`/`PGID` an (Standard 99:100) und läuft danach als diese Benutzer-ID.

**Update:** Neues Image ziehen und den Container neu anlegen (Unraid: „Update“ am Container). Die Daten im Datenordner bleiben erhalten.

**Backup:** Den Datenordner `/app/data` (Unraid: `appdata/photo-upload-privat`) bei gestopptem Container kopieren. Er enthält Fotos, Videos, Events und die Admin-Konfiguration.

**Restore:** Container stoppen, den gesicherten Datenordner zurückkopieren, Container starten.

**Zurückrollen:** Im Feld „Repository“ statt `:latest` die letzte bekannte Version angeben, z. B. `ghcr.io/homelab-solutions/photo-upload-privat:v1.0.0`. Jede Veröffentlichung hat einen Versions-Tag `vX.Y.Z`.

## Support

E-Mail: info@mildenberger.ms

## Zwei-Faktor-Anmeldung (2FA)

Jedes Konto kann 2FA mit einer Authenticator-App (TOTP, z. B. Aegis, Google oder Microsoft Authenticator) einschalten: in den Einstellungen bzw. im Konto „2FA einrichten“, QR-Code scannen, Code bestätigen. Dabei werden einmalig acht Wiederherstellungscodes angezeigt (jeder gilt einmal, bitte notieren). Notfall (Telefon und Wiederherstellungscodes verloren): im Container `node src/werkzeuge/2fa-zuruecksetzen.js` ausführen.
