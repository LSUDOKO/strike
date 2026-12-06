/** Public RPC nodes lag or rate-limit; these failures pass on a fresh blockhash a moment later. */
export const TRANSIENT = /Blockhash not found|block height exceeded|429|Too Many Requests|fetch failed|ECONNRESET|timed out/i;

export async function withRetry<T>(fn: () => Promise<T>, tries = 3, delayMs = 1500): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || !TRANSIENT.test(err instanceof Error ? err.message : String(err))) throw err;
      await new Promise((r) => setTimeout(r, delayMs * i));
    }
  }
}
