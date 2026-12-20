# FR_API – CMDR Lookup

Finds out whether a CMDR has been a Fuel Rats client before: key details of earlier cases plus a link to the paperwork.
Runs on its own, without an IRC bridge, so your IRC client doesn't need a TCP server.

There are two ways to use it, both built on the same logic (`lib/lookup.mjs`):

- **Web page** at `http://localhost:5173` with Fuel Rats login
- **CLI** `cmdr-lookup <name>`

No dependencies, only Node.js 18 or later.

## Setup

```sh
cp config.example.json config.json
```

Enter your OAuth `clientId` in `config.json`.

You don't get the client ID by logging in; the login needs it first. It belongs to an application registered with the Fuel Rats, and you have to request one yourself from the Fuel Rats Tech Team. Give them `http://localhost:<port>/callback` as the redirect URI, which with the default port is `http://localhost:5173/callback`. Login only works if exactly this redirect URI is registered for your client ID. If you need a different port, set `port` in `config.json` and have the redirect URI registered to match.

The page has to be served by `npm start`. Opening it directly as a file (`file://…`) does not work.

It also works without a client ID: paste a token on the web page under "Token manuell einfügen", or set `FR_TOKEN` for the CLI.

## Web page

```sh
npm start
```

Then open `http://localhost:5173`, log in and search for the name.
`http://localhost:5173/?cmdr=NAME` searches right away, e.g. as a bookmark or as a link from your IRC client.

After login the page also stores the token in `~/.config/fr-api/token` (mode 600), so the CLI can use it too.
The page's API calls go through the local server (`/api/rescues`), so CORS doesn't matter. The server only listens on 127.0.0.1.

## CLI

```sh
node bin/cmdr-lookup.mjs "CMDR Name"
# or link it globally once:
npm link && cmdr-lookup "CMDR Name"
```

| Option | Effect |
|---|---|
| `-f`, `--fuzzy` | partial match instead of the exact name |
| `-a`, `--all` | also show open cases |
| `-n`, `--limit N` | at most N cases (default 10, max. 100) |
| `--json` | output as JSON |

Several names (e.g. CMDR name and IRC nick) can be passed together.
Token: `FR_TOKEN` or `~/.config/fr-api/token`. Exit code 0 = cases found, 1 = none, 2 = error.

## How it queries the API

```
GET https://api.fuelrats.com/rescues
    ?filter={"or":[{"client":{"iLike":"NAME"}},{"clientNick":{"iLike":"NAME"}}]}
    &sort=-createdAt&page[limit]=10&include=rats
Authorization: Bearer <token>
```

- It searches both `client` and `clientNick`, because both are free text and often differ. `iLike` without `%` is an exact match, but case-insensitive.
- By default only cases with `status == closed` are shown.
- Paperwork: `https://fuelrats.com/paperwork/<rescue-id>`
- Login: OAuth2 implicit grant via `https://fuelrats.com/authorize`, scope `openid profile rescues.read`. Fuel Rats returns the token in the query string of `/callback`, not in the fragment.

A match only means "probably a client before". There is no account behind a client.

## Tests

```sh
npm test
```
