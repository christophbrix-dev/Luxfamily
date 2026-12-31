# Anmeldung mit Google einrichten

Einmal nötig, dauert etwa eine Viertelstunde. Ohne diese Schritte läuft alles
andere in der App, nur der Knopf „Weiter mit Google“ meldet einen Fehler.
Stand der Menünamen: 31.12.2026.

## 1. Bei Google

1. <https://console.cloud.google.com> öffnen und anmelden. Oben ein neues Projekt
   anlegen, zum Beispiel „Wat Elo“. Eine Kreditkarte ist dafür nicht gedacht:
   Fragt Google nach Abrechnung, abbrechen und nachfragen.
2. <https://console.developers.google.com/auth/branding> öffnen. App-Name
   „Wat Elo?“ und eine E-Mail-Adresse für Rückfragen eintragen. **Diese Adresse
   können die Nutzer sehen.** Kein Logo hochladen, das löst eine Prüfung aus.
3. Unter **Audience** (Zielgruppe) „External“ (Extern) wählen, **nicht**
   „Personal“: Das lässt sich später nicht mehr ändern. Der Status „Testing“
   reicht für den Anfang.
4. Unter **Clients** auf **Create client** gehen, Art **Web application**. Auch für
   das Handy ist das richtig, denn mit Google spricht unser Server.
5. Bei **Authorized redirect URIs** genau das eintragen, Buchstabe für Buchstabe:

   ```
   http://localhost:8001/api/auth/google/callback
   ```

6. **Create** drücken. Google zeigt eine **Client ID** und ein **Client secret**.
   Das Secret ist nur dieses eine Mal ganz zu sehen, also Fenster offen lassen.

## 2. Auf dem Mac

Beides in `backend/.env` eintragen, ohne Anführungszeichen:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

Das Secret ist wie ein Passwort: nie in den Chat, nie in eine E-Mail, nie auf
GitHub. Danach das Backend neu starten.

## 3. Ausprobieren

Die App **im Browser auf dem Mac** öffnen, „Weiter mit Google“ drücken, dann im
Profil das Konto wieder löschen. Nicht die Adresse des Admin-Kontos nehmen: Der
Admin meldet sich nur mit dem Passwort an.

| Meldung | Bedeutung |
|---|---|
| `redirect_uri_mismatch` | Die Adresse aus Schritt 5 stimmt nicht genau. Änderungen brauchen bei Google manchmal ein paar Stunden. |
| „hat nicht geklappt“ in der App | Im Protokoll des Backends steht hinter `Google sign-in refused` der Grund. `invalid_client` heißt: ID oder Secret falsch abgeschrieben. |

## Später: Handy und Veröffentlichung

Auf einem echten Handy geht es erst, wenn das Backend unter einer festen
`https://`-Adresse erreichbar ist. Google schickt niemanden an eine Adresse im
Heimnetz. Dann:

- diese Adresse mit `/api/auth/google/callback` bei Google dazu eintragen und als
  `GOOGLE_REDIRECT_URI` in `backend/.env`, dazu `CORS_ORIGINS` mit der Adresse der App
- bei Google unter **Audience** auf „Publish app“ gehen; dafür braucht es die
  Datenschutzseite
- in Expo Go geht die Anmeldung nicht, nur in der fertig gebauten App
- auch die Web-App unter einer Heimnetz-Adresse (`http://192.168…`) wird abgelehnt, nur `localhost` oder `https://`
