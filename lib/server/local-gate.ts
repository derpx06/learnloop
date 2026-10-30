/**
 * Request gate for the desktop app. The server has no accounts, so anything that can reach
 * 127.0.0.1 would otherwise act as the owner: other websites (CSRF / DNS rebinding) and other
 * local programs. The Electron shell starts the server with a per-launch secret and adds it to
 * every request its window makes; nothing else knows it.
 *
 * Off when LEARNLOOP_TOKEN is unset (plain web development).
 */

export interface GateEnv {
  token?: string;
  port?: string;
}

export interface GateRequest {
  headers: Pick<Headers, 'get'>;
  pathname: string;
}

export const TOKEN_HEADER = 'x-learnloop-token';

/** Constant-time string comparison (no node:crypto, so it also runs in the edge runtime). */
function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Returns the reason a request is refused, or null when it may pass. */
export function checkLocalRequest(
  req: GateRequest,
  env: GateEnv = { token: process.env.LEARNLOOP_TOKEN, port: process.env.PORT },
): string | null {
  const token = env.token?.trim();
  if (!token) return null;

  const hosts = [`127.0.0.1:${env.port}`, `localhost:${env.port}`];
  // A rebinding domain keeps its own name in Host, so it is refused here.
  if (!hosts.includes(req.headers.get('host') ?? '')) return 'host';
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return 'cross-site';
  const origin = req.headers.get('origin');
  if (origin && !hosts.some((h) => origin === `http://${h}`)) return 'origin';

  if (req.pathname === '/api/health') return null; // liveness probe, nothing sensitive
  return safeEqual(req.headers.get(TOKEN_HEADER) ?? '', token) ? null : 'token';
}
