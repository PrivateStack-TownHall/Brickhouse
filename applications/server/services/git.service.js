import { fileURLToPath } from 'node:url';
import { loadServerEnv, resolveServerToken, maskToken, isAllowedProxyUrl } from '../helpers/git.js';

export class GitService {
  constructor(loadSettings, { fetchImpl = fetch, rootDir = fileURLToPath(new URL('../../client/', import.meta.url)) } = {}) {
    this.loadSettings = loadSettings;
    this.fetch = fetchImpl;
    this.rootDir = rootDir;
  }

  async status(connections) {
    const env = await loadServerEnv(this.rootDir);
    const statuses = {};
    for (const connection of connections) {
      if (!connection?.id) continue;
      const resolved = resolveServerToken(env, connection.provider, connection.organization);
      statuses[connection.id] = {
        configured: Boolean(resolved.token),
        source: resolved.source,
        masked: maskToken(resolved.token),
      };
    }
    const providers = {};
    for (const provider of ['github', 'gitlab', 'bitbucket']) {
      providers[provider] = Boolean(resolveServerToken(env, provider).token);
    }
    return { ok: true, providers, statuses };
  }

  async proxy(body) {
    const provider = String(body?.provider || '').toLowerCase();
    const organization = String(body?.organization || '');
    const targetUrl = String(body?.url || '');
    if (!(await isAllowedProxyUrl(provider, targetUrl, this.loadSettings))) {
      throw Object.assign(new Error('Blocked proxy URL: host or API path is not allow-listed.'), { status: 403 });
    }
    const env = await loadServerEnv(this.rootDir);
    const { token } = resolveServerToken(env, provider, organization);
    if (!token) {
      throw Object.assign(new Error('No server-side token configured in .env / .env.local for this integration.'), { status: 400 });
    }
    const headers = {
      Accept: typeof body?.accept === 'string' ? body.accept : (provider === 'github' ? 'application/vnd.github+json' : 'application/json'),
      'User-Agent': 'Brickhouse-Local-Registry',
    };
    headers[provider === 'gitlab' ? 'PRIVATE-TOKEN' : 'Authorization'] = provider === 'gitlab' ? token : `Bearer ${token}`;

    const upstream = await this.fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(20000),
      credentials: 'omit',
      // Report moved repositories without forwarding credentials to a redirect target.
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
    });

    const forwardedHeaders = {};
    for (const h of ['x-ratelimit-remaining', 'x-ratelimit-limit', 'x-ratelimit-reset', 'x-oauth-scopes']) {
      const v = upstream.headers?.get?.(h);
      if (v !== null && v !== undefined) forwardedHeaders[h] = v;
    }

    let parsedBody = null;
    try { parsedBody = await upstream.json(); } catch { parsedBody = null; }
    return { ok: upstream.ok, status: upstream.status, headers: forwardedHeaders, body: parsedBody };
  }
}
