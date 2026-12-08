"use client";
import { useEffect, useState } from "react";
import { dateHourUtc, explorer, formatUsdc } from "@/lib/format";
import type { Stats } from "@/lib/stats";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function Traction() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/stats")
      .then(async (r) => {
        const body = await r.json();
        if (r.ok) setStats(body as Stats);
        else setError(body.error ?? `Request failed (${r.status})`);
      })
      .catch(() => setError("Network error. Reload to try again."));
  }, []);

  return (
    <>
      <h1 className="semiwide mt-8 max-w-2xl text-[clamp(1.6rem,3.4vw,2.4rem)] leading-tight font-extrabold">Who trades on Strike, read from the chain</h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">
        Every trade pays the house 1% into the treasury&rsquo;s USDC account, so that account&rsquo;s history lists every trade. These numbers
        are computed from it on each refresh (every 10 minutes); the team&rsquo;s and the keeper&rsquo;s own wallets are counted apart.
      </p>
      {!stats ? (
        <p className="py-16 text-muted">{error ?? "Reading the treasury's history from devnet…"}</p>
      ) : (
        <>
          <dl className="mt-10 grid max-w-3xl grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label="Traders" value={String(stats.traders)} />
            <Stat label="Trades" value={String(stats.trades)} />
            <Stat label="Volume, mUSDC" value={formatUsdc(stats.volume)} />
            <Stat label="Earned by the house, mUSDC" value={formatUsdc(stats.fees)} />
          </dl>
          <p className="mt-4 text-sm text-muted">
            Also {stats.parlayTrades} parlay leg{stats.parlayTrades === 1 ? "" : "s"} and {stats.teamTrades} team trade{stats.teamTrades === 1 ? "" : "s"}, not counted above.
            Scanned {stats.scanned} treasury transactions{stats.firstTrade ? `; trades since ${dateHourUtc(stats.firstTrade)}` : ""}.
          </p>

          <section className="mt-14">
            <h2 className="semiwide text-xl font-extrabold">Leaderboard</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Profit counts settled rounds only: winning tokens redeem at 1 mUSDC, minus what the trades cost. Calibration is the Brier score of
              the prices paid (0 is perfect, 0.25 is a coin flip), shown from three settled trades.
            </p>
            {stats.leaders.length === 0 ? (
              <p className="mt-6 text-muted">No trades yet. Place one and come back in ten minutes.</p>
            ) : (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
                  <thead className="text-sm text-muted">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-4 font-medium">#</th>
                      <th className="py-2 pr-4 font-medium">Wallet</th>
                      <th className="py-2 pr-4 font-medium">Profit, mUSDC</th>
                      <th className="py-2 pr-4 font-medium">Calibration</th>
                      <th className="py-2 pr-4 font-medium">Trades</th>
                      <th className="py-2 font-medium">Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.leaders.slice(0, 25).map((l, i) => (
                      <tr key={l.wallet} className="border-b border-line/70">
                        <td className="py-3 pr-4 text-muted">{i + 1}</td>
                        <td className="py-3 pr-4 font-mono text-sm">
                          <a href={explorer(l.wallet)} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4">
                            {short(l.wallet)}
                          </a>
                        </td>
                        <td className={`py-3 pr-4 font-semibold ${l.pnl > 0 ? "text-up" : l.pnl < 0 ? "text-down" : ""}`}>
                          {l.pnl > 0 ? "+" : ""}
                          {formatUsdc(l.pnl)}
                        </td>
                        <td className="py-3 pr-4">{l.brier === null ? "—" : l.brier.toFixed(3)}</td>
                        <td className="py-3 pr-4">{l.trades}</td>
                        <td className="py-3">{formatUsdc(l.volume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {stats.recent.length > 0 && (
            <section className="mt-14">
              <h2 className="semiwide text-xl font-extrabold">Latest trades</h2>
              <ul className="mt-4 grid gap-2 text-[15px]">
                {stats.recent.map((t) => (
                  <li key={`${t.signature}${t.wallet}`} className="flex flex-wrap gap-x-3">
                    <span className="text-muted">{dateHourUtc(t.time)}</span>
                    <span className="font-mono text-sm">{short(t.wallet)}</span>
                    <span>
                      {formatUsdc(t.usdc)} mUSDC {t.side === "up" ? "Up" : "Down"} on {t.symbol}
                      {t.level !== null && ` (level ${t.level > 0 ? "+" : ""}${t.level / 100}%)`}
                    </span>
                    <a href={explorer(t.signature, "tx")} target="_blank" rel="noreferrer" className="text-strike underline underline-offset-4">
                      tx
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="wide mt-1 text-2xl font-extrabold">{value}</dd>
    </div>
  );
}
