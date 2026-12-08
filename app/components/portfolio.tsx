"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { claimIx, swapIxs } from "@strike/sdk/browser";
import { useBoard, useNow } from "@/lib/hooks";
import {
  dateHourUtc,
  explorer,
  formatPrice,
  formatUsdc,
  sideName,
  untilLong,
} from "@/lib/format";
import { PageHead } from "./page-head";
import {
  Coin,
  Icon,
  ResultPill,
  Segmented,
  StatCard,
  card,
  type IconName,
} from "./ui";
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
  const [held, setHeld] = useState<{ owner: string; byMint: Held } | null>(
    null,
  );
  const balances =
    publicKey && held?.owner === publicKey.toBase58() ? held.byMint : null;
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    ok: boolean;
    text: string;
    sig?: string;
  } | null>(null);
  const [tab, setTab] = useState<"open" | "settled">("open");

  const loadBalances = useCallback(async () => {
    if (!publicKey) return;
    const owner = publicKey.toBase58();
    const res = await connection
      .getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID })
      .catch(() => ({ value: [] }));
    const byMint: Held = new Map(
      res.value.map((a) => {
        const { mint, tokenAmount } = a.account.data.parsed.info;
        return [
          mint as string,
          {
            ui: tokenAmount.uiAmount as number,
            raw: BigInt(tokenAmount.amount as string),
          },
        ];
      }),
    );
    setHeld({ owner, byMint });
  }, [publicKey, connection]);

  useEffect(() => {
    // The state update happens after the RPC await, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadBalances();
  }, [loadBalances]);

  const head = (
    <PageHead
      title="Your positions"
      sub="Open bets and unclaimed winnings held by this wallet"
    >
      A position is the Up and Down tokens in your wallet. Sell either back to
      the pool until five seconds before its round closes; once the round
      settles, the winning side claims 1 mUSDC a token and the losing side can
      be cleared.
    </PageHead>
  );
  if (!publicKey)
    return (
      <>
        {head}
        <Empty
          icon="wallet"
          title="Connect a wallet to see your positions"
          text="Your Up and Down tokens are read straight from your wallet's token accounts."
        >
          <button
            onClick={() => setVisible(true)}
            className="mt-5 rounded-full bg-ink px-6 py-3 font-semibold text-paper"
          >
            Connect wallet
          </button>
        </Empty>
      </>
    );
  if (!board || !balances)
    return (
      <>
        {head}
        <p className="py-16 text-muted">
          {error ?? "Reading your token accounts…"}
        </p>
      </>
    );

  const positions: Position[] = board.rounds
    .map((round) => {
      const up = balances.get(round.yesMint);
      const down = balances.get(round.noMint);
      return {
        round,
        up: up?.ui ?? 0,
        down: down?.ui ?? 0,
        upRaw: up?.raw ?? 0n,
        downRaw: down?.raw ?? 0n,
      };
    })
    .filter((p) => p.upRaw > 0n || p.downRaw > 0n);
  const usdc = balances.get(board.collateralMint)?.ui ?? 0;

  async function send(
    round: RoundView,
    label: string,
    run: () => Promise<{ text: string; sig: string }>,
  ) {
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
    const { tx, blockhash, lastValidBlockHeight } = await buildTx(
      connection,
      publicKey,
      ixs,
    );
    const sig = await sendTransaction(tx, connection);
    const res = await connection.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight },
      "confirmed",
    );
    if (res.value.err) throw new Error(JSON.stringify(res.value.err));
    return sig;
  }

  function claim(p: Position) {
    return send(p.round, "claim", async () => {
      const sig = await sign([
        claimIx(publicKey!, marketKeys(p.round, board!.collateralMint)),
      ]);
      const won = p.round.outcome === "up" ? p.up : p.down;
      return {
        text:
          won > 0
            ? `Claimed ${formatUsdc(won)} mUSDC`
            : "Cleared the losing position",
        sig,
      };
    });
  }

  function sell(p: Position, side: "up" | "down") {
    return send(p.round, side, async () => {
      const keys = marketKeys(p.round, board!.collateralMint);
      const direction = side === "up" ? "YesToUsdc" : "NoToUsdc";
      const amount = side === "up" ? p.upRaw : p.downRaw;
      const quote = await quoteSwap(
        connection,
        publicKey!,
        keys,
        direction,
        amount,
      );
      // Accept up to 2% less than the simulated proceeds before the program rejects the trade.
      const minOut = (quote * 98n) / 100n;
      const sig = await sign(
        swapIxs(publicKey!, keys, direction, amount, minOut > 0n ? minOut : 1n),
      );
      const sold = `${formatUsdc(side === "up" ? p.up : p.down)} ${sideName(p.round, side)}`;
      return {
        text: `Sold ${sold} for about ${formatUsdc(Number(quote) / 1e6)} mUSDC`,
        sig,
      };
    });
  }

  const open = positions.filter((p) => p.round.outcome === null);
  const settled = positions.filter((p) => p.round.outcome !== null);
  const worth = open.reduce(
    (t, p) =>
      t + p.up * (p.round.pUp ?? 0.5) + p.down * (1 - (p.round.pUp ?? 0.5)),
    0,
  );
  const claimable = settled.reduce(
    (t, p) => t + (p.round.outcome === "up" ? p.up : p.down),
    0,
  );
  const list = tab === "open" ? open : settled;

  return (
    <>
      {head}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Wallet balance"
          icon="wallet"
          value={formatUsdc(usdc)}
          unit="mUSDC"
          foot="Ready to bet"
        />
        <StatCard
          label="Open positions"
          icon="pulse"
          value={String(open.length)}
          foot="In running rounds"
        />
        <StatCard
          label="Worth at current odds"
          icon="bars"
          value={formatUsdc(worth)}
          unit="mUSDC"
          foot="Pool prices, before fees"
        />
        <StatCard
          label="Ready to claim"
          icon="coin"
          tone={claimable > 0 ? "text-up" : ""}
          value={formatUsdc(claimable)}
          unit="mUSDC"
          foot={`${settled.length} settled position${settled.length === 1 ? "" : "s"}`}
        />
      </div>

      <section className={`${card} mt-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <Segmented
            label="Positions"
            value={tab}
            onChange={setTab}
            options={[
              { id: "open", label: `Open (${open.length})` },
              { id: "settled", label: `Settled (${settled.length})` },
            ]}
          />
          <p className="min-h-5 text-[13px]" aria-live="polite">
            {message && (
              <span className={message.ok ? "text-up" : "text-down"}>
                {message.text}.{" "}
                {message.sig && (
                  <a
                    className="underline"
                    href={explorer(message.sig, "tx")}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View transaction
                  </a>
                )}
              </span>
            )}
          </p>
        </div>
        {list.length === 0 ? (
          <div className="border-t border-line/70 px-5 py-12 text-center">
            <p className="font-semibold">
              {tab === "open" ? "No open positions" : "Nothing to claim"}
            </p>
            <p className="mt-1 text-[14px] text-muted">
              {tab === "open"
                ? "Bets you place show up here until their round settles."
                : "Settled positions wait here until you claim or clear them."}
            </p>
            {tab === "open" && (
              <Link
                href="/#trade"
                className="mt-4 inline-block rounded-full bg-ink px-5 py-2.5 text-[14px] font-semibold text-paper"
              >
                Bet on this hour
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[14px]">
              <thead className="bg-card/60 text-[13px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Market</th>
                  <th className="py-2.5 pr-4 font-medium">Holding</th>
                  <th className="py-2.5 pr-4 font-medium">
                    {tab === "open" ? "Worth now" : "Payout"}
                  </th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <PositionRow
                    key={p.round.round}
                    p={p}
                    now={now}
                    busy={
                      busy?.startsWith(p.round.round)
                        ? busy.slice(p.round.round.length + 1)
                        : null
                    }
                    tradable={now !== 0 && now < p.round.endTs - 5}
                    onClaim={() => claim(p)}
                    onSell={(side) => sell(p, side)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

interface RowProps {
  p: Position;
  now: number;
  busy: string | null;
  tradable: boolean;
  onClaim: () => void;
  onSell: (side: "up" | "down") => void;
}

function PositionRow({ p, now, busy, tradable, onClaim, onSell }: RowProps) {
  const r = p.round;
  const settled = r.outcome !== null;
  const won = r.outcome === "up" ? p.up : r.outcome === "down" ? p.down : 0;
  const pUp = r.pUp ?? 0.5;
  const worth = p.up * pUp + p.down * (1 - pUp);
  return (
    <tr className="border-t border-line/70">
      <td className="px-5 py-3">
        <span className="flex items-center gap-2.5">
          <Coin symbol={r.symbol} className="h-7 w-7 text-[11px]" />
          <span>
            <span className="block font-semibold">
              {r.vol
                ? `${r.symbol} moves vs ${formatPrice(r.strike)}`
                : `${r.symbol} above ${formatPrice(r.strike)}`}
            </span>
            <span className="text-[12px] text-muted">
              Closes {dateHourUtc(r.endTs)}
            </span>
          </span>
        </span>
      </td>
      <td className="py-3 pr-4">
        <span className="flex flex-wrap gap-1.5 text-[13px] font-semibold tabular-nums">
          {p.up > 0 && (
            <span className="rounded-md bg-up/10 px-1.5 py-0.5 text-up">
              {formatUsdc(p.up)} {sideName(r, "up")}
            </span>
          )}
          {p.down > 0 && (
            <span className="rounded-md bg-down/10 px-1.5 py-0.5 text-down">
              {formatUsdc(p.down)} {sideName(r, "down")}
            </span>
          )}
        </span>
      </td>
      <td className="py-3 pr-4 font-semibold tabular-nums">
        {formatUsdc(settled ? won : worth)} mUSDC
      </td>
      <td className="py-3 pr-4 text-[13px]">
        {settled ? (
          <ResultPill round={r} />
        ) : (
          <span className="flex items-center gap-1.5 text-muted">
            <span className="h-2 w-2 rounded-full bg-up" aria-hidden /> Live ·{" "}
            {now ? untilLong(r.endTs - now) : "…"} left
          </span>
        )}
      </td>
      <td className="py-3 pr-5 text-right whitespace-nowrap">
        {settled ? (
          <button
            onClick={onClaim}
            disabled={busy !== null}
            className={`rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-40 ${won > 0 ? "bg-up text-white" : "border border-line text-muted hover:border-ink"}`}
          >
            {busy
              ? "Confirm in your wallet"
              : won > 0
                ? `Claim ${formatUsdc(won)} mUSDC`
                : "Clear losing tokens"}
          </button>
        ) : tradable ? (
          <span className="inline-flex gap-2">
            {(["up", "down"] as const)
              .filter((side) => (side === "up" ? p.upRaw : p.downRaw) > 0n)
              .map((side) => (
                <button
                  key={side}
                  onClick={() => onSell(side)}
                  disabled={busy !== null}
                  className={`rounded-lg border px-3 py-1.5 text-[13px] font-semibold disabled:opacity-40 ${side === "up" ? "border-up text-up" : "border-down text-down"}`}
                >
                  {busy === side
                    ? "Confirm in your wallet"
                    : `Sell ${sideName(r, side)}`}
                </button>
              ))}
          </span>
        ) : (
          <span className="text-[13px] text-muted">
            Settles after {dateHourUtc(r.endTs)}
          </span>
        )}
      </td>
    </tr>
  );
}

function Empty({
  icon,
  title,
  text,
  children,
}: {
  icon: IconName;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={`${card} px-6 py-14 text-center`}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-card text-muted">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-xl font-semibold">{title}</h2>
      <p className="mt-1 text-[14px] text-muted">{text}</p>
      {children}
    </div>
  );
}
