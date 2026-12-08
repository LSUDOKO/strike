"use client";
import { useMemo, useState } from "react";
import { VersionedTransaction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LEVEL_MAX_SECS, MIN_TRADING_SECS, levelOffsets, levelOpenBps } from "@strike/sdk/browser";
import { countdown, explorer, formatPrice, hourUtc } from "@/lib/format";
import { explainError } from "@/lib/tx";

interface Props {
  symbol: string;
  price: number | null;
  now: number;
  roundSecs: number;
  /** Suggested level, in bps from spot (e.g. from a perp position). */
  initialOffset?: number;
  onOpened: () => void;
}

/** The hour boundaries a level round may end on: more than 5 minutes and at most a day away. */
function endChoices(now: number, roundSecs: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil(now / roundSecs) * roundSecs; t - now <= LEVEL_MAX_SECS; t += roundSecs) if (t - now > MIN_TRADING_SECS + 60) out.push(t);
  return out;
}

const pct = (bps: number) => `${bps > 0 ? "+" : "−"}${(Math.abs(bps) / 100).toFixed(2)}%`;

// Anyone can open a round on "will it close above this level?" at an hour up to a day ahead. The
// program prices the pool fairly from the Pyth spot, so the opener gets no edge; they pay the rent.
export function LevelPanel({ symbol, price, now, roundSecs, initialOffset = -100, onOpened }: Props) {
  const { connection } = useConnection();
  const { publicKey, signAllTransactions } = useWallet();
  const { setVisible } = useWalletModal();
  const minute = now - (now % 60);
  const ends = useMemo(() => endChoices(minute, roundSecs), [minute, roundSecs]);
  const [endPick, setEndPick] = useState<number | null>(null);
  const endTs = endPick && ends.includes(endPick) ? endPick : (ends.find((t) => t - now >= 6 * 3600) ?? ends[ends.length - 1]);
  // A minute of margin: the program prices against its own clock when the transaction lands.
  const offsets = useMemo(() => (endTs ? levelOffsets(endTs - minute - 120) : []), [endTs, minute]);
  const [offsetPick, setOffsetPick] = useState(initialOffset);
  const offset = offsets.includes(offsetPick) ? offsetPick : offsets.reduce((a, b) => (Math.abs(b - offsetPick) < Math.abs(a - offsetPick) ? b : a), offsets[0]);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string; sig?: string }>({ kind: "idle" });

  if (!endTs || offset === undefined) return null;
  const level = price === null ? null : price * (1 + offset / 1e4);
  const pUp = levelOpenBps(offset, endTs - now) / 1e4;

  const open = async () => {
    if (!publicKey || !signAllTransactions) return setVisible(true);
    setStatus({ kind: "busy", text: "Building the transactions…" });
    try {
      const res = await fetch("/api/level", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account: publicKey.toBase58(), symbol, offsetBps: offset, endTs }),
      });
      const body = (await res.json()) as { transactions?: string[]; message?: string };
      if (!res.ok || !body.transactions) throw new Error(body.message ?? `Request failed (${res.status})`);
      const txs = body.transactions.map((t) => VersionedTransaction.deserialize(Buffer.from(t, "base64")));
      setStatus({ kind: "busy", text: "Approve in your wallet…" });
      const signed = await signAllTransactions(txs);
      let last = "";
      for (const [i, tx] of signed.entries()) {
        setStatus({ kind: "busy", text: `Sending ${i + 1} of ${signed.length}…` });
        last = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
        const { lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const conf = await connection.confirmTransaction({ signature: last, blockhash: tx.message.recentBlockhash, lastValidBlockHeight }, "confirmed");
        if (conf.value.err) throw new Error(JSON.stringify(conf.value.err));
      }
      setStatus({ kind: "done", text: "Round opened. It appears in the list within a few seconds.", sig: last });
      onOpened();
    } catch (err) {
      setStatus({ kind: "error", text: explainLevelError(err) });
    }
  };

  return (
    <section aria-label="Protect a level" className="rounded-3xl border border-line bg-card p-6">
      <h2 className="semiwide text-lg font-extrabold">Protect a level</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Open a round on any price near {symbol}&rsquo;s, ending on the hour up to a day ahead. Holding {symbol}? Down pays if it closes at or
        below your level, like insurance on that price.
      </p>
      <label htmlFor="level-end" className="mt-4 block text-sm font-semibold">
        Ends at
      </label>
      <select
        id="level-end"
        value={endTs}
        onChange={(e) => setEndPick(Number(e.target.value))}
        className="mt-2 w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
      >
        {ends.map((t) => (
          <option key={t} value={t}>
            {hourUtc(t)} {new Date(t * 1000).getUTCDate() !== new Date(now * 1000).getUTCDate() ? "tomorrow" : "today"}, in {countdown(t - now).replace(/ \d+ s$/, "")}
          </option>
        ))}
      </select>
      <label htmlFor="level-offset" className="mt-4 block text-sm font-semibold">
        Level: {level === null ? pct(offset) : `${formatPrice(level)} (${pct(offset)} from now)`}
      </label>
      <input
        id="level-offset"
        type="range"
        min={0}
        max={offsets.length - 1}
        value={offsets.indexOf(offset)}
        onChange={(e) => setOffsetPick(offsets[Number(e.target.value)])}
        className="mt-3 w-full accent-strike"
      />
      <p className="mt-1 flex justify-between text-xs text-muted">
        <span>{pct(offsets[0])}</span>
        <span>{pct(offsets[offsets.length - 1])}</span>
      </p>
      <p className="mt-4 text-[15px] leading-relaxed">
        Up pays if {symbol} closes above the level at {hourUtc(endTs)}; Down pays at or below it. The pool opens at its fair price,{" "}
        <strong>Up {Math.round(pUp * 100)}%</strong>, and the Pyth price at {hourUtc(endTs)} settles it on-chain.
      </p>
      <p className="mt-2 text-xs text-muted">
        Levels further out than the pool can price fairly at this horizon are not offered. Opening costs about 0.035 devnet SOL of rent
        and two wallet approvals; the treasury seeds the pool.
      </p>
      <button
        onClick={open}
        disabled={status.kind === "busy"}
        className="mt-4 w-full rounded-full bg-ink py-3 font-bold text-paper disabled:opacity-50"
      >
        {publicKey ? (status.kind === "busy" ? status.text : "Open this round") : "Connect a wallet"}
      </button>
      {status.kind !== "idle" && status.kind !== "busy" && (
        <p className={`mt-3 text-sm ${status.kind === "error" ? "text-down" : "text-up"}`} aria-live="polite">
          {status.text}{" "}
          {status.sig && (
            <a className="underline" target="_blank" rel="noreferrer" href={explorer(status.sig, "tx")}>
              View transaction
            </a>
          )}
        </p>
      )}
    </section>
  );
}

function explainLevelError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/LevelOutOfBand|"Custom":6027\b/.test(text))
    return "The price moved and this level is now too far for the pool to price. Pick a closer level or a later end.";
  if (/InvalidLevelEnd|"Custom":6026\b/.test(text)) return "That end is now too close. Pick a later hour.";
  if (/TreasuryReserve|"Custom":6028\b/.test(text)) return "The treasury is keeping its reserve for the hourly rounds right now. Try again later.";
  if (/already in use/.test(text)) return "Someone just opened this level. Trade it from the list.";
  return explainError(err);
}
