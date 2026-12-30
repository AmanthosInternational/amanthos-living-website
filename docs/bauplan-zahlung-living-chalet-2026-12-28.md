---
thema: zahlung-living-chalet
datum: 2026-12-28
status: aktiv
repo: ~/Projects/amanthos-living-website
art: Gate-Auszug, der vollständige Plan liegt im internen Repo
---

# Bauplan (Auszug): Zahlung in der eigenen Seite

Auszug für die Prüfungen in diesem Repo. Hier wird nur Segment 4 gebaut, der Einbau in die Seiten folgt in der Verdrahtung. Für Gäste bleibt alles ausgeschaltet, bis das Backend das Feld `zahlung` in der Angebotsantwort liefert.

## Kontrakt

- **K17 Website.** `einrichten({api, ereignis, kontakt, haeuser, verweise, texte})` mit den Werten der Quelle als Vorgabe; gespeicherte Vorgänge gelten nur für Codes aus `haeuser`. Die Hauswerte liegen in `js/zahlung-drin-living.js`. Bestätigung «innerhalb rund einer Stunde»; der Betrag steht ohne Kurtaxe da, die Kurtaxe separat. Ein Test pinnt den sha256 von `js/zahlung-drin.js` und `js/zahlung-angaben.js` und nennt Repo und Commit der Quelle.

## Segmente

- **Segment 4: Living-Website** (`4-living-website`). **Auftrag:** byte-gleiche Kopie beider Dateien aus chalet-swiss-website main, dazu `js/zahlung-drin-living.js` mit drei Häusern, Verweisen auf terms und privacy, Kurtaxe separat und den Texten in fr, it, ja, ko, zh (de und en trägt der Baustein). **Out-of-Scope:** Einbau, CSP, Rechtstexte, die Gutscheine im Browser.
  ```bauplan-scope segment=4
  js/zahlung-drin*.js
  js/zahlung-angaben.js
  tests/zahlung-drin*
  tests/zahlung-angaben.test.mjs
  tests/dev-server.py
  ```
  ```bauplan-kriterien segment=4
  - [ ] sha256 beider Dateien gleich chalet-swiss-website main, Hash-Test rot bei Änderung
  - [ ] jede Ansicht in sieben Sprachen vollständig (Test vergleicht Schlüsselmenge mit de), Sprachkennung des Drop-in je Sprache belegt, sonst Englisch
  - [ ] rot zuerst: Haus mit Kurtaxe zeigt den Betrag ohne Kurtaxe und die Kurtaxe separat; Haus ohne Kurtaxe ohne diesen Satz; ein Vorgang eines zweiten Hauses wird auf der Startseite fertig
  - [ ] node --test Exit 0 mit Basiszahl plus neuen; Grep auf interne Kennungen und Testwerte leer
  ```

## Sammelstellen (nur die Verdrahtung fasst sie an)

  ```bauplan-scope sammelstellen
  *.html
  js/booking.js
  js/booking.min.js
  js/zahlung.js
  .github/workflows/quality.yml
  ```
