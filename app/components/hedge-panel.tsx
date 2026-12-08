"use client";
import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { suggestHedge, type PerpPosition } from "@strike/sdk/browser";
import { formatPrice, formatUsdc, hourUtc } from "@/lib/format";
import type { RoundView } from "@/lib/types";
import type { Side } from "./trade-panel";

type Lookup = { wallet: string; positions?: PerpPosition[]; error?: string };

interface Props {
  symbol: string;
  round: RoundView;
  price: number | null;
  onUse: (side: Side, usdc: number) => void;
  /** Switch to level rounds with this level (bps from spot) suggested. */
  onLevel?: (offsetBps: number) => void;
}

// Reads the wallet's Phoenix perps and sizes a Strike bet against the open position in this asset.
export function HedgePanel({ symbol, round, price, onUse }: Props) {
  const { publicKey } = useWallet();
  const [typed, setTyped] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const wallet = typed.trim() || publicKey?.toBase58() || "";
  const current = lookup?.wallet === wallet ? lookup : null;

  useEffect(() => {
    if (wallet.length < 32) return;
    let live = true;
    fetch(`/api/phoenix?wallet=${encodeURIComponent(wallet)}`)
      .then((r) => r.json() as Promise<Omit<Lookup, "wallet">>)
      .then((body) => live && setLookup({ wallet, ...body }))
      .catch(() => live && setLookup({ wallet, error: "Could not reach Phoenix. Try again in a moment." }));
    return () => {
      live = false;
    };
  }, [wallet]);

  return (
    <section aria-label="Hedge a Phoenix perp" className="rounded-3xl border border-line bg-card p-6">
      <h2 className="semiwide text-lg font-extrabold">Hedge a Phoenix perp</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Holding {symbol} on Phoenix? A bet on the other side pays out if this hour closes against your position.
      </p>
      <label htmlFor="phoenix-wallet" className="mt-4 block text-sm font-semibold">
        Phoenix wallet
      </label>
      <input
        id="phoenix-wallet"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder={publicKey ? "Your connected wallet" : "Paste a wallet address"}
        spellCheck={false}
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-strike"
      />
      <div className="mt-4 text-[15px] leading-relaxed" aria-live="polite">
        <Body symbol={symbol} round={round} price={price} wallet={wallet} lookup={current} onUse={onUse} />
      </div>
      <p className="mt-4 text-xs text-muted">Positions come from Phoenix on Solana mainnet. Strike runs on devnet with test USDC.</p>
    </section>
  );
}

function Body({ symbol, round, price, wallet, lookup, onUse, onLevel }: Props & { wallet: string; lookup: Lookup | null }) {
  if (wallet.length < 32) return <p className="text-muted">Connect a wallet or paste an address to look up its positions.</p>;
  if (!lookup) return <p className="text-muted">Looking up Phoenix positions…</p>;
  if (lookup.error) return <p className="text-down">{lookup.error}</p>;

  const positions = lookup.positions ?? [];
  const pos = positions.find((p) => p.symbol === symbol);
  if (!pos) {
    const others = positions.map((p) => p.symbol).filter((s) => ["SOL", "BTC", "ETH"].includes(s));
    return (
      <p className="text-muted">
        No open {symbol} position on Phoenix for this wallet.
        {others.length > 0 && ` It holds ${others.join(" and ")}: pick that asset above.`}
      </p>
    );
  }

  const hedge = suggestHedge(pos, price ?? pos.entryPrice, round.pUp ?? 0.5);
  const long = pos.size > 0;
  if (!hedge) return <p className="text-muted">This round&rsquo;s pool has no price yet.</p>;
  const label = hedge.side === "up" ? "Up" : "Down";

  return (
    <>
      <p>
        <strong>
          {long ? "Long" : "Short"} {Math.abs(pos.size)} {symbol}
        </strong>{" "}
        from {formatPrice(pos.entryPrice)}. A 1% {long ? "drop" : "rise"} costs it about ${formatUsdc(hedge.loss)}.
      </p>
      <p className="mt-2 text-muted">
        {label} pays 1 mUSDC per token if {symbol} closes {hedge.side === "up" ? "above" : "at or below"} {formatPrice(round.strike)} at{" "}
        {hourUtc(round.endTs)}. About {formatUsdc(hedge.usdc)} mUSDC of {label} pays that back if it does. It pays nothing if the hour
        closes the other way, and it does not track moves inside the hour.
      </p>
      <button
        onClick={() => onUse(hedge.side, hedge.usdc)}
        className={`mt-4 w-full rounded-full border-2 py-3 font-bold ${hedge.side === "up" ? "border-up text-up" : "border-down text-down"}`}
      >
        Fill in {formatUsdc(hedge.usdc)} mUSDC on {label}
      </button>
      {onLevel && (
        <button onClick={() => onLevel(long ? -100 : 100)} className="mt-2 w-full py-2 text-sm font-semibold text-strike underline underline-offset-4">
          Or protect a price 1% {long ? "below" : "above"} for longer than an hour
        </button>
      )}
    </>
  );
}
