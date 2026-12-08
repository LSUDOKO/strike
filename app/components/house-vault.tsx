"use client";
import { useEffect, useState } from "react";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useBoard } from "@/lib/hooks";
import { dateHourUtc, explorer, formatPct, formatUsdc } from "@/lib/format";
import { explainError } from "@/lib/tx";
import { PageHead } from "./page-head";
import { Icon, InfoStrip, StatCard, card } from "./ui";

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
  const { data: board } = useBoard();
  const [vault, setVault] = useState<VaultView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("25");
  const [walletUsdc, setWalletUsdc] = useState<{
    owner: string;
    ui: number;
  } | null>(null);
  const [status, setStatus] = useState<{
    kind: "idle" | "busy" | "done" | "error";
    text?: string;
    sig?: string;
  }>({ kind: "idle" });
  const owner = publicKey?.toBase58() ?? "";
  const mint = board?.collateralMint;

  useEffect(() => {
    let live = true;
    fetch(`/api/vault${owner ? `?owner=${owner}` : ""}`)
      .then((r) => r.json())
      .then((v: VaultView) => live && setVault(v))
      .catch(
        () =>
          live && setError("Could not read the vault. Reload to try again."),
      );
    if (publicKey && mint)
      connection
        .getParsedTokenAccountsByOwner(publicKey, { mint: new PublicKey(mint) })
        .then(
          (r) =>
            live &&
            setWalletUsdc({
              owner,
              ui: r.value.reduce(
                (s, a) =>
                  s +
                  (a.account.data.parsed.info.tokenAmount.uiAmount as number),
                0,
              ),
            }),
        )
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [owner, publicKey, mint, connection, status.kind]);

  const submit = async () => {
    if (!publicKey) return setVisible(true);
    setStatus({ kind: "busy", text: "Approve in your wallet…" });
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          account: owner,
          action,
          amount: Number(amount),
        }),
      });
      const body = (await res.json()) as {
        transaction?: string;
        message?: string;
      };
      if (!res.ok || !body.transaction)
        throw new Error(body.message ?? `Request failed (${res.status})`);
      const tx = VersionedTransaction.deserialize(
        Buffer.from(body.transaction, "base64"),
      );
      const sig = await sendTransaction(tx, connection);
      const { lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
      const conf = await connection.confirmTransaction(
        {
          signature: sig,
          blockhash: tx.message.recentBlockhash,
          lastValidBlockHeight,
        },
        "confirmed",
      );
      if (conf.value.err) throw new Error(JSON.stringify(conf.value.err));
      setStatus({
        kind: "done",
        text:
          action === "deposit"
            ? "Deposited. Your shares are in your wallet."
            : "Withdrawn to your wallet.",
        sig,
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      setStatus({
        kind: "error",
        text: /VaultIlliquid|"Custom":6030\b/.test(text)
          ? "The treasury's idle USDC is seeding running rounds. Withdraw less, or after they recycle."
          : explainError(err),
      });
    }
  };

  const head = (
    <PageHead
      title="Be the house"
      sub="Provide mUSDC that seeds every hourly pool and earn the 1% fee on every trade"
    >
      The treasury seeds every round&rsquo;s pool and earns 1% of every trade.
      Deposit mUSDC into it for shares and you own that share of the house: its
      fees, and the pools&rsquo; gains and losses when rounds settle. Withdraw
      whenever the treasury has the USDC idle.
    </PageHead>
  );
  if (!vault)
    return (
      <>
        {head}
        <p className="py-16 text-muted">
          {error ?? "Reading the vault from devnet…"}
        </p>
      </>
    );
  if (!vault.open)
    return (
      <>
        {head}
        <p className={`${card} max-w-2xl px-5 py-4`}>
          The vault opens with the next program upgrade on devnet. The code and
          its tests are in the repository.
        </p>
      </>
    );

  const price = vault.sharePrice!;
  const nav = vault.nav!;
  const idlePart = nav > 0 ? vault.idle! / nav : 1;
  const n = Number(amount) || 0;
  const wallet = walletUsdc?.owner === owner ? walletUsdc.ui : null;
  const max = action === "deposit" ? wallet : (vault.shares ?? null);

  return (
    <>
      {head}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard
              label="Total vault value"
              icon="wallet"
              value={formatUsdc(nav)}
              unit="mUSDC"
              foot="Idle plus seed in running rounds"
            />
            <StatCard
              label="Share price"
              icon="up"
              value={price.toFixed(4)}
              unit="mUSDC"
              foot={`${formatUsdc(vault.supply!)} shares outstanding`}
            />
            <StatCard
              label="Idle in the treasury"
              icon="coin"
              value={formatUsdc(vault.idle!)}
              unit="mUSDC"
              foot="Available to withdraw"
            />
            <StatCard
              label="Seeding running rounds"
              icon="pulse"
              value={formatUsdc(vault.deployed!)}
              unit="mUSDC"
              foot="Active in pools"
            />
          </div>
          <div className={`${card} p-5`}>
            <p className="text-[14px] font-semibold">Capital utilization</p>
            <div
              className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-card"
              aria-hidden
            >
              <span
                className="bg-sky/50"
                style={{ width: `${idlePart * 100}%` }}
              />
              <span
                className="bg-up"
                style={{ width: `${(1 - idlePart) * 100}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[13px]">
              <span>
                {formatPct(idlePart)} idle{" "}
                <span className="text-sky">
                  ({formatUsdc(vault.idle!)} mUSDC)
                </span>
              </span>
              <span>
                {formatPct(1 - idlePart)} active in rounds{" "}
                <span className="text-up">
                  ({formatUsdc(vault.deployed!)} mUSDC)
                </span>
              </span>
            </div>
          </div>
          <InfoStrip
            items={[
              <span key="since" className="flex items-center gap-1.5">
                <Icon name="clock" className="h-4 w-4" /> Open since{" "}
                {dateHourUtc(vault.since!)}
              </span>,
              <span key="usdc" className="flex items-center gap-1.5">
                <Icon name="coin" className="h-4 w-4" /> Devnet test USDC
              </span>,
              <span key="pyth" className="flex items-center gap-1.5">
                <Icon name="verified" className="h-4 w-4" /> Settled via Pyth
              </span>,
            ]}
          />
          <p className="px-1 text-[13px] leading-relaxed text-muted">
            Value is the treasury&rsquo;s USDC plus the seed in running rounds
            at cost; a round&rsquo;s result reaches it when the round is
            recycled. The risks are in the README.
          </p>
        </div>

        <section aria-label="Deposit or withdraw" className={`${card} p-5`}>
          <div
            role="radiogroup"
            aria-label="Action"
            className="grid grid-cols-2 gap-1 rounded-full bg-card p-1"
          >
            {(["deposit", "withdraw"] as const).map((a) => (
              <button
                key={a}
                role="radio"
                aria-checked={action === a}
                onClick={() => setAction(a)}
                className={`rounded-full py-2 text-[14px] font-semibold capitalize ${action === a ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
              >
                {a}
              </button>
            ))}
          </div>
          <label
            htmlFor="vault-amount"
            className="mt-5 block text-[14px] font-semibold"
          >
            {action === "deposit" ? "mUSDC to deposit" : "Shares to redeem"}
          </label>
          <input
            id="vault-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-2 w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-lg tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-strike"
          />
          <div className="mt-2 grid grid-cols-4 gap-2 text-[13px] font-semibold">
            {[10, 25, 100].map((v) => (
              <button
                key={v}
                onClick={() => setAmount(String(v))}
                className={`rounded-lg border py-1.5 ${n === v ? "border-ink bg-card" : "border-line hover:border-ink"}`}
              >
                {action === "deposit" ? `$${v}` : v}
              </button>
            ))}
            <button
              onClick={() =>
                max === null
                  ? setVisible(true)
                  : setAmount(String(Math.floor(max * 100) / 100))
              }
              className="rounded-lg border border-line py-1.5 hover:border-ink"
            >
              Max
            </button>
          </div>
          <dl className="mt-5 grid gap-2 border-t border-line pt-4 text-[13px]">
            <Row
              k={action === "deposit" ? "Estimated shares" : "Estimated mUSDC"}
              v={
                action === "deposit"
                  ? `${formatUsdc(n / price)} shares`
                  : `${formatUsdc(n * price)} mUSDC`
              }
            />
            <Row k="Current share price" v={`${price.toFixed(4)} mUSDC`} />
            <Row
              k="Your vault balance"
              v={
                vault.shares == null
                  ? "Connect a wallet"
                  : `${formatUsdc(vault.shares)} shares`
              }
            />
            {wallet !== null && (
              <Row k="Wallet balance" v={`${formatUsdc(wallet)} mUSDC`} />
            )}
            <Row k="The house earns" v="1% of every trade" />
          </dl>
          <button
            onClick={submit}
            disabled={status.kind === "busy"}
            className="mt-5 w-full rounded-full bg-ink py-3 font-semibold text-paper disabled:opacity-50"
          >
            {!publicKey
              ? "Connect a wallet"
              : status.kind === "busy"
                ? status.text
                : action === "deposit"
                  ? `Deposit ${formatUsdc(n)} mUSDC`
                  : `Withdraw ${formatUsdc(n)} shares`}
          </button>
          {(status.kind === "done" || status.kind === "error") && (
            <p
              className={`mt-3 text-sm ${status.kind === "error" ? "text-down" : "text-up"}`}
              aria-live="polite"
            >
              {status.text}{" "}
              {status.sig && (
                <a
                  className="underline"
                  target="_blank"
                  rel="noreferrer"
                  href={explorer(status.sig, "tx")}
                >
                  View transaction
                </a>
              )}
            </p>
          )}
          <p className="mt-4 text-[12px] leading-relaxed text-muted">
            Withdrawals go through whenever the treasury holds enough idle
            mUSDC. Devnet test tokens only.
          </p>
        </section>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium tabular-nums">{v}</dd>
    </div>
  );
}
