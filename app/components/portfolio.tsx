"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { claimIx } from "@strike/sdk/browser";
import { useBoard } from "@/lib/hooks";
import { dateHourUtc, explorer, formatPrice, formatUsdc } from "@/lib/format";
import { buildTx, explainError } from "@/lib/tx";
import type { RoundView } from "@/lib/types";

interface Position {
  round: RoundView;
  up: number;
  down: number;
}

export function Portfolio() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { data: board, error } = useBoard();
  const [held, setHeld] = useState<{ owner: string; byMint: Map<string, number> } | null>(null);
  const balances = publicKey && held?.owner === publicKey.toBase58() ? held.byMint : null;
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);

  const loadBalances = useCallback(async () => {
    if (!publicKey) return;
    const owner = publicKey.toBase58();
    const res = await connection
      .getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID })
      .catch(() => ({ value: [] }));
    const byMint = new Map<string, number>(
      res.value.map((a) => [a.account.data.parsed.info.mint as string, a.account.data.parsed.info.tokenAmount.uiAmount as number]),
    );
    setHeld({ owner, byMint });
  }, [publicKey, connection]);

  useEffect(() => {
    // The state update happens after the RPC await, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadBalances();
  }, [loadBalances]);

  if (!publicKey)
    return (
      <Empty title="Connect a wallet to see your positions">
        <button onClick={() => setVisible(true)} className="mt-6 rounded-full bg-ink px-6 py-3 font-semibold text-paper">
          Connect wallet
        </button>
      </Empty>
    );
  if (!board || !balances) return <p className="py-24 text-muted">{error ?? "Reading your token accounts…"}</p>;

  const positions: Position[] = board.rounds
    .map((round) => ({ round, up: balances.get(round.yesMint) ?? 0, down: balances.get(round.noMint) ?? 0 }))
    .filter((p) => p.up > 0 || p.down > 0);
  const usdc = balances.get(board.collateralMint) ?? 0;

  async function claim(p: Position) {
    if (!publicKey || !board) return;
    setBusy(p.round.round);
    setMessage(null);
    try {
      const keys = {
        market: new PublicKey(p.round.market),
        yesMint: new PublicKey(p.round.yesMint),
        noMint: new PublicKey(p.round.noMint),
        vault: new PublicKey(p.round.vault),
        collateralMint: new PublicKey(board.collateralMint),
      };
      const { tx, blockhash, lastValidBlockHeight } = await buildTx(connection, publicKey, [claimIx(publicKey, keys)]);
      const sig = await sendTransaction(tx, connection);
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(JSON.stringify(res.value.err));
      const won = p.round.outcome === "up" ? p.up : p.down;
      setMessage({ ok: true, text: won > 0 ? `Claimed ${formatUsdc(won)} mUSDC` : "Cleared the losing position", sig });
      await loadBalances();
    } catch (err) {
      setMessage({ ok: false, text: explainError(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="semiwide text-[clamp(1.6rem,3.4vw,2.4rem)] font-extrabold">Your positions</h1>
        <p className="text-muted">
          Wallet balance <span className="wide font-bold text-ink">{formatUsdc(usdc)}</span> mUSDC
        </p>
      </div>
      <div className="mt-3 min-h-6 text-sm" aria-live="polite">
        {message && (
          <p className={message.ok ? "text-up" : "text-down"}>
            {message.text}.{" "}
            {message.sig && (
              <a className="underline" href={explorer(message.sig, "tx")} target="_blank" rel="noreferrer">
                View transaction
              </a>
            )}
          </p>
        )}
      </div>
      {positions.length === 0 ? (
        <Empty title="You have no open or unclaimed positions">
          <Link href="/" className="mt-6 inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">
            Bet on this hour
          </Link>
        </Empty>
      ) : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {positions.map((p) => (
            <PositionRow key={p.round.round} p={p} busy={busy === p.round.round} onClaim={() => claim(p)} />
          ))}
        </ul>
      )}
    </>
  );
}

function PositionRow({ p, busy, onClaim }: { p: Position; busy: boolean; onClaim: () => void }) {
  const r = p.round;
  const settled = r.outcome !== null;
  const won = r.outcome === "up" ? p.up : r.outcome === "down" ? p.down : 0;
  const pUp = r.pUp ?? 0.5;
  const worth = p.up * pUp + p.down * (1 - pUp);
  return (
    <li className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="font-semibold">
          {r.symbol} above {formatPrice(r.strike)} at {dateHourUtc(r.endTs)}
        </p>
        <p className="mt-1 text-[15px] text-muted">
          {p.up > 0 && <span className="text-up">{formatUsdc(p.up)} Up</span>}
          {p.up > 0 && p.down > 0 && ", "}
          {p.down > 0 && <span className="text-down">{formatUsdc(p.down)} Down</span>}
          {settled
            ? `. Closed ${r.settle !== null ? formatPrice(r.settle) : ""}, ${r.outcome === "up" ? "Up" : "Down"} won.`
            : `. Worth about ${formatUsdc(worth)} mUSDC at current odds.`}
        </p>
      </div>
      {settled ? (
        <button
          onClick={onClaim}
          disabled={busy}
          className={`rounded-full px-6 py-3 font-semibold disabled:opacity-40 ${won > 0 ? "bg-up text-white" : "border border-line text-muted"}`}
        >
          {busy ? "Confirm in your wallet" : won > 0 ? `Claim ${formatUsdc(won)} mUSDC` : "Clear losing tokens"}
        </button>
      ) : (
        <span className="text-sm text-muted">Settles after {dateHourUtc(r.endTs)}</span>
      )}
    </li>
  );
}

function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="py-20">
      <h1 className="semiwide text-[clamp(1.4rem,3vw,2rem)] font-extrabold">{title}</h1>
      {children}
    </div>
  );
}
