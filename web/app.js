import { AUTHORIZE_URL, SCOPES, lookupClient } from '/lib/lookup.mjs';

const TOKEN_KEY = 'fr_api_token';
const STATE_KEY = 'fr_api_oauth_state';
const $ = (id) => document.getElementById(id);

let config = { clientId: '', redirectUri: '' };

function getToken() { return localStorage.getItem(TOKEN_KEY); }

async function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
  // Für die CLI mitspeichern (~/.config/fr-api/token). Fehler sind hier egal.
  try {
    await fetch('/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
  } catch { /* nur Komfort */ }
  renderAuth();
}

function renderAuth() {
  const signedIn = !!getToken();
  $('auth-state').textContent = signedIn ? 'Angemeldet' : 'Nicht angemeldet';
  $('login').hidden = signedIn;
  $('logout').hidden = !signedIn;
}

function showAuthMsg(text) {
  $('auth-msg').textContent = text;
  $('auth-msg').hidden = !text;
}

function login() {
  if (!config.loaded) {
    showAuthMsg('Der lokale Server antwortet nicht. Läuft "npm start" noch?');
    return;
  }
  if (!config.clientId) {
    showAuthMsg('Für den Login fehlt die OAuth-Client-ID. Trag sie in config.json ein (Vorlage: config.example.json) und starte "npm start" neu. '
      + 'Alternativ unten einen Token manuell einfügen.');
    $('manual-token').open = true;
    return;
  }
  showAuthMsg('');
  const state = crypto.randomUUID();
  sessionStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    response_type: 'token',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: SCOPES,
    state,
  });
  location.href = `${AUTHORIZE_URL}?${params}`;
}

/** Fuel Rats liefert den Token im Query-String von /callback, nicht im Fragment. */
async function handleCallback() {
  if (location.pathname !== '/callback') return;
  const q = new URLSearchParams(location.search || location.hash.slice(1));
  const saved = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  history.replaceState({}, '', '/');

  if (q.get('error')) {
    setStatus(`Login fehlgeschlagen: ${q.get('error')} ${q.get('error_description') ?? ''}`, true);
    return;
  }
  if (q.get('state') !== saved) {
    setStatus('Login abgebrochen: state passt nicht.', true);
    return;
  }
  const token = q.get('access_token');
  if (!token) { setStatus('Kein access_token in der Antwort.', true); return; }
  await setToken(token);
  setStatus('Angemeldet.');
}

function setStatus(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v; else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function fmtDate(iso) {
  if (!iso) return '?';
  return new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
}

function renderCase(c) {
  const rows = [
    ['Client', c.client + (c.clientNick && c.clientNick !== c.client ? ` (IRC: ${c.clientNick})` : '')],
    ['System', c.system],
    ['Plattform', [c.platform, c.expansion].filter(Boolean).join(' / ')],
    ['Sprache', c.clientLanguage],
    ['Ergebnis', c.outcome ?? c.status],
    ['Rats', c.rats.join(', ')],
    ['First Limpet', c.firstLimpet],
    ['Notizen', c.notes],
  ].filter(([, v]) => v);

  const dl = el('dl');
  for (const [k, v] of rows) dl.append(el('dt', {}, k), el('dd', {}, v));

  const link = el('a', { href: c.paperwork, target: '_blank', rel: 'noopener noreferrer' }, 'Paperwork');

  return el('article', { class: 'case' },
    el('h2', {},
      el('span', {}, c.caseNumber != null ? `#${c.caseNumber}` : 'Case'),
      el('span', {}, fmtDate(c.createdAt)),
      c.codeRed ? el('span', { class: 'badge cr' }, 'Code Red') : null,
      c.status !== 'closed' ? el('span', { class: 'badge' }, c.status) : null,
      link,
    ),
    dl,
  );
}

async function search(e) {
  e?.preventDefault();
  const name = $('cmdr').value.trim();
  if (!name) return;
  const url = new URL(location.href);
  url.searchParams.set('cmdr', name);
  history.replaceState({}, '', url);

  $('results').replaceChildren();
  setStatus('Suche…');
  try {
    const r = await lookupClient(name, {
      token: getToken(),
      fuzzy: $('fuzzy').checked,
      closedOnly: !$('open').checked,
      limit: 25,
      // Über den lokalen Server, damit CORS keine Rolle spielt.
      apiBase: '/api',
    });
    if (r.cases.length === 0) {
      setStatus(`Keine früheren Fälle für „${name}“ gefunden.`);
      return;
    }
    const more = r.total > r.cases.length ? ` (insgesamt ${r.total}, die neuesten ${r.cases.length} angezeigt)` : '';
    setStatus(`${r.cases.length} frühere(r) Fall/Fälle für „${name}“${more}.`);
    $('results').replaceChildren(...r.cases.map(renderCase));
  } catch (err) {
    setStatus(err.message, true);
    if (err.status === 401 || err.status === 403) {
      localStorage.removeItem(TOKEN_KEY);
      renderAuth();
    }
  }
}

async function init() {
  try {
    const r = await fetch('/config.json');
    if (r.ok) config = { ...(await r.json()), loaded: true };
  } catch { /* Server nicht erreichbar, login() meldet das */ }
  $('login').addEventListener('click', login);
  $('logout').addEventListener('click', () => { localStorage.removeItem(TOKEN_KEY); renderAuth(); });
  $('token-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = $('token-input').value.trim();
    if (!t) return;
    $('token-input').value = '';
    $('manual-token').open = false;
    await setToken(t);
    showAuthMsg('');
    setStatus('Token gespeichert.');
  });
  $('search').addEventListener('submit', search);

  await handleCallback();
  renderAuth();

  // ?cmdr=NAME sucht direkt, z. B. als Lesezeichen oder Link aus dem IRC-Client.
  const preset = new URLSearchParams(location.search).get('cmdr');
  if (preset) { $('cmdr').value = preset; search(); }
}

init();
