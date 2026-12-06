"use client";
import { useState } from "react";
import { VOL_BAND_BPS, fairUpProbability } from "@strike/sdk/browser";
import { useBoard, useNow, usePrices, useVols } from "@/lib/hooks";
import { countdown, formatPrice, hourUtc, timeUtc } from "@/lib/format";
import { HourDial } from "./hour-dial";
import { RoundList } from "./round-list";
import { HedgePanel } from "./hedge-panel";
import { ParlayPanel } from "./parlay-panel";
import { TradePanel, type Side } from "./trade-panel";
import { isHourly, type RoundView } from "@/lib/types";

/** Length of the optional short rounds (SHORT_ROUND_SECS in the program). */
const QUARTER = 900;

type Market = "hour" | "quarter" | "move";
const MARKETS: { id: Market; label: string; has: (r: RoundView, hour: number) => boolean }[] = [
  { id: "hour", label: "1 hour", has: isHourly },
  { id: "quarter", label: "15 minutes", has: (r) => r.endTs - r.t0 === QUARTER },
  { id: "move", label: "Big move", has: (r, hour) => r.vol && r.endTs - r.t0 === hour },
];

export function TradeBoard() {
  const { data: board, error } = useBoard();
  const { data: prices } = usePrices();
  const { data: vols } = useVols();
  const now = useNow();
  const [symbol, setSymbol] = useState("SOL");
  const [side, setSide] = useState<Side>("up");
  const [amount, setAmount] = useState("10");
  const [market, setMarket] = useState<Market>("hour");

  if (!board || now === 0) return <p className="py-24 text-muted">{error ?? "Loading rounds from devnet…"}</p>;

  const ofSymbol = board.rounds.filter((r) => r.symbol === symbol);
  const offered = MARKETS.filter((m) => m.id === "hour" || ofSymbol.some((r) => m.has(r, board.roundSecs)));
  const pick = offered.find((m) => m.id === market) ?? MARKETS[0];
  const secs = pick.id === "quarter" ? QUARTER : board.roundSecs;
  const rounds = ofSymbol.filter((r) => pick.has(r, board.roundSecs));
  const live = rounds.find((r) => r.t0 <= now && now < r.endTs);
  const ending = rounds.find((r) => r.status === "open" && now >= r.endTs);
  const finished = rounds.filter((r) => r.status !== "open");
  const nextHour = (Math.floor(now / secs) + 1) * secs;
  const price = prices?.[symbol]?.price ?? null;

  return (
    <>
      <div role="tablist" aria-label="Asset" className="mt-6 grid grid-cols-3 gap-2 sm:max-w-xl">
        {board.assets.map((a) => {
          const r = board.rounds.find(
            (x) => x.symbol === a.symbol && MARKETS[0].has(x, board.roundSecs) && x.t0 <= now && now < x.endTs,
          );
          const on = a.symbol === symbol;
          return (
            <button
              key={a.symbol}
              role="tab"
              aria-selected={on}
              onClick={() => setSymbol(a.symbol)}
              className={`rounded-2xl px-4 py-3 text-left transition-colors ${on ? "bg-ink text-paper" : "bg-card text-ink hover:bg-line/60"}`}
            >
              <span className="wide block text-xl font-black">{a.symbol}</span>
              <span className={`block text-sm ${on ? "text-paper/75" : "text-muted"}`}>
                {prices?.[a.symbol] ? formatPrice(prices[a.symbol].price) : "…"}
              </span>
              <span className={`block text-xs ${on ? "text-paper/60" : "text-muted"}`}>
                {r?.pUp != null ? `Up ${Math.round(r.pUp * 100)}%` : "No round open"}
              </span>
            </button>
          );
        })}
      </div>

      {offered.length > 1 && (
        <div role="tablist" aria-label="Market" className="mt-3 inline-flex rounded-full bg-card p-1 text-sm font-semibold">
          {offered.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={pick.id === m.id}
              onClick={() => setMarket(m.id)}
              className={`rounded-full px-4 py-1.5 ${pick.id === m.id ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {live ? (
        <div className="mt-10 grid items-start gap-10 md:grid-cols-[1fr_380px]">
          <div>
            <h1 className="semiwide max-w-xl text-[clamp(1.6rem,3.4vw,2.4rem)] leading-tight font-extrabold">
              {live.vol
                ? `Will ${symbol} close more than ${VOL_BAND_BPS / 100}% away from ${formatPrice(live.strike)} at ${hourUtc(live.endTs)}?`
                : `Will ${symbol} close above ${formatPrice(live.strike)} at ${hourUtc(live.endTs)}?`}
            </h1>
            <div className="mt-8">
              <HourDial progress={(now - live.t0) / (live.endTs - live.t0)} price={price} strike={live.strike} symbol={symbol} />
            </div>
            <p className="mx-auto mt-6 max-w-md text-center text-[15px] leading-relaxed text-muted">
              Trading closes in <strong className="text-ink">{countdown(live.endTs - now)}</strong>. The strike is the first Pyth price
              published at or after {hourUtc(live.t0)} (it landed at {timeUtc(live.strikePublishTime)}). The close is the first one at or after{" "}
              {hourUtc(live.endTs)}, read on-chain by anyone who settles the round.
            </p>
            <p className="mt-4 text-center text-sm">
              <a
                className="font-semibold text-strike underline underline-offset-4"
                target="_blank"
                rel="noreferrer"
                href={`https://dial.to/?action=${encodeURIComponent(`solana-action:${window.location.origin}/api/actions/bet?symbol=${symbol}`)}&cluster=devnet`}
              >
                Share this round as a Blink
              </a>
              <span className="text-muted"> or </span>
              <a
                className="font-semibold text-strike underline underline-offset-4"
                target="_blank"
                rel="noreferrer"
                href={`https://x.com/intent/post?text=${encodeURIComponent(
                  `Will ${symbol} close above ${formatPrice(live.strike)} at ${hourUtc(live.endTs)}? Up is at ${Math.round((live.pUp ?? 0.5) * 100)}% on Strike.`,
                )}&url=${encodeURIComponent(`https://dial.to/?action=${encodeURIComponent(`solana-action:${window.location.origin}/api/actions/bet?symbol=${symbol}`)}&cluster=devnet`)}`}
              >
                post it on X
              </a>
            </p>
            <FairValue pool={live.pUp} fair={!live.vol && price !== null && vols?.[symbol] ? fairUpProbability(price, live.strike, vols[symbol]!, live.endTs - now) : null} />
          </div>
          <div className="grid gap-6">
            <TradePanel
              round={live}
              collateralMint={board.collateralMint}
              tradable={live.endTs - now > 5}
              side={side}
              setSide={setSide}
              amount={amount}
              setAmount={setAmount}
            />
            {!live.vol && <HedgePanel
              symbol={symbol}
              round={live}
              price={price}
              onUse={(s, usdc) => {
                setSide(s);
                setAmount(String(usdc));
                document.querySelector('[aria-label="Place a bet"]')?.scrollIntoView({ block: "nearest" });
              }}
            />}
            {!live.vol && <ParlayPanel symbols={board.assets.filter((a) => a.active).map((a) => a.symbol)} />}
          </div>
        </div>
      ) : (
        <div className="mt-12 max-w-xl">
          <h1 className="semiwide text-[clamp(1.6rem,3.4vw,2.4rem)] leading-tight font-extrabold">
            {ending ? `${symbol}'s ${hourUtc(ending.t0)} round is settling` : `No ${symbol} round is open right now`}
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-muted">
            {ending
              ? `Waiting for the first Pyth price at or after ${hourUtc(ending.endTs)}. Anyone can settle the round once it is published; the keeper usually does within a minute.`
              : `Rounds open in the first two minutes of each ${secs === QUARTER ? "quarter hour" : "hour"}. The next ${symbol} round opens at ${hourUtc(nextHour)}, in ${countdown(nextHour - now)}.`}
          </p>
        </div>
      )}

      <section className="mt-16">
        <h2 className="semiwide text-xl font-extrabold">Earlier {symbol} rounds</h2>
        <div className="mt-4">
          <RoundList rounds={finished.slice(0, 8)} />
        </div>
      </section>
    </>
  );
}

/** The model's Up probability beside the pool's, so a trader can see which side looks cheap. */
function FairValue({ pool, fair }: { pool: number | null; fair: number | null }) {
  if (pool === null || fair === null) return null;
  const gap = fair - pool;
  const pct = (p: number) => `${Math.round(p * 100)}%`;
  return (
    <p className="mx-auto mt-4 max-w-md rounded-2xl bg-card px-4 py-3 text-center text-[15px] leading-relaxed">
      Model fair value <strong>Up {pct(fair)}</strong>, pool <strong>Up {pct(pool)}</strong>.{" "}
      <span className="text-muted">
        {Math.abs(gap) < 0.03 ? "They agree." : `${gap > 0 ? "Up" : "Down"} looks cheap by ${Math.round(Math.abs(gap) * 100)} points.`} From the
        price, the strike, the time left and the last 8 hours of Pyth volatility; a reference, not advice.
      </span>
    </p>
  );
}
