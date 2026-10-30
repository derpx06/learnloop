/**
 * Next calls `register` once per server instance. The work lives in instrumentation-node.ts: webpack also builds
 * this file for the Edge runtime, and only a guard written exactly like this lets it drop the Node-only imports
 * (`fs`, `pg`, ...) from that bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerNode } = await import('./instrumentation-node');
    await registerNode();
  }
}
