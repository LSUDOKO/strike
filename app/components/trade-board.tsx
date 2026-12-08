"use client";
import { useState } from "react";
import Link from "next/link";
import { VOL_BAND_BPS, fairUpProbability } from "@strike/sdk/browser";
import { useBoard, useHistory, useNow, usePrices, useVols } from "@/lib/hooks";
import {
  countdown,
  dateHourUtc,
  explorer,
  formatPct,
  formatPrice,
  hourUtc,
  sideName,
  timeUtc,
  untilLong,
} from "@/lib/format";
import { HedgePanel } from "./hedge-panel";
import { ParlayPanel } from "./parlay-panel";
import { TradePanel, type Side } from "./trade-panel";
import { LevelPanel } from "./level-panel";
import { PriceChart, Sparkline } from "./price-chart";
import { isHourly, type RoundView } from "@/lib/types";

/** Length of the optional short rounds (SHORT_ROUND_SECS in the program). */
const QUARTER = 900;

type Market = "hour" | "quarter" | "move" | "level";
const MARKETS: {
  id: Market;
  label: string;
  has: (r: RoundView, hour: number) => boolean;
}[] = [
  { id: "hour", label: "Hourly", has: isHourly },
  {
    id: "quarter",
    label: "15 minutes",
    has: (r) => r.level === null && r.endTs - r.t0 === QUARTER,
  },
  {
    id: "move",
    label: "Big move",
    has: (r, hour) => r.vol && r.endTs - r.t0 === hour,
  },
  { id: "level", label: "Levels", has: (r) => r.level !== null },
];
type Ticket = "bet" | "hedge" | "ride" | "new";

const two = (n: number) => String(n).padStart(2, "0");
const clock = (s: number) =>
  s >= 3600
    ? untilLong(s)
    : `${two(Math.floor(Math.max(0, s) / 60))}:${two(Math.max(0, s) % 60)}`;
const card =
  "rounded-2xl border border-line/70 bg-paper shadow-[0_8px_30px_rgba(14,15,20,0.06)]";

