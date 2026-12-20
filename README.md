# FR_API – CMDR-Lookup

Findet heraus, ob ein CMDR schon einmal Client bei den Fuel Rats war: Eckdaten der früheren Fälle plus Link zum Paperwork.
Nachbau nur dieser einen Funktion aus dem [Dispatch Message Board](https://github.com/adieball/FuelRats_Dispatch_Message_Board), ohne IRC-Bridge. Es braucht also keinen TCP-Server im IRC-Client.

Es gibt zwei Wege, die dieselbe Logik (`lib/lookup.mjs`) nutzen:

- **Webseite** auf `http://localhost:5173` mit Fuel-Rats-Login
- **CLI** `cmdr-lookup <Name>`

Keine Abhängigkeiten, nur Node.js ab Version 18.

## Einrichten

```sh
cp config.example.json config.json
```

In `config.json` die OAuth-`clientId` eintragen. Das ist derselbe Wert wie `VITE_CLIENT_ID` in der `.env` des Dispatch Boards.
Der Login funktioniert nur, wenn die Redirect-URI `http://localhost:<port>/callback` für diese Client-ID bei Fuel Rats hinterlegt ist. Deshalb ist der `port` einstellbar (Standard 5173, wie der Vite-Dev-Server des Dispatch Boards).

Die Client-ID entsteht nicht beim Login, der Login setzt sie voraus. Sie gehört zu einer bei Fuel Rats registrierten Anwendung. Woher nehmen:

- Aus dem Dispatch Board: dort auf Anmelden klicken und in der Adresszeile der Fuel-Rats-Seite `client_id=…` ablesen (und `redirect_uri=…`, das sollte `http://localhost:5173/callback` sein). Weil FR_API denselben Port nutzt, passt die Redirect-URI.
- Oder eine eigene Anwendung bei Fuel Rats Tech registrieren lassen.

Die Seite muss über `npm start` laufen. Direkt als Datei geöffnet (`file://…`) funktioniert sie nicht.

Ohne Client-ID geht es auch: Token auf der Webseite unter „Token manuell einfügen“ eintragen, oder für die CLI `FR_TOKEN` setzen.

## Webseite

```sh
npm start
```

Dann `http://localhost:5173` öffnen, anmelden und den Namen suchen.
Mit `http://localhost:5173/?cmdr=NAME` wird direkt gesucht, zum Beispiel als Lesezeichen oder als Link aus dem IRC-Client.

Nach dem Login legt die Seite den Token zusätzlich in `~/.config/fr-api/token` (Rechte 600) ab, damit die CLI ihn mitbenutzen kann.
Die API-Aufrufe der Seite laufen über den lokalen Server (`/api/rescues`). Deshalb spielt CORS keine Rolle. Der Server lauscht nur auf 127.0.0.1.

## CLI

```sh
node bin/cmdr-lookup.mjs "CMDR Name"
# oder einmal global verlinken:
npm link && cmdr-lookup "CMDR Name"
```

| Option | Wirkung |
|---|---|
| `-f`, `--fuzzy` | Teilsuche statt exaktem Namen |
| `-a`, `--all` | auch offene Fälle anzeigen |
| `-n`, `--limit N` | höchstens N Fälle (Standard 10, max. 100) |
| `--json` | Ausgabe als JSON |

Mehrere Namen (z. B. CMDR-Name und IRC-Nick) können zusammen übergeben werden.
Token: `FR_TOKEN` oder `~/.config/fr-api/token`. Exit-Code 0 = Fälle gefunden, 1 = keine, 2 = Fehler.

## So fragt es die API

```
GET https://api.fuelrats.com/rescues
    ?filter={"or":[{"client":{"iLike":"NAME"}},{"clientNick":{"iLike":"NAME"}}]}
    &sort=-createdAt&page[limit]=10&include=rats
Authorization: Bearer <token>
```

- Gesucht wird in `client` und `clientNick`, weil beide Freitext sind und oft voneinander abweichen. `iLike` ohne `%` ist exakt, aber unabhängig von Groß-/Kleinschreibung.
- Standardmäßig werden nur Fälle mit `status == closed` gezeigt.
- Paperwork: `https://fuelrats.com/paperwork/<rescue-id>`
- Login: OAuth2 Implicit Grant über `https://fuelrats.com/authorize`, Scope `openid profile rescues.read`. Fuel Rats liefert den Token im Query-String von `/callback`, nicht im Fragment.

Ein Treffer bedeutet nur „wahrscheinlich schon mal Client“. Es gibt kein Konto hinter einem Client.

## Tests

```sh
npm test
```
