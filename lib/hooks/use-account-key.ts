'use client';

import { useEffect, useState } from 'react';

let cached: string | null | undefined;
let inflight: Promise<string | null> | undefined;

function loadAccountKey(): Promise<string | null> {
  inflight ??= fetch('/api/auth/session')
    .then((r) => (r.ok ? r.json() : { user: null }))
    .then((d: { user?: { email?: string } | null }) => {
      cached = d.user?.email ? d.user.email.trim().toLowerCase() : null;
      return cached;
    })
    .catch(() => {
      inflight = undefined; // try again next time
      return null;
    });
  return inflight;
}

/**
 * A stable key for the signed-in account (its email, lower-cased) for things the browser keeps per account.
 * `undefined` until the session is read; `null` when nobody is signed in.
 */
export function useAccountKey(): string | null | undefined {
  const [key, setKey] = useState<string | null | undefined>(cached);
  useEffect(() => {
    if (cached !== undefined) return;
    let cancelled = false;
    void loadAccountKey().then((k) => {
      if (!cancelled) setKey(k);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return key;
}
