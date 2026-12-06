/** One line for a human when a log entry needs attention; null for routine entries. */
export function alertText(entry: Record<string, unknown>): string | null {
  if (entry.warning === "treasury_low") return `Strike keeper: treasury low, ${entry.runwayHours} h of rounds left (${entry.treasurySol} SOL)`;
  if (entry.event === "tick_failed") return `Strike keeper: tick failed: ${entry.error}`;
  if (entry.event === "fair_open_failed") return `Strike keeper: fair-price open failed at ${entry.t0}, opening at 50%: ${entry.error}`;
  if (entry.ok === false) return `Strike keeper: ${entry.action} ${entry.symbol ?? ""} ${entry.t0} failed: ${entry.error}`;
  return null;
}

/** Posts to a Discord or Slack style webhook (both fields are sent). Never throws: alerts must not stop the keeper. */
export async function sendAlert(url: string, text: string, fetchFn: typeof fetch = fetch): Promise<void> {
  const body = text.slice(0, 1500);
  await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: body, text: body }) }).catch(() => {});
}
