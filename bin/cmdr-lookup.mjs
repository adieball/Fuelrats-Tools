#!/usr/bin/env node
// CMDR-Lookup auf der Kommandozeile.
import { parseArgs } from 'node:util';
import { lookupClient } from '../lib/lookup.mjs';
import { loadToken, TOKEN_FILE } from '../lib/config.mjs';

const HELP = `Aufruf: cmdr-lookup [Optionen] <CMDR-Name> [weiterer Name]

Sucht frühere Fuel-Rats-Fälle eines Clients (client und clientNick).

Optionen:
  -f, --fuzzy       Teilsuche statt exaktem Namen
  -a, --all         auch offene Fälle anzeigen
  -n, --limit <N>   höchstens N Fälle abfragen (Standard 10, max 100)
      --json        Ergebnis als JSON ausgeben
  -h, --help        diese Hilfe

Token: Umgebungsvariable FR_TOKEN oder ${TOKEN_FILE}
(die Datei schreibt die Webseite beim Login, siehe README).

Exit-Code: 0 = Fälle gefunden, 1 = keine Fälle, 2 = Fehler.`;

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      fuzzy: { type: 'boolean', short: 'f' },
      all: { type: 'boolean', short: 'a' },
      limit: { type: 'string', short: 'n' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(e.message + '\n\n' + HELP);
  process.exit(2);
}

const { values: opt, positionals: names } = args;
if (opt.help || names.length === 0) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 2);
}

const fmt = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '?');

try {
  const result = await lookupClient(names, {
    token: await loadToken(),
    fuzzy: !!opt.fuzzy,
    closedOnly: !opt.all,
    limit: opt.limit ? Number(opt.limit) : 10,
  });

  if (opt.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.cases.length === 0) {
    console.log(`Keine früheren Fälle für "${names.join('" / "')}".`);
  } else {
    const more = result.total > result.cases.length ? ` (insgesamt ${result.total})` : '';
    console.log(`${result.cases.length} früherer Fall/Fälle für "${names.join('" / "')}"${more}:\n`);
    for (const c of result.cases) {
      const head = [
        c.caseNumber != null ? `#${c.caseNumber}` : 'Case',
        fmt(c.createdAt),
        c.codeRed ? 'CODE RED' : null,
        c.status !== 'closed' ? `[${c.status}]` : null,
      ].filter(Boolean).join('  ');
      console.log(head);
      const nick = c.clientNick && c.clientNick !== c.client ? ` (IRC: ${c.clientNick})` : '';
      console.log(`  Client:    ${c.client}${nick}`);
      console.log(`  System:    ${c.system}   ${[c.platform, c.expansion].filter(Boolean).join(' / ')}`);
      console.log(`  Ergebnis:  ${c.outcome ?? c.status}`);
      if (c.rats.length) console.log(`  Rats:      ${c.rats.join(', ')}${c.firstLimpet ? `  (First Limpet: ${c.firstLimpet})` : ''}`);
      console.log(`  Paperwork: ${c.paperwork}\n`);
    }
  }
  process.exit(result.cases.length > 0 ? 0 : 1);
} catch (e) {
  console.error(`Fehler: ${e.message}`);
  process.exit(2);
}
