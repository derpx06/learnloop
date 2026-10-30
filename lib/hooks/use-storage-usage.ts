'use client';

import { useEffect, useState } from 'react';

/** Bytes this app stores on the device and the browser's quota (null until read or unavailable). */
export function useStorageUsage(): { used: number | null; quota: number | null } {
  const [state, setState] = useState<{ used: number | null; quota: number | null }>({
    used: null,
    quota: null,
  });
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) => setState({ used: e.usage ?? null, quota: e.quota ?? null }))
      .catch(() => {});
  }, []);
  return state;
}

export function formatBytes(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}
