"use client";
import { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { VOL_BAND_BPS, ata, swapIxs } from "@strike/sdk/browser";
import { explorer, formatPrice, formatUsdc, hourUtc, sideName } from "@/lib/format";
import { buildTx, explainError, marketKeys, quoteSwap } from "@/lib/tx";
import type { RoundView } from "@/lib/types";

export type Side = "up" | "down";
const FEE = 0.02;

interface Props {
  round: RoundView;
  collateralMint: string;
  tradable: boolean;
  side: Side;
  setSide: (side: Side) => void;
  amount: string;
  setAmount: (amount: string) => void;
}

export function TradePanel({ round, collateralMint, tradable, side, setSide, amount, setAmount }: Props) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [quote, setQuote] = useState<{ tokens: bigint; key: string } | null>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string; sig?: string }>({ kind: "idle" });
  const [walletUsdc, setWalletUsdc] = useState<{ owner: string; amount: number } | null>(null);
  const balance = publicKey && walletUsdc?.owner === publicKey.toBase58() ? walletUsdc.amount : null;

  const keys = useMemo(() => marketKeys(round, collateralMint), [round, collateralMint]);
  const usdc = Number(amount);
  const raw = Number.isFinite(usdc) && usdc > 0 ? BigInt(Math.round(usdc * 1e6)) : 0n;
  const p = round.pUp === null ? 0.5 : side === "up" ? round.pUp : 1 - round.pUp;
  const quoteKey = `${round.market}:${side}:${raw}:${publicKey?.toBase58() ?? ""}`;
  const estimate = raw > 0n ? (usdc * (1 - FEE)) / p : 0;
  const tokens = quote?.key === quoteKey ? Number(quote.tokens) / 1e6 : estimate;

  useEffect(() => {
    if (!publicKey) return;
    const owner = publicKey.toBase58();
    let live = true;
    const load = () =>
      connection
        .getTokenAccountBalance(ata(publicKey, keys.collateralMint))
        .then((b) => live && setWalletUsdc({ owner, amount: b.value.uiAmount ?? 0 }))
        .catch(() => live && setWalletUsdc({ owner, amount: 0 }));
    load();
    const id = setInterval(load, 10000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [publicKey, connection, keys.collateralMint, status.kind]);

  // Exact quote: simulate the swap and read the tokens it would mint into the wallet.
  useEffect(() => {
    if (!publicKey || raw === 0n || !tradable) return;
    let live = true;
    const t = setTimeout(() => {
      quoteSwap(connection, publicKey, keys, side === "up" ? "UsdcToYes" : "UsdcToNo", raw)
        .then((tokens) => live && tokens > 0n && setQuote({ key: quoteKey, tokens }))
        .catch(() => {
          /* keep the estimate */
        });
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [quoteKey, publicKey, raw, side, keys, connection, tradable]);

  async function buy() {
    if (!publicKey) return setVisible(true);
    if (raw === 0n) return setStatus({ kind: "error", text: "Enter an amount above zero." });
    setStatus({ kind: "busy", text: "Confirm in your wallet" });
    try {
      const direction = side === "up" ? "UsdcToYes" : "UsdcToNo";
      // The floor comes from a simulated quote, never from the estimate: the estimate ignores price
      // impact, so a floor based on it rejects fast clicks on a thin pool.
      const exact = quote?.key === quoteKey ? quote.tokens : await quoteSwap(connection, publicKey, keys, direction, raw);
      // Accept up to 2% less than quoted before the program rejects the trade.
      const minOut = (exact * 98n) / 100n;
      const { tx, blockhash, lastValidBlockHeight } = await buildTx(
        connection,
        publicKey,
        swapIxs(publicKey, keys, direction, raw, minOut > 0n ? minOut : 1n),
      );
      const sig = await sendTransaction(tx, connection);
      setStatus({ kind: "busy", text: "Waiting for confirmation" });
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(JSON.stringify(res.value.err));
      setStatus({ kind: "done", text: `Bought ${formatUsdc(Number(exact) / 1e6)} ${sideName(round, side)}`, sig });
    } catch (err) {
      setStatus({ kind: "error", text: explainError(err) });
    }
  }

  async function faucet() {
    if (!publicKey) return setVisible(true);
    setStatus({ kind: "busy", text: "Requesting test USDC and SOL" });
    const res = await fetch("/api/faucet", { method: "POST", body: JSON.stringify({ wallet: publicKey.toBase58() }) });
    const body = await res.json();
    setStatus(res.ok ? { kind: "done", text: body.message } : { kind: "error", text: body.error });
  }

  // Refuse amounts the wallet cannot pay instead of sending a transaction that fails.
  const short = publicKey !== null && balance !== null && usdc > balance;
  const upPct = Math.round((round.pUp ?? 0.5) * 100);
  const sideLabel = sideName(round, side);

  const fee = usdc > 0 ? usdc * FEE : 0;
  const back = tokens > 0 && usdc > 0 ? tokens / usdc - 1 : 0;
  const setPart = (f: number) => balance !== null && setAmount(String(Math.floor(balance * f * 100) / 100));
  const part = balance ? Math.min(1, usdc / balance) : 0;

  return (
    <section aria-label="Place a bet">
      <div role="radiogroup" aria-label="Side" className="grid gap-2">
        {(["up", "down"] as const).map((s) => {
          const pct = s === "up" ? upPct : 100 - upPct;
          const on = side === s;
          const fill = on ? (s === "up" ? "bg-up text-white" : "bg-down text-white") : `bg-ink ${s === "up" ? "text-[#4fd3a0]" : "text-[#ff8f80]"} hover:bg-ink/90`;
          return (
            <button
              key={s}
              role="radio"
              aria-checked={on}
              onClick={() => setSide(s)}
              className={`rounded-xl px-4 py-3 text-center transition-colors ${fill}`}
            >
              <span className="block text-lg font-bold tracking-wide uppercase">
                {s === "up" ? "↗" : "↘"} {sideName(round, s)}
              </span>
              <span className="block text-[13px] opacity-85">{pct}% probability</span>
            </button>
          );
        })}
      </div>

      <label className="mt-5 block text-sm font-semibold" htmlFor="amount">
        Amount in mUSDC
      </label>
      <input
        id="amount"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
        className="mt-2 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-lg font-semibold tabular-nums outline-none focus:border-strike"
      />
      <div className="mt-2 grid grid-cols-4 gap-2 text-sm font-semibold">
        {["10", "50", "100"].map((v) => (
          <button key={v} onClick={() => setAmount(v)} className={`rounded-lg border py-1.5 ${amount === v ? "border-ink" : "border-line hover:border-muted"}`}>
            {v}
          </button>
        ))}
        <button onClick={() => (publicKey ? setPart(1) : setVisible(true))} className="rounded-lg border border-line py-1.5 hover:border-muted">
          Max
        </button>
      </div>
      <input
        type="range"
        aria-label="Share of balance"
        min={0}
        max={100}
        step={25}
        value={Math.round(part * 100)}
        disabled={!balance}
        onChange={(e) => setPart(Number(e.target.value) / 100)}
        className="mt-4 w-full accent-up disabled:opacity-40"
      />
      <div className="flex justify-between text-[11px] text-muted">
        <span>0%</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span>100%</span>
      </div>

      <dl className="mt-4 grid gap-1.5 rounded-xl bg-card px-3.5 py-3 text-[13px]">
        <Row k="Est. shares" v={raw > 0n ? `${formatUsdc(tokens)} ${sideLabel.toUpperCase()}` : "–"} hint={quote?.key === quoteKey ? "Simulated against the pool" : "Estimate; connect a wallet for an exact quote"} />
        <Row k="Avg price per share" v={tokens > 0 ? `${(usdc / tokens).toFixed(3)} mUSDC` : "–"} />
        <Row
          k="Potential return"
          v={tokens > 0 ? <span className="text-up">{`+${(back * 100).toFixed(1)}% (${formatUsdc(tokens)} mUSDC)`}</span> : "–"}
          hint={`Each share pays 1 mUSDC if ${round.symbol} closes ${round.vol ? `${side === "up" ? "more than" : "no more than"} ${VOL_BAND_BPS / 100}% from` : side === "up" ? "above" : "at or below"} ${formatPrice(round.strike)} at ${hourUtc(round.endTs)}`}
        />
        <Row k="Protocol fee" v={`2% (${fee.toFixed(2)} mUSDC)`} hint="Half to the pm-AMM protocol, half to Strike's treasury, which seeds every round" />
        {balance !== null && <Row k="Your balance" v={`${formatUsdc(balance)} mUSDC`} />}
      </dl>

      <button
        onClick={buy}
        disabled={!tradable || status.kind === "busy" || short}
        className={`mt-4 w-full rounded-xl py-3.5 text-[16px] font-bold text-white transition-opacity disabled:opacity-40 ${side === "up" ? "bg-up" : "bg-down"}`}
      >
        {!publicKey
          ? "Connect wallet to bet"
          : !tradable
            ? "Trading closed for this round"
            : status.kind === "busy"
              ? status.text
              : short
                ? `Not enough mUSDC: you have ${formatUsdc(balance ?? 0)}`
                : `Buy ${sideLabel}`}
      </button>

      <div className="mt-3 min-h-5 text-sm" aria-live="polite">
        {status.kind === "done" && (
          <p className="text-up">
            {status.text}.{" "}
            {status.sig && (
              <a className="underline" href={explorer(status.sig, "tx")} target="_blank" rel="noreferrer">
                View transaction
              </a>
            )}
          </p>
        )}
        {status.kind === "error" && <p className="text-down">{status.text}</p>}
      </div>

      {publicKey && balance !== null && (balance < 1 || short) && (
        <button onClick={faucet} className="text-sm font-semibold text-strike underline">
          Get test USDC and SOL
        </button>
      )}
    </section>
  );
}

function Row({ k, v, hint }: { k: string; v: React.ReactNode; hint?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted" title={hint}>
        {k}
        {hint && <span className="ml-1 cursor-help text-muted/70">ⓘ</span>}
      </dt>
      <dd className="text-right font-medium tabular-nums">{v}</dd>
    </div>
  );
}
