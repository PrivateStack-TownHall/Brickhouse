import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_ALLOWED_GIT_ORIGINS, normalizeOrgEnvSuffix, providerEnvVarName } from '../../client/src/constants/git.js';

export function parseEnvFile(text = '') {
  const out = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

export async function loadServerEnv(rootDir) {
  const merged = {};
  for (const file of ['.env', '.env.local']) {
    try {
      const text = await fs.readFile(path.join(rootDir, file), 'utf8');
      Object.assign(merged, parseEnvFile(text));
    } catch {
      // File optional
    }
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (v && (k.startsWith('BRICKHOUSE_') || k === 'GITHUB_TOKEN' || k === 'GH_TOKEN')) {
      if (!(k in merged)) merged[k] = v;
    }
  }
  return merged;
}

export { normalizeOrgEnvSuffix };

export function resolveServerToken(env, provider, organization = '') {
  const p = String(provider || '').toLowerCase();
  if (!['github', 'gitlab', 'bitbucket'].includes(p)) return { token: '', source: null };
  const prefix = providerEnvVarName(p);
  const suffix = normalizeOrgEnvSuffix(organization);
  if (suffix) {
    const orgKey = `${prefix}_${suffix}`;
    if (env[orgKey]?.trim()) return { token: env[orgKey].trim(), source: 'env-org' };
  }
  if (env[prefix]?.trim()) return { token: env[prefix].trim(), source: 'env-provider' };
  if (p === 'github') {
    const fallback = env.GITHUB_TOKEN?.trim() || env.GH_TOKEN?.trim() || '';
    if (fallback) return { token: fallback, source: 'env-provider' };
  }
  return { token: '', source: null };
}

export function maskToken(token = '') {
  const t = String(token || '').trim();
  if (!t) return null;
  if (t.length <= 8) return '••••';
  return `${t.slice(0, 4)}••••${t.slice(-4)}`;
}

async function allowedApiPrefixes(provider, loadSettings) {
  const defaults = DEFAULT_ALLOWED_GIT_ORIGINS[provider] || [];
  const prefixes = [...defaults];
  if (!loadSettings) return prefixes;
  try {
    const settings = await loadSettings();
    const integrations = settings?.integrations || {};
    const list = Array.isArray(integrations.connections) ? integrations.connections : [];
    for (const conn of list) {
      if (conn?.provider !== provider || !conn?.apiBaseUrl) continue;
      const u = new URL(conn.apiBaseUrl);
      if (u.protocol === 'https:' && !u.username && !u.password) {
        prefixes.push(u.origin);
      }
    }
    const legacyUrl = integrations[provider]?.apiBaseUrl;
    if (legacyUrl) {
      const u = new URL(legacyUrl);
      if (u.protocol === 'https:' && !u.username && !u.password) prefixes.push(u.origin);
    }
  } catch {
    // Ignore read issues and rely on defaults
  }
  return [...new Set(prefixes)];
}

export async function isAllowedProxyUrl(provider, rawUrl, loadSettings) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const origins = await allowedApiPrefixes(provider, loadSettings);
  if (!origins.includes(u.origin)) return false;
  if (provider === 'github' && u.origin !== 'https://api.github.com' && !u.pathname.startsWith('/api/v3/')) return false;
  if (provider === 'gitlab' && !u.pathname.includes('/api/v4/')) return false;
  if (provider === 'bitbucket' && u.origin !== 'https://api.bitbucket.org') return false;
  return true;
}
