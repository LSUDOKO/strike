"use client";
import { useEffect, useState } from "react";
import { VersionedTransaction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { dateHourUtc, explorer, formatUsdc } from "@/lib/format";
import { explainError } from "@/lib/tx";

interface VaultView {
  open: boolean;
  idle?: number;
  deployed?: number;
  nav?: number;
  supply?: number;
  sharePrice?: number;
  since?: number;
  shares?: number | null;
}

export function HouseVault() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [vault, setVault] = useState<VaultView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("25");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string; sig?: string }>({ kind: "idle" });
  const owner = publicKey?.toBase58() ?? "";

  useEffect(() => {
    let live = true;
    fetch(`/api/vault${owner ? `?owner=${owner}` : ""}`)
      .then((r) => r.json())
      .then((v: VaultView) => live && setVault(v))
      .catch(() => live && setError("Could not read the vault. Reload to try again."));
    return () => {
      live = false;
    };
  }, [owner, status.kind]);

  const submit = async () => {
    if (!publicKey) return setVisible(true);
    setStatus({ kind: "busy", text: "Approve in your wallet…" });
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account: owner, action, amount: Number(amount) }),
      });
      const body = (await res.json()) as { transaction?: string; message?: string };
      if (!res.ok || !body.transaction) throw new Error(body.message ?? `Request failed (${res.status})`);
      const tx = VersionedTransaction.deserialize(Buffer.from(body.transaction, "base64"));
      const sig = await sendTransaction(tx, connection);
      const { lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const conf = await connection.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight }, "confirmed");
      if (conf.value.err) throw new Error(JSON.stringify(conf.value.err));
      setStatus({ kind: "done", text: action === "deposit" ? "Deposited. Your shares are in your wallet." : "Withdrawn to your wallet.", sig });
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: /VaultIlliquid|"Custom":6030\b/.test(text) ? "The treasury's idle USDC is seeding running rounds. Withdraw less, or after they recycle." : explainError(err) });
    }
  };

  return (
    <>
      <h1 className="semiwide mt-8 max-w-2xl text-[clamp(1.6rem,3.4vw,2.4rem)] leading-tight font-extrabold">Be the house</h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">
        The treasury seeds every round&rsquo;s pool and earns 1% of every trade. Deposit mUSDC into it for shares and you own that share of
        the house: its fees, and the pools&rsquo; gains and losses when rounds settle. Withdraw whenever the treasury has the USDC idle.
      </p>
      {!vault ? (
        <p className="py-16 text-muted">{error ?? "Reading the vault from devnet…"}</p>
      ) : !vault.open ? (
        <p className="mt-10 max-w-2xl rounded-2xl bg-card px-5 py-4">The vault opens with the next program upgrade on devnet. The code and its tests are in the repository.</p>
      ) : (
        <div className="mt-10 grid items-start gap-10 md:grid-cols-[1fr_380px]">
          <div>
            <dl className="grid grid-cols-2 gap-6">
              <Stat label="Value, mUSDC" value={formatUsdc(vault.nav!)} />
              <Stat label="Share price" value={vault.sharePrice!.toFixed(4)} />
              <Stat label="Idle in the treasury" value={formatUsdc(vault.idle!)} />
              <Stat label="Seeding running rounds" value={formatUsdc(vault.deployed!)} />
            </dl>
            <p className="mt-6 max-w-xl text-sm leading-relaxed text-muted">
              Value is the treasury&rsquo;s USDC plus the seed in running rounds at cost; a round&rsquo;s result reaches it when the round is
              recycled. Open since {dateHourUtc(vault.since!)}. On devnet with test USDC; the risks are in the README.
            </p>
          </div>
          <section aria-label="Deposit or withdraw" className="rounded-3xl border border-line bg-card p-6">
            <div role="radiogroup" aria-label="Action" className="grid grid-cols-2 gap-2">
              {(["deposit", "withdraw"] as const).map((a) => (
                <button
                  key={a}
                  role="radio"
                  aria-checked={action === a}
                  onClick={() => setAction(a)}
                  className={`rounded-full py-2 font-bold capitalize ${action === a ? "bg-ink text-paper" : "bg-paper"}`}
                >
                  {a}
                </button>
              ))}
            </div>
            <label htmlFor="vault-amount" className="mt-4 block text-sm font-semibold">
              {action === "deposit" ? "mUSDC to deposit" : "Shares to redeem"}
            </label>
            <input
              id="vault-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-2 w-full rounded-xl border border-line bg-paper px-3 py-2 text-lg outline-none focus-visible:ring-2 focus-visible:ring-strike"
            />
            <p className="mt-2 text-sm text-muted">
              {action === "deposit"
                ? `About ${formatUsdc(Number(amount || 0) / vault.sharePrice!)} shares.`
                : `About ${formatUsdc(Number(amount || 0) * vault.sharePrice!)} mUSDC.`}
              {vault.shares != null && ` You hold ${formatUsdc(vault.shares)} shares.`}
            </p>
            <button onClick={submit} disabled={status.kind === "busy"} className="mt-4 w-full rounded-full bg-ink py-3 font-bold text-paper disabled:opacity-50">
              {!publicKey ? "Connect a wallet" : status.kind === "busy" ? status.text : action === "deposit" ? "Deposit" : "Withdraw"}
            </button>
            {(status.kind === "done" || status.kind === "error") && (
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
        </div>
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
