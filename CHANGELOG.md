# Changelog

## 1.6.0 - 2026-12-30

- Neu: **Schutz gegen Suchläufe und Angriffe.** Aufrufe typischer Köderwege (`/.env`, `/wp-login.php` …), viele unbekannte Adressen oder viele falsche Anmeldungen bzw. Gast-Passwörter sperren die fremde Adresse zeitweise. Geräte im eigenen Netz werden nie gesperrt. Entsperren: Adresse in `entsperren.txt` im Datenordner schreiben oder neu starten. Die Grenzen sind für Feiern mit vielen Gästen hinter einem WLAN großzügig gewählt.
- Neu: Zeitlimits gegen hängende Verbindungen; Uploads dürfen jetzt länger als 5 Minuten dauern (bis 2 Stunden).

## 1.5.0 - 2026-12-25
- Neu: **Ruhe-Verschlüsselung** (AES-256-GCM): Fotos, Videos, Vorschaubilder und alle JSON-Daten (Events, Metadaten, Admin-Konfiguration) liegen verschlüsselt auf der Platte; Videos lassen sich weiter vor- und zurückspulen. Schlüssel unter `data/.data-key` oder per `DATA_KEY`. Bestand wird beim Start verschlüsselt. Beim Hochladen liegt die Datei kurz unverschlüsselt im Upload-Ordner, bis die Bildverarbeitung fertig ist.
- Neu: **Alles exportieren (verschlüsselt)** (Admin → Link): Einrichtung von Entschlüsselungsschlüssel und 12 Wiederherstellungs-Wörtern, ZIP mit AES-256 mit allen Veranstaltungen, Foto-Tabellen und den Original-Fotos; 2FA-Code wenn aktiv; Fehlversuche begrenzt, Eintrag im Audit-Log.
- Neu: dauerhafter Hinweis im Admin-Dashboard, solange die 2FA nicht eingerichtet ist.
- Offen: Fotos liegen unverschlüsselt auf dem Datenträger.

## 1.4.0 - 2026-12-20

- Sicherheit: Bilder, Downloads und Likes sind für Gäste nach Ende der Galerie-Zeit gesperrt (vorher nur die Galerieseite, direkte Links funktionierten weiter).
- Sicherheit: archivierte Events sind für Gäste geschlossen (kein Upload, keine Galerie); vorher hatte „archiviert“ keine Wirkung.
- Sicherheit: geändertes Event-Passwort meldet bisherige Gäste ab.
- Sicherheit: Videos werden am Dateiinhalt geprüft (MP4/MOV), nicht nur an der Endung.
- Sicherheit: Basis-URL wird streng geprüft (keine Steuerzeichen, keine Zugangsdaten) und nicht mehr in die `.env` geschrieben.
- Sicherheit: Sicherungs-Intervall auf 1–720 Stunden begrenzt (sehr große Werte lösten Sicherungen im Millisekundentakt aus); Sperre bei falschen Gast-Passwörtern lässt sich nicht mehr durch Fluten zurücksetzen. `.env.example`: `TRUST_PROXY=false`.
- Anmeldungen liegen jetzt unter `data/sitzungen/` statt im Arbeitsspeicher: „Angemeldet bleiben“ überlebt Neustarts und Updates, abgelaufene Sitzungen werden aufgeräumt.
- Basis-URL aus den Einstellungen gilt sofort (kein Neustart mehr) und bleibt bei Updates erhalten.
- 2FA: Wiederherstellungscodes lassen sich neu erzeugen, Anzahl der übrigen Codes wird angezeigt, Schlüssel gut lesbar in Vierergruppen.
- Neue Designs für Admin-Bereich und Anmeldung: Automatisch, Hell, Dunkel, Dunkelkammer, Salbei (Einstellungen → Darstellung); Serifen-Überschriften, ruhige Einblendung (aus bei reduzierter Bewegung).
- Gesamtsicherung mit Prüfen und Wiederherstellen: `node src/werkzeuge/sicherung.js erstellen|liste|wiederherstellen`. Automatische Event-Kopien: die letzten 5 bleiben.
- Schneller: Antworten werden komprimiert (gzip), Erstladung der Anmeldeseite mit Skripten und Stilen −69 %. Beispielbilder verkleinert.
- README neu geschrieben, neue Beispielbilder (Admin-Bereich, Designs, Telefon), App-Symbol als Favicon. Neue Tests (Gäste-Zugriff, Uploads, Sicherung, Kontrast).

## 1.3.1 - 2026-12-18

- Sicherheit: `archiver` auf Version 8 und `minimatch` per `overrides` auf 11 aktualisiert (behebt die Funde bei `glob`/`minimatch`); ZIP-Download unverändert getestet. Basis-Image jetzt Node 26 (aktuelle LTS).

## 1.3.0 - 2026-12-18

- Erstzugang **admin / admin** (oder `ADMIN_USER`/`ADMIN_PASSWORD`) mit erzwungenem Passwortwechsel bei der ersten Anmeldung; die Anmeldeseite zeigt den Zugang nur, solange er gilt. Anmeldung jetzt mit Benutzername und Passwort.
- Neue Passwortregeln (mind. 10 Zeichen, keine leicht zu erratenden Passwörter); bcrypt-Kosten erhöht; Passwortwechsel beendet andere Admin-Sitzungen.
- Neue Einstellungen unter „Sicherheit“: Dauer des Angemeldet-Bleibens (Sitzung/1/3/6/9/12 Monate), Admin-Bereich nur aus bestimmten Netzen, Anmeldung ohne Passwort aus einem Heimnetz, 2FA erzwingen.
- Sicherheit: Content-Security-Policy (keine Inline-Skripte mehr), weitere Schutz-Header, HSTS bei HTTPS, `no-store` im Admin-Bereich, Anmeldebegrenzung zählt nur Fehlversuche, Audit-Log `data/audit.log` (ohne Passwörter), strengere Prüfung aller Pfadbausteine, kleinere Formulargrenzen, `qs` aktualisiert.
- Galerie: Auswahlkreis auch auf hellen Bildern gut sichtbar, Werkzeugleiste ohne harte Fläche; Touch-Flächen mindestens 44 px.
- Beispielbilder neu erstellt (Beispieldaten, zwei neue Bilder: Erstzugang, Sicherheits-Einstellungen).
- Tests in `test/` (Erstzugang, Pflichtwechsel, Netzregeln, Anmeldebegrenzung, Sitzungsende).

## 1.2.0 - 2026-12-18

- Passwortfelder mit Auge-Symbol (anzeigen/verbergen).
- „Passwort vergessen?“: Hinweis auf der Anmeldeseite mit Anleitung zur Wiederherstellung auf dem Server, dazu ein Notfall-Werkzeug im Container.

## 1.1.0 - 2026-12-18

- Neu: Zwei-Faktor-Anmeldung (2FA) für den Admin-Zugang mit Authenticator-App (TOTP), QR-Code und einmaligen Wiederherstellungscodes. Notfall-Zurücksetzen: `node src/werkzeuge/2fa-zuruecksetzen.js` im Container.

## 1.0.2 - 2026-12-18

- Sicherheit: veraltete Abhängigkeiten aktualisiert, AES-GCM-Entschlüsselung mit fester Tag-Länge.

## 1.0.1 - 2026-12-16

- Support-Adresse info@mildenberger.ms in der README ergänzt.

## 1.0.0 - 2026-12-16

- Erste Veröffentlichung mit Container-Image und Unraid-Vorlage.
