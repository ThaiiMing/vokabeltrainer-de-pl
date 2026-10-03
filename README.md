# Vokabeltrainer Deutsch ↔ Polnisch

Eine Web-App (PWA) zum Lernen von 1000 deutschen Grundwörtern (Niveau A1) mit polnischer Übersetzung – gemacht für das iPhone, funktioniert auch offline.

**Installation auf dem iPhone:** Seite in Safari öffnen → Teilen-Symbol → „Zum Home-Bildschirm“.

## Funktionen
- Kategorien nach Anfangsbuchstaben, Lernen als Karteikarte oder durch Schreiben, Tests pro Kategorie
- Abfrage Deutsch → Polnisch, Polnisch → Deutsch oder gemischt
- Wiederholung nach dem Leitner-System, schwierige Wörter markieren (★) und öfter üben
- Großzügige Antwortprüfung (Artikel, Synonyme, Sonderzeichen, Tippfehler) – Fehlbewertungen lassen sich korrigieren
- Vorlesen (iOS-Sprachausgabe), Statistik, Backup als Datei
- Alle Lerndaten bleiben ausschließlich auf dem Gerät

## Wortliste
„Niemiecki – 1000 słów“ von **Marcin Perliński** (2015), kostenlose nicht-kommerzielle Nutzung mit Angabe des Autors.

## Entwicklung
```
npm install
npm test            # Unit-Tests (Vitest)
npm run test:e2e    # Browser-Tests (Playwright: WebKit/iPhone + Chromium/offline)
npm run dev         # lokale Entwicklung
```
Neue Module im selben PDF-Layout: `node tools/pdf2module.mjs <pdf> <modul-id> "<Titel>"`. Jeder Push auf `main` wird getestet und nur bei grünen Tests auf GitHub Pages veröffentlicht.