export function TradeBoard() {
  const { data: board, error } = useBoard();
  const { data: prices } = usePrices();
  const { data: history } = useHistory();
  const { data: vols } = useVols();
  const now = useNow();
  const [symbol, setSymbol] = useState("SOL");
  const [side, setSide] = useState<Side>("up");
  const [amount, setAmount] = useState("10");
  const [market, setMarket] = useState<Market>("hour");
  const [levelPick, setLevelPick] = useState<string | null>(null);
  const [suggested, setSuggested] = useState(-100);
  const [ticket, setTicket] = useState<Ticket>("bet");
  const [lower, setLower] = useState<"rounds" | "how">("rounds");
  // Live prices since the page opened, appended to the two-minute history so the line moves.
  const [ticks, setTicks] = useState<Record<string, [number, number][]>>({});
  const [seen, setSeen] = useState(prices);
  if (prices && prices !== seen) {
    setSeen(prices);
    setTicks((t) => {
      const next = { ...t };
      for (const [s, p] of Object.entries(prices)) {
        const row = next[s] ?? [];
        if (row.at(-1)?.[0] !== p.publishTime)
          next[s] = [
            ...row,
            [p.publishTime, p.price] as [number, number],
          ].slice(-1500);
      }
      return next;
    });
  }

  if (!board || now === 0)
    return (
      <p className={`${card} px-6 py-24 text-center text-muted`}>
        {error ?? "Loading rounds from devnet…"}
      </p>
    );

  const series = (s: string) => {
    const h = history?.[s] ?? [];
    const last = h.at(-1)?.[0] ?? 0;
    return [...h, ...(ticks[s] ?? []).filter(([t]) => t > last)];
  };
  const hourlyOf = (s: string) =>
    board.rounds.find(
      (x) =>
        x.symbol === s &&
        isHourly(x, board.roundSecs) &&
        x.t0 <= now &&
        now < x.endTs,
    );
  const ofSymbol = board.rounds.filter((r) => r.symbol === symbol);
  // Levels are always offered: anyone can open one.
  const offered = MARKETS.filter(
    (m) =>
      m.id === "hour" ||
      m.id === "level" ||
      ofSymbol.some((r) => m.has(r, board.roundSecs)),
  );
  const pick = offered.find((m) => m.id === market) ?? MARKETS[0];
  const secs = pick.id === "quarter" ? QUARTER : board.roundSecs;
  const rounds = ofSymbol.filter((r) => pick.has(r, board.roundSecs));
  const levelsLive =
    pick.id === "level"
      ? rounds
          .filter((r) => r.status === "open" && now < r.endTs)
          .sort((a, b) => a.endTs - b.endTs)
      : [];
  const live =
    pick.id === "level"
      ? (levelsLive.find((r) => r.round === levelPick) ?? levelsLive[0])
      : rounds.find((r) => r.t0 <= now && now < r.endTs);
  const ending = rounds.find((r) => r.status === "open" && now >= r.endTs);
  const finished = rounds.filter((r) => r.status !== "open");
  const nextHour = (Math.floor(now / secs) + 1) * secs;
  const price = prices?.[symbol]?.price ?? null;
  const plain = live && !live.vol && live.level === null;
  const tickets: { id: Ticket; label: string }[] =
    pick.id === "level"
      ? [
          ...(live ? [{ id: "bet" as const, label: "Up / Down" }] : []),
          { id: "new", label: "New level" },
        ]
      : [
          { id: "bet", label: live?.vol ? "Moves / Stays" : "Up / Down" },
          ...(plain
            ? [
                { id: "hedge" as const, label: "Hedge" },
                { id: "ride" as const, label: "Let it ride" },
              ]
            : []),
        ];
  const tab = tickets.find((t) => t.id === ticket)?.id ?? tickets[0].id;
  const fair =
    live && !live.vol && price !== null && vols?.[symbol]
      ? fairUpProbability(price, live.strike, vols[symbol]!, live.endTs - now)
      : null;
  const move = live && price !== null ? price / live.strike - 1 : null;
  const blink = `https://dial.to/?action=${encodeURIComponent(`solana-action:${window.location.origin}/api/actions/bet?symbol=${symbol}`)}&cluster=devnet`;
  const choose = (s: string, m: Market = "hour") => {
    setSymbol(s);
    setMarket(m);
  };

  return (
    <div className="grid grid-cols-1 gap-3">
      {/* Ticker: every asset's price and its move since this hour opened. */}
      <div
        className={`${card} flex gap-1 overflow-x-auto px-2 py-2 [scrollbar-width:none]`}
        role="tablist"
        aria-label="Asset"
      >
        {board.assets.map((a) => {
          const p = prices?.[a.symbol]?.price;
          const open = hourlyOf(a.symbol)?.strike;
          const ch = p && open ? p / open - 1 : null;
          const on = a.symbol === symbol;
          return (
            <button
              key={a.symbol}
              role="tab"
              aria-selected={on}
              onClick={() => choose(a.symbol, market)}
              title="Move since the hour opened"
              className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-sm transition-colors ${on ? "bg-card" : "hover:bg-card/70"}`}
            >
              <Coin symbol={a.symbol} />
              <span className="font-semibold">{a.symbol}</span>
              <span className="tabular-nums">{p ? formatPrice(p) : "…"}</span>
              {ch !== null && (
                <span
                  className={`tabular-nums ${ch >= 0 ? "text-up" : "text-down"}`}
                >
                  ({formatPct(ch, true)})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Phones: chart, ticket, markets, record. Desktop: markets | chart over record | ticket. */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[250px_minmax(0,1fr)_340px] lg:items-start">
        {/* Left: markets, the round's numbers, sharing. */}
        <aside className="order-3 grid gap-3 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className={`${card} p-3`}>
            <p className="border-b border-line px-1 pb-2 text-sm font-semibold">
              Markets / Rounds
            </p>
            <ul className="mt-2 grid gap-0.5">
              {board.assets.map((a) => {
                const on = a.symbol === symbol;
                const r = hourlyOf(a.symbol);
                const kinds = MARKETS.filter(
                  (m) =>
                    m.id === "hour" ||
                    m.id === "level" ||
                    board.rounds.some(
                      (x) => x.symbol === a.symbol && m.has(x, board.roundSecs),
                    ),
                );
                return (
                  <li key={a.symbol}>
                    <button
                      onClick={() => choose(a.symbol)}
                      className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm ${on ? "bg-card font-semibold" : "hover:bg-card/70"}`}
                    >
                      <Coin symbol={a.symbol} />
                      <span className="flex-1">
                        {a.symbol}{" "}
                        {on
                          ? "(Hourly)"
                          : r
                            ? hourUtc(r.endTs).replace(" UTC", "")
                            : ""}
                      </span>
                      <Sparkline
                        points={series(a.symbol)}
                        up={
                          (prices?.[a.symbol]?.price ?? 0) >= (r?.strike ?? 0)
                        }
                      />
                      {on && (
                        <span
                          className="h-2 w-2 rounded-full bg-up"
                          aria-hidden
                        />
                      )}
                    </button>
                    {on && (
                      <ul className="mt-0.5 mb-1 ml-5 border-l border-line pl-2">
                        {kinds.map((m) => {
                          const lr = board.rounds.find(
                            (x) =>
                              x.symbol === a.symbol &&
                              m.has(x, board.roundSecs) &&
                              x.t0 <= now &&
                              now < x.endTs,
                          );
                          return (
                            <li key={m.id}>
                              <button
                                onClick={() => setMarket(m.id)}
                                aria-current={pick.id === m.id}
                                className="flex w-full justify-between rounded-lg px-2 py-1.5 text-left text-[13px] text-muted hover:text-ink aria-[current=true]:bg-card aria-[current=true]:text-ink"
                              >
                                <span>{m.label}</span>
                                <span className="tabular-nums">
                                  {m.id === "level"
                                    ? "open one"
                                    : lr
                                      ? `ends ${hourUtc(lr.endTs).replace(" UTC", "")}`
                                      : "–"}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {live && (
            <div className={`${card} p-4 text-[13px]`}>
              <p className="mb-2 text-sm font-semibold">Round stats</p>
              <dl className="grid gap-1.5">
                <Stat k="Trading ends in" v={clock(live.endTs - now - 5)} />
                {fair !== null && (
                  <Stat
                    k="Model fair value"
                    v={
                      <span className={fair >= 0.5 ? "text-up" : "text-down"}>
                        Up {Math.round(fair * 100)}%
                      </span>
                    }
                    hint="From the price, the strike, the time left and the last 8 hours of Pyth volatility; a reference, not advice"
                  />
                )}
                {live.pUp !== null && (
                  <Stat
                    k="Pool ratio"
                    v={
                      <>
                        <span className="text-up">
                          {Math.round(live.pUp * 100)}% {sideName(live, "up")}
                        </span>{" "}
                        /{" "}
                        <span className="text-down">
                          {100 - Math.round(live.pUp * 100)}%{" "}
                          {sideName(live, "down")}
                        </span>
                      </>
                    }
                  />
                )}
                <Stat
                  k="Strike published"
                  v={`${timeUtc(live.strikePublishTime)} UTC`}
                />
              </dl>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
            <a
              href={blink}
              target="_blank"
              rel="noreferrer"
              className={`${card} flex items-center justify-center gap-1.5 py-2.5 hover:border-ink`}
            >
              ⚡ Share Blink
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              className={`${card} flex items-center justify-center gap-1.5 py-2.5 hover:border-ink`}
              href={`https://x.com/intent/post?text=${encodeURIComponent(
                live
                  ? `Will ${symbol} close above ${formatPrice(live.strike)} at ${hourUtc(live.endTs)}? Up is at ${Math.round((live.pUp ?? 0.5) * 100)}% on Strike.`
                  : `Hourly ${symbol} markets on Strike.`,
              )}&url=${encodeURIComponent(blink)}`}
            >
              𝕏 Post on X
            </a>
          </div>
        </aside>

        {/* Centre: the question, the chart, the record. */}
        <div className="order-1 grid min-w-0 gap-3 lg:order-none lg:col-start-2 lg:row-start-1">
          {pick.id === "level" && levelsLive.length > 0 && (
            <div
              className={`${card} flex gap-2 overflow-x-auto p-2 [scrollbar-width:none]`}
              role="listbox"
              aria-label="Level rounds"
            >
              {levelsLive.map((r) => (
                <button
                  key={r.round}
                  role="option"
                  aria-selected={r.round === live?.round}
                  onClick={() => setLevelPick(r.round)}
                  className={`shrink-0 rounded-xl px-3 py-2 text-left text-[13px] ${r.round === live?.round ? "bg-ink text-paper" : "bg-card hover:bg-line/60"}`}
                >
                  <strong>Above {formatPrice(r.strike)}</strong>
                  <span className="block opacity-75">
                    {hourUtc(r.endTs)} · Up{" "}
                    {r.pUp === null ? "?" : Math.round(r.pUp * 100)}%
                  </span>
                </button>
              ))}
            </div>
          )}

          {live ? (
            <>
              <div
                className={`${card} flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4`}
              >
                <h2 className="min-w-[14rem] flex-1 text-lg leading-snug font-semibold">
                  {live.vol
                    ? `Will ${symbol} close more than ${VOL_BAND_BPS / 100}% away from ${formatPrice(live.strike)} at ${hourUtc(live.endTs)}?`
                    : `Will ${symbol} close above ${formatPrice(live.strike)} at ${dateHourUtc(live.endTs)}?`}
                </h2>
                <div>
                  <p
                    className={`text-2xl font-bold tabular-nums ${move === null || live.vol ? "" : move > 0 ? "text-up" : "text-down"}`}
                  >
                    {price !== null ? formatPrice(price) : "…"}
                  </p>
                  {move !== null && (
                    <p
                      className={`text-[13px] tabular-nums ${move > 0 ? "text-up" : "text-down"}`}
                    >
                      {move > 0 ? "▲" : "▼"} {formatPct(move, true)}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[13px] text-muted">Strike</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {formatPrice(live.strike)}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] text-muted">Time remaining</p>
                  <p className="mt-0.5 inline-block rounded-lg bg-card px-2.5 py-0.5 text-lg font-semibold tabular-nums">
                    {clock(live.endTs - now)}
                  </p>
                </div>
              </div>

              <div className={`${card} px-4 pt-5 pb-4 sm:px-5`}>
                <PriceChart
                  points={series(symbol)}
                  lines={
                    live.vol
                      ? [
                          live.strike * (1 - VOL_BAND_BPS / 10000),
                          live.strike * (1 + VOL_BAND_BPS / 10000),
                        ]
                      : [live.strike]
                  }
                  start={
                    live.level !== null
                      ? Math.max(live.t0, now - 3600)
                      : live.t0
                  }
                  end={
                    live.level !== null && live.endTs - now > 3600
                      ? now + 900
                      : live.endTs
                  }
                  now={now}
                  shade={!live.vol}
                />
              </div>
            </>
          ) : pick.id === "level" ? (
            <div className={`${card} px-6 py-10`}>
              <h2 className="text-xl font-semibold">
                No {symbol} level round is open
              </h2>
              <p className="mt-2 text-[15px] text-muted">
                Open the first one with the form on the right: pick a price near{" "}
                {symbol}&rsquo;s and an hour up to a day ahead.
              </p>
            </div>
          ) : (
            <div className={`${card} px-6 py-10`}>
              <h2 className="text-xl font-semibold">
                {ending
                  ? `${symbol}'s ${hourUtc(ending.t0)} round is settling`
                  : `No ${symbol} round is open right now`}
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                {ending
                  ? `Waiting for the first Pyth price at or after ${hourUtc(ending.endTs)}. Anyone can settle the round once it is published; the keeper usually does within a minute.`
                  : `Rounds open in the first two minutes of each ${secs === QUARTER ? "quarter hour" : "hour"}. The next ${symbol} round opens at ${hourUtc(nextHour)}, in ${countdown(nextHour - now)}.`}
              </p>
            </div>
          )}
        </div>

        <div
          className={`${card} order-4 min-w-0 lg:order-none lg:col-start-2 lg:row-start-2`}
        >
          <div
            role="tablist"
            className="flex items-center gap-5 overflow-x-auto border-b border-line px-5 text-sm whitespace-nowrap [scrollbar-width:none]"
          >
            {(
              [
                ["rounds", "Earlier rounds"],
                ["how", "How it settles"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={lower === id}
                onClick={() => setLower(id)}
                className={`-mb-px border-b-2 py-3 ${lower === id ? "border-ink font-semibold" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
            <Link href="/portfolio" className="py-3 text-muted hover:text-ink">
              Your positions ↗
            </Link>
            <span
              className="ml-auto hidden gap-1 sm:flex"
              title="Last 10 results, newest first"
            >
              {finished.slice(0, 10).map((r) => (
                <span
                  key={r.round}
                  className={`h-2.5 w-2.5 rounded-full ${r.outcome === "up" ? "bg-up" : r.outcome === "down" ? "bg-down" : "bg-line"}`}
                />
              ))}
            </span>
          </div>
          {lower === "rounds" ? (
            <Earlier rounds={finished.slice(0, 8)} />
          ) : (
            <div className="px-5 py-4 text-[14px] leading-relaxed text-muted">
              {live ? (
                <p>
                  {live.level !== null
                    ? `Someone opened this round at ${timeUtc(live.t0)} UTC; the level is the Pyth price published at ${timeUtc(live.strikePublishTime)}, ${live.level > 0 ? "plus" : "minus"} ${Math.abs(live.level) / 100}%.`
                    : `The strike is the first Pyth price published at or after ${hourUtc(live.t0)} (it landed at ${timeUtc(live.strikePublishTime)}).`}{" "}
                  The close is the first one at or after {hourUtc(live.endTs)},
                  read on-chain by anyone who settles the round. Trading stops
                  five seconds before the close; winning shares pay 1 mUSDC
                  each.
                </p>
              ) : (
                <p>
                  Each round&rsquo;s strike and close are Pyth prices read
                  on-chain by the program; anyone can settle a round once its
                  close is published.
                </p>
              )}
              <p className="mt-2">
                <Link
                  href="/rounds"
                  className="font-semibold text-strike underline underline-offset-4"
                >
                  Every settled round, with its prices
                </Link>
              </p>
            </div>
          )}
        </div>

        {/* Right: the ticket. */}
        <aside
          className={`${card} order-2 p-4 lg:order-none lg:col-start-3 lg:row-span-2 lg:row-start-1`}
        >
          <div
            role="tablist"
            aria-label="Ticket"
            className="mb-4 grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-card p-1 text-[13px] font-semibold"
          >
            {tickets.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTicket(t.id)}
                className={`rounded-lg px-2 py-1.5 whitespace-nowrap ${tab === t.id ? "bg-paper shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === "bet" && live && (
            <TradePanel
              round={live}
              collateralMint={board.collateralMint}
              tradable={live.endTs - now > 5}
              side={side}
              setSide={setSide}
              amount={amount}
              setAmount={setAmount}
            />
          )}
          {tab === "bet" && !live && (
            <p className="py-6 text-center text-sm text-muted">
              No round to trade right now.
            </p>
          )}
          {tab === "hedge" && live && (
            <HedgePanel
              symbol={symbol}
              round={live}
              price={price}
              onUse={(s, usdc) => {
                setSide(s);
                setAmount(String(usdc));
                setTicket("bet");
              }}
              onLevel={(offset) => {
                setSuggested(offset);
                setMarket("level");
                setTicket("new");
              }}
            />
          )}
          {tab === "ride" && (
            <ParlayPanel
              symbols={board.assets
                .filter((a) => a.active)
                .map((a) => a.symbol)}
            />
          )}
          {tab === "new" && (
            <LevelPanel
              key={suggested}
              symbol={symbol}
              price={price}
              now={now}
              roundSecs={board.roundSecs}
              initialOffset={suggested}
              onOpened={() => setTicket("bet")}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function Stat({
  k,
  v,
  hint,
}: {
  k: string;
  v: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted" title={hint}>
        {k}
        {hint && <span className="ml-1 cursor-help">ⓘ</span>}
      </dt>
      <dd className="text-right font-medium tabular-nums">{v}</dd>
    </div>
  );
}

const COIN: Record<string, string> = {
  SOL: "bg-gradient-to-br from-[#9945ff] to-[#14f195]",
  BTC: "bg-[#f7931a]",
  ETH: "bg-[#627eea]",
};

/** A small coloured disc with the asset's initial. */
function Coin({ symbol }: { symbol: string }) {
  return (
    <span
      aria-hidden
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white ${COIN[symbol] ?? "bg-muted"}`}
    >
      {symbol[0]}
    </span>
  );
}

/** Finished rounds of the selected market, compact. The full table lives on /rounds. */
function Earlier({ rounds }: { rounds: RoundView[] }) {
  if (rounds.length === 0)
    return (
      <p className="px-5 py-6 text-sm text-muted">
        No round has settled yet. The first result appears here after its hour
        ends.
      </p>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-[13px]">
        <thead className="bg-card/60 text-muted">
          <tr>
            <th className="px-5 py-2 font-medium">Hour</th>
            <th className="py-2 pr-4 font-medium">Strike</th>
            <th className="py-2 pr-4 font-medium">Close</th>
            <th className="py-2 pr-4 font-medium">Result</th>
            <th className="py-2 pr-5 text-right font-medium">On-chain</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => {
            const m = r.settle === null ? null : r.settle / r.strike - 1;
            const up = r.outcome === "up";
            return (
              <tr key={r.round} className="border-t border-line/70">
                <td className="px-5 py-2.5 whitespace-nowrap">
                  {dateHourUtc(r.level === null ? r.t0 : r.endTs)}
                </td>
                <td className="py-2.5 pr-4 tabular-nums">
                  {formatPrice(r.strike)}
                </td>
                <td className="py-2.5 pr-4 tabular-nums">
                  {r.settle === null ? (
                    <span className="text-muted">Waiting for Pyth</span>
                  ) : (
                    formatPrice(r.settle)
                  )}
                </td>
                <td className="py-2.5 pr-4">
                  {r.outcome ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${up ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}
                    >
                      {up ? "▲" : "▼"} {sideName(r, up ? "up" : "down")}{" "}
                      {m !== null && (
                        <span className="font-normal">
                          {formatPct(m, true)}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted">Open</span>
                  )}
                </td>
                <td className="py-2.5 pr-5 text-right whitespace-nowrap">
                  <a
                    className="hover:underline"
                    href={explorer(r.round)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Round ↗
                  </a>
                  <a
                    className="ml-3 hover:underline"
                    href={explorer(r.market)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Market ↗
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
