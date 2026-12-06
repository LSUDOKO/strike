"use client";
import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { VersionedTransaction } from "@solana/web3.js";
import { explorer, formatUsdc } from "@/lib/format";
import { explainError } from "@/lib/tx";

type Side = "up" | "down";
interface Leg {
  symbol: string;
  side: Side;
}
interface ParlayView {
  address: string;
  legs: Leg[];
  leg: number;
  t0: number;
  stake: number;
  status: "live" | "won" | "lost" | "cashed out";
  usdc: number;
}
type Status = { kind: "idle" } | { kind: "busy"; text: string } | { kind: "done"; text: string; sig: string } | { kind: "error"; text: string };

const MAX_STAKE = 10;

/** Build a 2–3 hour parlay: each winning hour's payout buys the next hour's leg on-chain. */
export function ParlayPanel({ symbols }: { symbols: string[] }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [legs, setLegs] = useState<Leg[]>([
    { symbol: symbols[0] ?? "SOL", side: "up" },
    { symbol: symbols[0] ?? "SOL", side: "up" },
  ]);
  const [stake, setStake] = useState("5");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [mine, setMine] = useState<ParlayView[] | null>(null);

  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  useEffect(() => {
    if (!publicKey) return;
    let live = true;
    fetch(`/api/parlay?owner=${publicKey.toBase58()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((views) => live && views && setMine(views));
    return () => {
      live = false;
    };
  }, [publicKey, tick]);

  async function send(body: object, done: string) {
    if (!publicKey) return setVisible(true);
    setStatus({ kind: "busy", text: "Building the transaction" });
    try {
      const res = await fetch("/api/parlay", { method: "POST", body: JSON.stringify({ account: publicKey.toBase58(), ...body }) });
      const out = await res.json();
      if (!res.ok) throw new Error(out.message);
      const tx = VersionedTransaction.deserialize(Buffer.from(out.transaction, "base64"));
      const { lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const sig = await sendTransaction(tx, connection);
      setStatus({ kind: "busy", text: "Waiting for confirmation" });
      // The server's blockhash is at most a few seconds older than this height bound.
      const conf = await connection.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight }, "confirmed");
      if (conf.value.err) throw new Error(JSON.stringify(conf.value.err));
      setStatus({ kind: "done", text: done, sig });
      refresh();
    } catch (err) {
      setStatus({ kind: "error", text: explainError(err) });
    }
  }

  const amount = Number(stake);
  const valid = amount > 0 && amount <= MAX_STAKE;
  const setLeg = (i: number, leg: Partial<Leg>) => setLegs(legs.map((l, j) => (j === i ? { ...l, ...leg } : l)));

  return (
    <section aria-label="Parlay" className="rounded-3xl border border-line bg-card p-6">
      <h2 className="semiwide text-lg font-extrabold">Let it ride</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Pick one call per hour, starting with this hour. If a call wins, the whole payout buys the next hour&rsquo;s call on-chain,
        near even odds each time, so two wins pay about four times the stake. One loss ends it.
      </p>

      <ol className="mt-4 grid gap-2">
        {legs.map((leg, i) => (
          <li key={i} className="flex items-center gap-2 text-sm">
            <span className="w-16 text-muted">{i === 0 ? "This hour" : `+${i} h`}</span>
            <select
              aria-label={`Asset for hour ${i + 1}`}
              value={leg.symbol}
              onChange={(e) => setLeg(i, { symbol: e.target.value })}
              className="rounded-lg border border-line bg-paper px-2 py-1"
            >
              {symbols.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {(["up", "down"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={leg.side === s}
                onClick={() => setLeg(i, { side: s })}
                className={`rounded-full border-2 px-3 py-1 font-bold ${leg.side === s ? (s === "up" ? "border-up text-up" : "border-down text-down") : "border-line text-muted"}`}
              >
                {s === "up" ? "Up" : "Down"}
              </button>
            ))}
          </li>
        ))}
      </ol>
      <div className="mt-2 flex gap-3 text-sm">
        {legs.length < 3 && (
          <button type="button" className="underline" onClick={() => setLegs([...legs, { ...legs[legs.length - 1] }])}>
            Add an hour
          </button>
        )}
        {legs.length > 2 && (
          <button type="button" className="underline" onClick={() => setLegs(legs.slice(0, -1))}>
            Remove the last hour
          </button>
        )}
      </div>

      <label htmlFor="parlay-stake" className="mt-4 block text-sm font-semibold">
        Stake (test USDC, up to {MAX_STAKE})
      </label>
      <input
        id="parlay-stake"
        inputMode="decimal"
        value={stake}
        onChange={(e) => setStake(e.target.value)}
        className="mt-2 w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-strike"
      />
      <button
        type="button"
        disabled={!valid || status.kind === "busy"}
        onClick={() => send({ action: "create", legs, stake: amount }, `Parlay placed: ${legs.length} hours`)}
        className="mt-4 w-full rounded-full bg-ink py-3 font-bold text-paper disabled:opacity-40"
      >
        {publicKey ? `Ride ${formatUsdc(valid ? amount : 0)} USDC over ${legs.length} hours` : "Connect a wallet"}
      </button>

      <div className="mt-3 text-sm" aria-live="polite">
        {status.kind === "busy" && <p className="text-muted">{status.text}…</p>}
        {status.kind === "error" && <p className="text-down">{status.text}</p>}
        {status.kind === "done" && (
          <p>
            {status.text}.{" "}
            <a className="underline" href={explorer(status.sig, "tx")} target="_blank" rel="noreferrer">
              View transaction
            </a>
          </p>
        )}
      </div>

      {publicKey && mine && mine.length > 0 && (
        <ul className="mt-5 grid gap-2 border-t border-line pt-4 text-sm">
          {mine.map((p) => (
            <li key={p.address} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {p.legs.map((l, i) => (
                  <span key={i} className={i === p.leg && p.status === "live" ? "font-bold" : i < p.leg || p.status === "won" ? "" : "text-muted"}>
                    {i > 0 && " → "}
                    {l.symbol} {l.side === "up" ? "Up" : "Down"}
                  </span>
                ))}
                <span className="text-muted"> · {formatUsdc(p.stake)} · {p.status}</span>
              </span>
              {p.status !== "live" && p.usdc > 0 && (
                <button
                  type="button"
                  disabled={status.kind === "busy"}
                  onClick={() => send({ action: "withdraw", parlay: p.address }, `Withdrew ${formatUsdc(p.usdc)}`)}
                  className="rounded-full border-2 border-up px-3 py-1 font-bold text-up"
                >
                  Withdraw {formatUsdc(p.usdc)}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
