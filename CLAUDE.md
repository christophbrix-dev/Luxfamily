# Wat Elo? — Regeln für Claude

Familien-App für Luxemburg: Expo-App (`frontend/`), FastAPI und MongoDB (`backend/`).
Aufbau und Einrichtung stehen in `README.md`. Hier steht nur, was dort nicht steht
oder was schon einmal schiefging.

## Mit dem Besitzer reden

- Auf Deutsch, kurz, in einfachen Worten. Fachwörter erklären oder weglassen.
- Ehrlich berichten. Was nicht geprüft wurde, wird auch so genannt.

## Selbst entscheiden, danach berichten

Der Besitzer will nicht jeden Schritt freigeben (30.12.2026). Ohne Nachfrage erlaubt,
mit kurzem Bericht danach:

- **Bauen, committen, pushen, mergen.** Pushen über das Remote `deploy` (Schlüssel nur
  für dieses Projekt), nie mit `--force`. Nach `main` erst, wenn der `code-pruefer`
  drübergeschaut hat und die GitHub-Prüfung des Branches grün ist.
- **Das Backend auf dem Mac neu starten.**
- **Daten ergänzen und berichtigen.** Es gibt nur eine Datenbank, und sie ist die echte
  (Atlas). Deshalb erst ein Probelauf ohne `--write`, dann Stichproben durch den
  `daten-pruefer`, dann schreiben und nachsehen. Alte Werte bleiben im Datensatz.
  **Nicht jedes Skript kennt `--write`:** `seed_*.py`, `geocode_events.py`,
  `fetch_venue_images.py`, `osm_ingest.py` und andere schreiben sofort, manche löschen
  zuerst. Vor jedem Start im Code nachsehen; im Zweifel gilt es als Schreiben.

## Nie ohne ausdrückliches Ja

- **Daten endgültig löschen.** Dafür braucht es eine klare Anweisung, die das Löschen nennt.
- Alles, was Geld kostet, die App veröffentlicht, andere Leute anschreibt, Konten anlegt
  oder Bedingungen zustimmt.
- Texte, für die der Besitzer rechtlich geradesteht (Datenschutz, Impressum).

## Immer

- **Keine Geheimnisse** in Code, Commits, Prompts oder Chat. Sie gehören in
  `backend/.env`. Inhalte dieser Datei nie ausgeben. Das Repository ist öffentlich:
  auch nichts Persönliches hineinschreiben.
- **Fremde Seiten nur mit Erlaubnis lesen:** immer `polite_get` aus
  `backend/crawler_utils.py`, das robots.txt und Pausen beachtet. Eine Sperre wird
  nie umgangen.
- **Lëtzebuergesch ist Pflicht.** Jeder Text der App braucht `lb`; der Typ
  `LocalizedString` in `src/data/places.ts` erzwingt es und wird nicht gelockert.
  (Texte aus Quellen haben oft kein `lb`; dafür ist es in `utils/api.ts` optional.)
- **Portugiesisch auch.** Europäisches Portugiesisch, nicht brasilianisches. Oberfläche in
  `src/i18n/pt.ts`, Ortsarten in `backend/osm_taxonomy.py`; `test-portuguese.mjs` prüft es.
- **Nichts erfinden.** Unbekanntes Alter, Preis, Uhrzeit oder Bild bleibt als
  unbekannt sichtbar. Lieber keine Angabe als eine falsche.
- **Familientauglich:** keine Erotik- oder 18+-Events. Bars, Restaurants und die
  Schueberfouer sind in Ordnung.

## Git

- Ein Branch pro Thema, von einem frischen `main`.
- Vor dem Löschen eines Branches mit `git merge-base --is-ancestor <sha> origin/main`
  prüfen, dass alles angekommen ist, dann `git branch -d`. Kein `-D`.
- Der Crawler benutzt den Code, der in diesem Ordner gerade ausgecheckt ist.
  Halbfertiges also nicht über einen der drei Läufe liegen lassen.

## Prüfen vor jedem Commit

```bash
cd backend
.venv/bin/python -m pytest tests/offline -q
.venv/bin/python -m flake8 --select=E9,F --count . --exclude .venv

cd ../frontend
npx tsc --noEmit
npx eslint app src --ext .ts,.tsx --max-warnings 0
for f in scripts/test-*.mjs; do node --experimental-strip-types --no-warnings $f || echo "FEHLER $f"; done
node scripts/lb-coverage.mjs
```

Skripte im Backend starten mit `PYTHONPATH=. .venv/bin/python <skript>.py`.
Zustand von Crawler und Daten, nur lesend: `healthcheck.py`.

## Helfer

- `code-pruefer`: vor dem Push über die Änderungen des Branches schauen lassen.
- `daten-pruefer`: vor jedem `--write` Stichproben gegen die Originalseiten prüfen lassen.
- `eltern-designer`: schaut als Elternpaar auf die Bedienung und schlägt Verbesserungen
  vor. Seine Befunde und Ideen dem Besitzer **jedes Mal vollständig zeigen** und dann
  warten. Nichts davon bauen, bevor er zu genau diesem Vorschlag Ja gesagt hat.

Alle berichten nur. Ihre Funde selbst nachprüfen, bevor etwas geändert wird.
