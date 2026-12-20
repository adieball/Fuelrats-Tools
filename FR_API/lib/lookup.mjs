// Client-Historie über die Fuel Rats API.
// Läuft unverändert im Browser und in Node (>= 18, globales fetch).
// Vorlage: fetchClientHistory() in FuelRats_Dispatch_Message_Board,
// src/app/services/fuelRatsApi.ts.

export const API_BASE = 'https://api.fuelrats.com';
export const AUTHORIZE_URL = 'https://fuelrats.com/authorize';
export const SCOPES = 'openid profile rescues.read';

/** Link auf das Paperwork eines Rescues. */
export function paperworkUrl(id) {
  return `https://fuelrats.com/paperwork/${id}`;
}

/**
 * Filter für die Suche nach einem CMDR.
 *
 * Gesucht wird in `client` und `clientNick`, weil beide Felder Freitext sind
 * und oft voneinander abweichen. `iLike` ohne Platzhalter ist ein exakter
 * Vergleich ohne Groß-/Kleinschreibung; mit `fuzzy` wird es eine Teilsuche.
 */
export function buildFilter(name, { fuzzy = false } = {}) {
  const names = (Array.isArray(name) ? name : [name])
    .map((n) => String(n ?? '').trim())
    .filter((n) => n.length > 0);
  const unique = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
  if (unique.length === 0) return null;

  const pattern = (n) => (fuzzy ? `%${n}%` : n);
  return {
    or: unique.flatMap((n) => [
      { client: { iLike: pattern(n) } },
      { clientNick: { iLike: pattern(n) } },
    ]),
  };
}

/** Vollständige URL für GET /rescues. */
export function buildRescuesUrl(name, { limit = 10, fuzzy = false, apiBase = API_BASE } = {}) {
  const filter = buildFilter(name, { fuzzy });
  if (!filter) throw new Error('Kein CMDR-Name angegeben.');
  const params = new URLSearchParams();
  params.set('filter', JSON.stringify(filter));
  params.set('sort', '-createdAt');
  params.set('page[limit]', String(Math.min(Math.max(1, limit), 100)));
  params.set('include', 'rats');
  return `${apiBase}/rescues?${params}`;
}

/** Wandelt die JSON:API-Antwort in flache Datensätze um. */
export function parseRescues(body, { closedOnly = true } = {}) {
  const ratNames = new Map();
  for (const item of body?.included ?? []) {
    if (item?.type === 'rats') ratNames.set(item.id, item.attributes?.name ?? '?');
  }

  const all = (body?.data ?? []).map((r) => {
    const a = r.attributes ?? {};
    const rel = r.relationships ?? {};
    const limpet = rel.firstLimpet?.data;
    return {
      id: r.id,
      caseNumber: typeof a.commandIdentifier === 'number' ? a.commandIdentifier : null,
      client: a.client ?? '',
      clientNick: a.clientNick ?? '',
      clientLanguage: a.clientLanguage || null,
      system: a.system ?? '',
      platform: a.platform ?? '',
      expansion: a.expansion ?? '',
      codeRed: !!a.codeRed,
      status: a.status ?? '',
      outcome: a.outcome ?? null,
      notes: a.notes ?? '',
      title: a.title ?? null,
      createdAt: a.createdAt ?? null,
      updatedAt: a.updatedAt ?? null,
      rats: (rel.rats?.data ?? []).map((x) => ratNames.get(x.id) ?? x.id),
      firstLimpet: limpet ? (ratNames.get(limpet.id) ?? limpet.id) : null,
      paperwork: paperworkUrl(r.id),
    };
  });

  const cases = closedOnly ? all.filter((c) => c.status === 'closed') : all;
  const apiTotal = typeof body?.meta?.total === 'number' ? body.meta.total : all.length;
  return {
    // Die API zählt offene Fälle mit; die werden hier abgezogen.
    total: Math.max(0, apiTotal - (all.length - cases.length)),
    cases,
    rateLimit: body?.meta && typeof body.meta.rateLimitRemaining === 'number'
      ? { remaining: body.meta.rateLimitRemaining, total: body.meta.rateLimitTotal, reset: body.meta.rateLimitReset }
      : null,
  };
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Frühere Rescues eines CMDR.
 * Ein Treffer heißt nur "wahrscheinlich schon mal Client": beide Felder sind
 * Freitext, es gibt kein Konto hinter einem Client.
 */
export async function lookupClient(name, {
  token,
  limit = 10,
  fuzzy = false,
  closedOnly = true,
  apiBase = API_BASE,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!token) throw new ApiError(401, 'Kein Token. Bitte zuerst anmelden.');
  const url = buildRescuesUrl(name, { limit, fuzzy, apiBase });
  let res;
  try {
    res = await fetchImpl(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch (e) {
    const cause = e?.cause?.code || e?.cause?.message || e?.message || e;
    throw new ApiError(0, `API nicht erreichbar (${cause}).`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new ApiError(res.status, `Die API lehnt den Token ab (${res.status}). Bitte neu anmelden.`);
  }
  if (!res.ok) throw new ApiError(res.status, `Die API antwortete mit ${res.status}.`);
  return parseRescues(await res.json(), { closedOnly });
}
