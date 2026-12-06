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
    setStatus({ kind: "busy", text: "Requesting test USDC" });
    const res = await fetch("/api/faucet", { method: "POST", body: JSON.stringify({ wallet: publicKey.toBase58() }) });
    const body = await res.json();
    setStatus(res.ok ? { kind: "done", text: "Test USDC is on its way to your wallet." } : { kind: "error", text: body.error });
  }

  // Refuse amounts the wallet cannot pay instead of sending a transaction that fails.
  const short = publicKey !== null && balance !== null && usdc > balance;
  const upPct = Math.round((round.pUp ?? 0.5) * 100);
  const sideLabel = sideName(round, side);

  return (
    <section aria-label="Place a bet" className="rounded-3xl border border-line bg-card p-6">
      <div role="radiogroup" aria-label="Side" className="grid grid-cols-2 gap-2">
        {(["up", "down"] as const).map((s) => {
          const pct = s === "up" ? upPct : 100 - upPct;
          const on = side === s;
          const tone = s === "up" ? "border-up text-up" : "border-down text-down";
          return (
            <button
              key={s}
              role="radio"
              aria-checked={on}
              onClick={() => setSide(s)}
              className={`rounded-2xl border-2 px-4 py-3 text-left transition-colors ${on ? `${tone} ${s === "up" ? "bg-up/8" : "bg-down/8"}` : "border-line text-muted hover:border-muted"}`}
            >
              <span className="block text-sm font-semibold">{sideName(round, s)}</span>
              <span className="wide block text-3xl font-extrabold">{pct}%</span>
            </button>
          );
        })}
      </div>

      <label className="mt-6 block text-sm font-semibold" htmlFor="amount">
        Amount in mUSDC
      </label>
      <div className="mt-2 flex items-center rounded-2xl border border-line bg-paper focus-within:border-strike">
        <input
          id="amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          className="wide w-full bg-transparent px-4 py-3 text-2xl font-bold outline-none"
        />
        {balance !== null && (
          <button onClick={() => setAmount(String(Math.floor(balance * 100) / 100))} className="mr-3 shrink-0 text-sm text-muted hover:text-ink">
            Balance {formatUsdc(balance)}
          </button>
        )}
      </div>

      <p className="mt-4 text-[15px] leading-relaxed text-muted">
        {raw > 0n ? (
          <>
            You get <strong className="text-ink">{formatUsdc(tokens)} {sideLabel}</strong>
            {quote?.key === quoteKey ? "" : " (estimate)"}. If {round.symbol} closes{" "}
            {round.vol
              ? `${side === "up" ? "more than" : "no more than"} ${VOL_BAND_BPS / 100}% from ${formatPrice(round.strike)}`
              : `${side === "up" ? "above" : "at or below"} ${formatPrice(round.strike)}`}{" "}
            at {hourUtc(round.endTs)}, each pays 1 mUSDC:{" "}
            <strong className="text-ink">{formatUsdc(tokens)} mUSDC</strong>.
          </>
        ) : (
          "Enter how much to bet."
        )}
      </p>

      <button
        onClick={buy}
        disabled={!tradable || status.kind === "busy" || short}
        className={`mt-5 w-full rounded-full py-4 text-lg font-bold text-white transition-opacity disabled:opacity-40 ${side === "up" ? "bg-up" : "bg-down"}`}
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

      <div className="mt-4 min-h-6 text-sm" aria-live="polite">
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
          Get test USDC
        </button>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Fee 2% of the amount, half to the pm-AMM protocol and half to Strike&rsquo;s treasury, which seeds every round.
      </p>
    </section>
  );
}
