# EventSnap

Gäste-Fotos bei Feiern einsammeln: Du legst ein Event an und teilst einen QR-Code. Die Gäste laden Fotos und Videos vom Handy hoch, du gibst sie frei, alle sehen sie in einer gemeinsamen Galerie. Läuft auf dem eigenen Server, ohne SQL-Datenbank (JSON-Dateien), als Docker-Container.

![EventSnap](docs/screenshots/titelbild-photo_upload_privat.png)
## Funktionen

- **Events** mit QR-Code und Link samt Einmalpasswort; Zeitfenster für Upload und Galerie; Event archivieren (dann für Gäste geschlossen).
- **Upload** vom Handy: Mehrfachauswahl, Fortschrittsbalken, Bilder werden verkleinert und mit Vorschaubild gespeichert. Erlaubt: JPG, PNG, HEIC, WEBP, MP4, MOV (Videos werden am Dateiinhalt geprüft).
- **Moderation** nach Gast gruppiert: freigeben, ablehnen, löschen, einzeln oder mehrere.
- **Galerie** für Gäste: Likes (eins pro Gast), Großansicht mit Wischen, Download einzeln, Auswahl oder alles als ZIP. Uploader-Namen ein- oder ausblendbar.
- **8 Event-Designs** für die Gäste-Seiten (Hochzeit, Geburtstag, Firmenevent, …).
- **5 Designs für den Admin-Bereich:** Automatisch, Hell, Dunkel, Dunkelkammer, Salbei (Einstellungen → Darstellung).
- **Sicherheit:** Erstzugang admin/admin mit Pflichtwechsel, 2FA (QR-Code, Schlüssel als Text, Wiederherstellungscodes), Netz-Regeln, einstellbares Angemeldet-Bleiben, Anmeldebegrenzung, Audit-Log.
- **Sicherung:** automatische Kopien je Event (die letzten 5 bleiben) und Gesamtsicherung mit Wiederherstellen per Befehl.

## Schnellstart

```bash
cp .env.example .env          # Werte anpassen, siehe unten
docker compose up -d --build
```

Dann `http://<server>:3005/admin` öffnen und mit **admin / admin** anmelden. Danach muss sofort ein eigenes Passwort gesetzt werden. Die Anmeldeseite zeigt den Erstzugang nur, solange er gilt. Die App erst ins Internet freigeben, wenn das Passwort geändert ist.

Ohne Docker: `npm ci && npm start` (Node.js 22.12 oder neuer).

## Bedienung

1. **Neues Event**: Name, Design und Einmalpasswort für Gäste, optional Zeitfenster und automatische Sicherung.
2. Auf der Event-Seite Link oder QR-Code an die Gäste geben.
3. Gäste öffnen den Link, geben ihren Namen an und laden hoch.
4. Unter **Fotos moderieren** freigeben. Freigegebene Fotos erscheinen in der Galerie.

Wird das Event-Passwort geändert, müssen sich Gäste neu anmelden. Nach dem Ende der Galerie-Zeit oder bei archivierten Events sind Galerie, Bilder und Downloads für Gäste gesperrt.

## Einstellungen

**In der Oberfläche** (`/admin/einstellungen`): Darstellung, Basis-URL für QR-Codes (gilt sofort, gespeichert unter `data/`), Admin-Passwort, Sicherheit (Angemeldet bleiben: nur Sitzung oder 1/3/6/9/12 Monate; Admin-Bereich nur aus bestimmten Netzen; Anmeldung ohne Passwort aus einem Heimnetz; 2FA erzwingen), Zwei-Faktor-Anmeldung.

**Umgebungsvariablen** (`.env`):

| Variable | Standard | Bedeutung |
|---|---|---|
| `ADMIN_USER` | `admin` | Benutzername, nur beim allerersten Start gelesen |
| `ADMIN_PASSWORD` | leer | Startpasswort, nur beim allerersten Start; leer = `admin`. Wechsel wird immer erzwungen |
| `SESSION_SECRET` | zufällig | Geheimnis für Cookies und 2FA-Verschlüsselung; leer = wird einmalig unter `data/.session-secret` erzeugt |
| `BASE_URL` | `http://localhost:3005` | Adresse für die Gäste (QR-Code); die Einstellung in der Oberfläche hat Vorrang |
| `PORT` | `3005` | Port der App |
| `TRUST_PROXY` | `false` | `true` nur hinter einem Reverse Proxy |
| `MAX_UPLOAD_SIZE_IMAGE` / `MAX_UPLOAD_SIZE_VIDEO` | `20` / `100` | Höchstgröße in MB |
| `PUID` / `PGID` | `99` / `100` | Benutzer-/Gruppen-ID im Container |

## Betrieb als Container

