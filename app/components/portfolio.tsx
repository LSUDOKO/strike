"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { claimIx, swapIxs } from "@strike/sdk/browser";
import { useBoard, useNow } from "@/lib/hooks";
import { dateHourUtc, explorer, formatPrice, formatUsdc, sideName } from "@/lib/format";
import { buildTx, explainError, marketKeys, quoteSwap } from "@/lib/tx";
import type { RoundView } from "@/lib/types";

interface Position {
  round: RoundView;
  up: number;
  down: number;
  upRaw: bigint;
  downRaw: bigint;
}

type Held = Map<string, { ui: number; raw: bigint }>;

export function Portfolio() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { data: board, error } = useBoard();
  const now = useNow();
  const [held, setHeld] = useState<{ owner: string; byMint: Held } | null>(null);
  const balances = publicKey && held?.owner === publicKey.toBase58() ? held.byMint : null;
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);

  const loadBalances = useCallback(async () => {
    if (!publicKey) return;
    const owner = publicKey.toBase58();
    const res = await connection
      .getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID })
      .catch(() => ({ value: [] }));
    const byMint: Held = new Map(
      res.value.map((a) => {
        const { mint, tokenAmount } = a.account.data.parsed.info;
        return [mint as string, { ui: tokenAmount.uiAmount as number, raw: BigInt(tokenAmount.amount as string) }];
      }),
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
    .map((round) => {
      const up = balances.get(round.yesMint);
      const down = balances.get(round.noMint);
      return { round, up: up?.ui ?? 0, down: down?.ui ?? 0, upRaw: up?.raw ?? 0n, downRaw: down?.raw ?? 0n };
    })
    .filter((p) => p.upRaw > 0n || p.downRaw > 0n);
  const usdc = balances.get(board.collateralMint)?.ui ?? 0;

  async function send(round: RoundView, label: string, run: () => Promise<{ text: string; sig: string }>) {
    setBusy(`${round.round}:${label}`);
    setMessage(null);
    try {
      setMessage({ ok: true, ...(await run()) });
      await loadBalances();
    } catch (err) {
      setMessage({ ok: false, text: explainError(err) });
    } finally {
      setBusy(null);
    }
  }

  async function sign(ixs: Parameters<typeof buildTx>[2]): Promise<string> {
    if (!publicKey) throw new Error("Connect a wallet first");
    const { tx, blockhash, lastValidBlockHeight } = await buildTx(connection, publicKey, ixs);
    const sig = await sendTransaction(tx, connection);
    const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    if (res.value.err) throw new Error(JSON.stringify(res.value.err));
    return sig;
  }

  function claim(p: Position) {
    return send(p.round, "claim", async () => {
      const sig = await sign([claimIx(publicKey!, marketKeys(p.round, board!.collateralMint))]);
      const won = p.round.outcome === "up" ? p.up : p.down;
      return { text: won > 0 ? `Claimed ${formatUsdc(won)} mUSDC` : "Cleared the losing position", sig };
    });
  }

  function sell(p: Position, side: "up" | "down") {
    return send(p.round, side, async () => {
      const keys = marketKeys(p.round, board!.collateralMint);
      const direction = side === "up" ? "YesToUsdc" : "NoToUsdc";
      const amount = side === "up" ? p.upRaw : p.downRaw;
      const quote = await quoteSwap(connection, publicKey!, keys, direction, amount);
      // Accept up to 2% less than the simulated proceeds before the program rejects the trade.
      const minOut = (quote * 98n) / 100n;
      const sig = await sign(swapIxs(publicKey!, keys, direction, amount, minOut > 0n ? minOut : 1n));
      const sold = `${formatUsdc(side === "up" ? p.up : p.down)} ${sideName(p.round, side)}`;
      return { text: `Sold ${sold} for about ${formatUsdc(Number(quote) / 1e6)} mUSDC`, sig };
    });
  }

  return (
    <>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="wide text-[clamp(2.8rem,7.5vw,5.6rem)] leading-[0.95] font-medium">Your positions</h1>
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
            <PositionRow
              key={p.round.round}
              p={p}
              busy={busy?.startsWith(p.round.round) ? busy.slice(p.round.round.length + 1) : null}
              tradable={now !== 0 && now < p.round.endTs - 5}
              onClaim={() => claim(p)}
              onSell={(side) => sell(p, side)}
            />
          ))}
        </ul>
      )}
      {positions.some((p) => p.round.outcome === null) && (
        <p className="mt-4 text-sm text-muted">
          You can sell Up or Down back to the pool until five seconds before the hour ends, at the pool&rsquo;s price less the 2% fee.
        </p>
      )}
    </>
  );
}

interface RowProps {
  p: Position;
  busy: string | null;
  tradable: boolean;
  onClaim: () => void;
  onSell: (side: "up" | "down") => void;
}

function PositionRow({ p, busy, tradable, onClaim, onSell }: RowProps) {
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
          {p.up > 0 && <span className="text-up">{formatUsdc(p.up)} {sideName(r, "up")}</span>}
          {p.up > 0 && p.down > 0 && ", "}
          {p.down > 0 && <span className="text-down">{formatUsdc(p.down)} {sideName(r, "down")}</span>}
          {settled
            ? `. Closed ${r.settle !== null ? formatPrice(r.settle) : ""}, ${sideName(r, r.outcome === "up" ? "up" : "down")} won.`
            : `. Worth about ${formatUsdc(worth)} mUSDC at current odds.`}
        </p>
      </div>
      {settled ? (
        <button
          onClick={onClaim}
          disabled={busy !== null}
          className={`rounded-full px-6 py-3 font-semibold disabled:opacity-40 ${won > 0 ? "bg-up text-white" : "border border-line text-muted"}`}
        >
          {busy ? "Confirm in your wallet" : won > 0 ? `Claim ${formatUsdc(won)} mUSDC` : "Clear losing tokens"}
        </button>
      ) : tradable ? (
        <div className="flex flex-wrap gap-2">
          {(["up", "down"] as const)
            .filter((side) => (side === "up" ? p.upRaw : p.downRaw) > 0n)
            .map((side) => (
              <button
                key={side}
                onClick={() => onSell(side)}
                disabled={busy !== null}
                className={`rounded-full border-2 px-5 py-2.5 font-semibold disabled:opacity-40 ${side === "up" ? "border-up text-up" : "border-down text-down"}`}
              >
                {busy === side ? "Confirm in your wallet" : `Sell ${sideName(r, side)}`}
              </button>
            ))}
        </div>
      ) : (
        <span className="text-sm text-muted">Settles after {dateHourUtc(r.endTs)}</span>
      )}
    </li>
  );
}

function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="py-20">
      <h1 className="semiwide text-[clamp(1.4rem,3vw,2rem)] font-semibold">{title}</h1>
      {children}
    </div>
  );
}
