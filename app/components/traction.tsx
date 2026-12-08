"use client";
import { useEffect, useState } from "react";
import { dateHourUtc, explorer, formatUsdc } from "@/lib/format";
import type { StatsView } from "@/lib/stats";
import { PageHead } from "./page-head";
import { Coin, Icon, InfoStrip, Segmented, StatCard, card, short } from "./ui";

/** Two hues from the address, so a wallet keeps its colour everywhere. */
function Avatar({ wallet }: { wallet: string }) {
  const h = [...wallet].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden
      className="h-6 w-6 shrink-0 rounded-full"
      style={{
        background: `linear-gradient(135deg, hsl(${h} 75% 62%), hsl(${(h + 90) % 360} 75% 52%))`,
      }}
    />
  );
}

export function Traction() {
  const [stats, setStats] = useState<StatsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<"all" | "day" | "week">("all");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/stats")
      .then(async (r) => {
        const body = await r.json();
        if (r.ok) setStats(body as StatsView);
        else setError(body.error ?? `Request failed (${r.status})`);
      })
      .catch(() => setError("Network error. Reload to try again."));
  }, []);

  const copy = (w: string) => {
    navigator.clipboard.writeText(w).then(() => {
      setCopied(w);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const head = (
    <PageHead
      title="Leaderboard"
      sub="On-chain trading performance and protocol statistics"
    >
      Who trades on Strike, read from the chain. Every trade pays the house 1%
      into the treasury&rsquo;s USDC account, so that account&rsquo;s history
      lists every trade. These numbers are computed from it on each refresh
      (every 10 minutes); the team&rsquo;s and the keeper&rsquo;s own wallets
      are counted apart.
    </PageHead>
  );
  if (!stats)
    return (
      <>
        {head}
        <p className="py-16 text-muted">
          {error ?? "Reading the treasury's history from devnet…"}
        </p>
      </>
    );

  const leaders = (
    range === "day" ? stats.day : range === "week" ? stats.week : stats.leaders
  ).filter((l) => l.wallet.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      {head}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Traders"
          icon="users"
          value={String(stats.traders)}
          foot="Wallets that traded"
        />
        <StatCard
          label="Trades"
          icon="swap"
          value={String(stats.trades)}
          foot="Buys and sells"
        />
        <StatCard
          label="Volume, mUSDC"
          icon="bars"
          value={formatUsdc(stats.volume)}
          foot="Cumulative"
        />
        <StatCard
          label="Earned by the house, mUSDC"
          icon="receipt"
          value={formatUsdc(stats.fees)}
          foot="1% of every trade"
        />
      </div>
      <div className="mt-3">
        <InfoStrip
          items={[
            `${stats.parlayTrades} parlay leg${stats.parlayTrades === 1 ? "" : "s"} & ${stats.teamTrades} team trade${stats.teamTrades === 1 ? "" : "s"} excluded`,
            `${stats.scanned} treasury transactions scanned`,
            ...(stats.firstTrade
              ? [`Trades since ${dateHourUtc(stats.firstTrade)}`]
              : []),
          ]}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className={card}>
          <div className="p-5 pb-4">
            <h2 className="text-xl font-semibold">Top traders</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
              Profit counts settled rounds only: winning tokens redeem at 1
              mUSDC, minus what the trades cost. Calibration is the Brier score
              of the prices paid (0 is perfect, 0.25 is a coin flip), shown
              once a round you traded has settled.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Segmented
                label="Period"
                value={range}
                onChange={setRange}
                options={[
                  { id: "all", label: "All time" },
                  { id: "day", label: "24H" },
                  { id: "week", label: "7D" },
                ]}
              />
              <label className="flex min-w-[13rem] items-center gap-2 rounded-xl border border-line px-3 py-2 text-[14px]">
                <Icon name="search" className="h-4 w-4 text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search wallet…"
                  aria-label="Search wallet"
                  className="w-full bg-transparent outline-none"
                />
              </label>
            </div>
          </div>
          {leaders.length === 0 ? (
            <p className="border-t border-line/70 px-5 py-10 text-center text-muted">
              {query ? "No wallet matches." : "No trades in this period yet."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[14px]">
                <thead className="bg-card/60 text-[13px] text-muted">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">#</th>
                    <th className="py-2.5 pr-4 font-medium">Wallet</th>
                    <th className="py-2.5 pr-4 font-medium">Profit, mUSDC</th>
                    <th className="py-2.5 pr-4 font-medium">Calibration</th>
                    <th className="py-2.5 pr-4 text-right font-medium">
                      Trades
                    </th>
                    <th className="py-2.5 pr-5 text-right font-medium">
                      Volume
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {leaders.slice(0, 25).map((l, i) => (
                    <tr key={l.wallet} className="border-t border-line/70">
                      <td className="px-5 py-3 font-semibold">
                        {i === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[#b7791f]">
                            <Icon name="trophy" className="h-4 w-4" />
                            #1
                          </span>
                        ) : (
                          <span className="text-muted">#{i + 1}</span>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="flex items-center gap-2">
                          <Avatar wallet={l.wallet} />
                          <a
                            href={explorer(l.wallet)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-[13px] hover:underline"
                          >
                            {short(l.wallet)}
                          </a>
                          <button
                            onClick={() => copy(l.wallet)}
                            aria-label="Copy address"
                            className="text-muted hover:text-ink"
                          >
                            <Icon
                              name={copied === l.wallet ? "check" : "copy"}
                              className="h-3.5 w-3.5"
                            />
                          </button>
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-md px-2 py-0.5 font-semibold tabular-nums ${l.pnl > 0 ? "bg-up/10 text-up" : l.pnl < 0 ? "bg-down/10 text-down" : "bg-card"}`}
                        >
                          {l.pnl > 0 ? "+" : ""}
                          {formatUsdc(l.pnl)}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {l.brier === null ? (
                          <span
                            className="text-muted"
                            title="Shown after the first settled trade"
                          >
                            —
                          </span>
                        ) : (
                          <span
                            className="flex items-center gap-2 tabular-nums"
                            title="Brier score: 0 is perfect, 0.25 is a coin flip"
                          >
                            {l.brier.toFixed(3)}
                            <span className="h-1.5 w-12 overflow-hidden rounded-full bg-card">
                              <span
                                className="block h-full rounded-full bg-ink/60"
                                style={{
                                  width: `${Math.max(4, (1 - Math.min(l.brier, 0.25) / 0.25) * 100)}%`,
                                }}
                              />
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums">
                        {l.trades}
                      </td>
                      <td className="py-3 pr-5 text-right tabular-nums">
                        {formatUsdc(l.volume)} mUSDC
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={card}>
          <div className="flex items-start justify-between p-5 pb-3">
            <div>
              <h2 className="text-xl font-semibold">Latest trades</h2>
              <p className="mt-1 text-[13px] text-muted">
                Recent on-chain transactions
              </p>
            </div>
            <Icon name="live" className="h-5 w-5 text-muted" />
          </div>
          {stats.recent.length === 0 ? (
            <p className="border-t border-line/70 px-5 py-10 text-center text-muted">
              No trades yet.
            </p>
          ) : (
            <ul>
              {stats.recent.map((t) => (
                <li
                  key={`${t.signature}${t.wallet}`}
                  className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 border-t border-line/70 px-5 py-3 text-[13px]"
                >
                  <span>
                    <span className="block text-[12px] text-muted">
                      {dateHourUtc(t.time)}
                    </span>
                    <span className="font-mono">{short(t.wallet)}</span>
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-semibold ${t.side === "up" ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}
                  >
                    {t.side === "up" ? "▲ Up" : "▼ Down"}
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums">
                      {formatUsdc(t.usdc)} mUSDC
                    </span>
                    <span className="flex items-center justify-end gap-1 text-[12px] text-muted">
                      <Coin
                        symbol={t.symbol}
                        className="h-3.5 w-3.5 text-[7px]"
                      />{" "}
                      on {t.symbol}
                      {t.level !== null &&
                        ` · level ${t.level > 0 ? "+" : ""}${t.level / 100}%`}
                    </span>
                  </span>
                  <a
                    href={explorer(t.signature, "tx")}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-strike hover:underline"
                  >
                    tx ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