Image `ghcr.io/homelab-solutions/photo-upload-privat`, Port 3005, Daten unter `/app/data`, Unraid-Vorlage `templates/photo-upload-privat.xml`. Der Container passt die Besitzer des Datenordners an `PUID`/`PGID` an und läuft nie als root.

- **Update:** neues Image ziehen und Container neu anlegen (Unraid: „Update“). Daten und Anmeldungen bleiben erhalten.
- **Zurückrollen:** statt `:latest` eine Version angeben, z. B. `…/photo-upload-privat:v1.3.1`.
- **Sicherung erstellen:** `docker exec <Container> node src/werkzeuge/sicherung.js erstellen` legt `data/sicherungen/eventsnap-<Zeit>.tar.gz` an (Events, Fotos, Einstellungen, 2FA, Audit-Log). Diese Datei zusätzlich außerhalb des Servers aufbewahren. Alternativ den ganzen Datenordner bei gestopptem Container kopieren.
- **Wiederherstellen:** `docker exec <Container> node src/werkzeuge/sicherung.js wiederherstellen eventsnap-<Zeit>.tar.gz`, danach `docker restart <Container>`. Das Archiv wird vorher geprüft; der bisherige Stand bleibt unter `data/sicherungen/vorher-<Zeit>/`.
- **Liste:** `… sicherung.js liste`.

**Hinter einem Reverse Proxy (empfohlen fürs Internet):** HTTPS am Proxy, `TRUST_PROXY=true`, Basis-URL mit `https://`. Den Port 3005 nicht direkt ins Internet öffnen. 2FA einrichten und den Admin-Bereich bei Bedarf auf das eigene Netz begrenzen.

**Schutz gegen Suchläufe:** Köderwege, viele unbekannte Adressen oder falsche Anmeldungen sperren fremde Adressen zeitweise; das eigene Netz wird nie gesperrt. Entsperren: Adresse in `data/entsperren.txt` schreiben oder neu starten. Hinter einem eigenen Proxy wird die Adresse aus `X-Forwarded-For` übernommen (abschalten: `HINTER_PROXY=0`).

## Notfall

- **Passwort vergessen:** `docker exec -it <Container> node src/werkzeuge/passwort-zuruecksetzen.js "<neues Passwort>"`
- **2FA-Gerät und Wiederherstellungscodes verloren:** `docker exec <Container> node src/werkzeuge/2fa-zuruecksetzen.js`

Es gibt bewusst keinen E-Mail-Versand und keine Registrierung: EventSnap hat genau ein Admin-Konto, Gäste kommen nur über den Event-Link.

## Bilder

| Ansicht | Beschreibung |
|---|---|
| ![Galerie](docs/screenshots/01-galerie.png) | Galerie im Design „Elegante Hochzeit“ |
| ![Events](docs/screenshots/02-admin-events.png) | Admin-Übersicht der Events |
| ![Event mit QR-Code](docs/screenshots/03-admin-event-qr.png) | Event bearbeiten: Gast-Link, QR-Code, Zeitfenster, Sicherung |
| ![Moderation](docs/screenshots/04-admin-moderation.png) | Moderation nach Gast gruppiert |
| ![Gast mobil](docs/screenshots/05-gast-mobil.png) | Gast auf dem Handy: Passwort, Auswahl, Upload, Galerie |
| ![Galerie Geburtstag](docs/screenshots/06-galerie-geburtstag.png) | Galerie im Design „Fröhliche Geburtstagsparty“ |
| ![Erstzugang](docs/screenshots/07-erstzugang.png) | Anmeldung mit Erstzugang |
| ![Einstellungen](docs/screenshots/08-admin-sicherheit.png) | Einstellungen: Darstellung, Basis-URL, Passwort, Sicherheit, 2FA |
| ![Dunkel](docs/screenshots/09-admin-dunkel.png) | Admin-Übersicht im Design „Dunkel“ |
| ![Telefon](docs/screenshots/10-admin-telefon-dunkel.png) | Moderation auf dem Telefon |
| ![Dunkelkammer](docs/screenshots/11-admin-dunkelkammer.png) | Moderation im Design „Dunkelkammer“ |

Alle Bilder stammen aus einer Demo-Instanz mit erfundenen Events und Gästen; die „Fotos“ sind per Skript gezeichnete Grafiken, keine Personen.

## Entwicklung

`node --test test/*.test.js` startet eigene Instanzen mit temporärem Datenordner (nie die echten Daten) und prüft Anmeldung, 2FA, Gäste-Zugriff, Uploads, Sicherung und Kontraste. Datenzugriffe laufen nur über `src/dataStore.js`.

## Support und Lizenz

E-Mail: info@mildenberger.ms · MIT-Lizenz, siehe `LICENSE`.

---

**English:** EventSnap collects guest photos at events: share a QR code, guests upload from their phones, you approve, everyone browses the gallery. No SQL database, runs with `docker compose up -d --build` on port 3005. First login `admin`/`admin`, a new password is enforced.
