// Nur Node: Konfiguration und gespeicherter Token.
import { readFile, writeFile, mkdir, chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_DIR = process.env.FR_CONFIG_DIR || join(homedir(), '.config', 'fr-api');
export const TOKEN_FILE = join(CONFIG_DIR, 'token');

/** config.json im Repo, überschreibbar per Umgebungsvariablen. */
export async function loadConfig() {
  let file = {};
  try {
    file = JSON.parse(await readFile(join(ROOT, 'config.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`config.json ist ungültig: ${e.message}`);
  }
  const clientId = process.env.FR_CLIENT_ID || file.clientId || '';
  // Platzhalter aus config.example.json zählt nicht.
  return {
    clientId: /^DEINE-/.test(clientId) ? '' : clientId,
    port: Number(process.env.FR_PORT || file.port || 5173),
  };
}

/** Token aus FR_TOKEN oder aus der Datei, die die Webseite beim Login schreibt. */
export async function loadToken() {
  if (process.env.FR_TOKEN) return process.env.FR_TOKEN.trim();
  try {
    return (await readFile(TOKEN_FILE, 'utf8')).trim() || null;
  } catch {
    return null;
  }
}

export async function saveToken(token) {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  await writeFile(TOKEN_FILE, token.trim() + '\n', { mode: 0o600 });
  await chmod(TOKEN_FILE, 0o600);
}
