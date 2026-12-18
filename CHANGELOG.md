# Changelog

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
