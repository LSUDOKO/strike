export function formatPrice(n: number): string {
  const digits = n >= 1000 ? 2 : n >= 10 ? 3 : 4;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatUsdc(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPct(n: number, signed = false): string {
  const s = `${(n * 100).toFixed(Math.abs(n) < 0.01 ? 2 : 1)}%`;
  return signed && n > 0 ? `+${s}` : s;
}

/** What the two sides are called: Up/Down, or Moves/Stays on a volatility round. */
export function sideName(round: { vol: boolean }, side: "up" | "down"): string {
  if (round.vol) return side === "up" ? "Moves" : "Stays";
  return side === "up" ? "Up" : "Down";
}

export function hourUtc(ts: number): string {
  const d = new Date(ts * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

export function dateHourUtc(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${hourUtc(ts)}`;
}

export function timeUtc(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(11, 19);
}

export function countdown(secs: number): string {
  if (secs <= 0) return "0 s";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`;
}

/** "6 h 44 min" or "38 min": for ends hours away, where seconds are noise. */
export function untilLong(secs: number): string {
  const m = Math.max(0, Math.floor(secs / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export const explorer = (address: string, kind: "address" | "tx" = "address") =>
  `https://explorer.solana.com/${kind}/${address}?cluster=devnet`;
