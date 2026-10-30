'use client';

/**
 * A stable key for things the browser keeps per account. The desktop app has
 * no accounts, so every caller shares the one local key.
 */
export function useAccountKey(): string {
  return 'local';
}
