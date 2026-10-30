import { describe, expect, it } from 'vitest';

import { checkLocalRequest } from '@/lib/server/local-gate';

const env = { token: 'secret-token-123', port: '4321' };
const req = (headers: Record<string, string>, pathname = '/api/stages') => ({
  headers: new Headers(headers),
  pathname,
});
const good = { host: '127.0.0.1:4321', 'x-learnloop-token': 'secret-token-123' };

describe('checkLocalRequest', () => {
  it('is off without a token (web development)', () => {
    expect(checkLocalRequest(req({ host: 'example.com' }), { port: '1' })).toBeNull();
  });

  it('lets the app window through', () => {
    expect(checkLocalRequest(req(good), env)).toBeNull();
    expect(checkLocalRequest(req({ ...good, 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:4321' }), env)).toBeNull();
  });

  it('refuses a missing or wrong token', () => {
    expect(checkLocalRequest(req({ host: good.host }), env)).toBe('token');
    expect(checkLocalRequest(req({ ...good, 'x-learnloop-token': 'secret-token-124' }), env)).toBe('token');
    expect(checkLocalRequest(req({ ...good, 'x-learnloop-token': 'secret' }), env)).toBe('token');
  });

  it('refuses a rebinding host', () => {
    expect(checkLocalRequest(req({ ...good, host: 'evil.example:4321' }), env)).toBe('host');
    expect(checkLocalRequest(req({ ...good, host: '127.0.0.1:9999' }), env)).toBe('host');
  });

  it('refuses cross-site and foreign-origin requests even with the token', () => {
    expect(checkLocalRequest(req({ ...good, 'sec-fetch-site': 'cross-site' }), env)).toBe('cross-site');
    expect(checkLocalRequest(req({ ...good, 'sec-fetch-site': 'same-site' }), env)).toBe('cross-site');
    expect(checkLocalRequest(req({ ...good, origin: 'http://localhost:3000' }), env)).toBe('origin');
  });

  it('answers the health probe without a token but still checks the host', () => {
    expect(checkLocalRequest(req({ host: good.host }, '/api/health'), env)).toBeNull();
    expect(checkLocalRequest(req({ host: 'evil.example' }, '/api/health'), env)).toBe('host');
  });
});
