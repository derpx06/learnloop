export {};

declare global {
  interface Window {
    /** Present only inside the Electron app (see electron/preload.cjs). */
    desktop?: {
      platform: string;
      win: { minimize(): void; toggleMaximize(): void; close(): void };
      encryptSecret(plain: string): Promise<string | null>;
      decryptSecret(b64: string): Promise<string | null>;
    };
  }
}
