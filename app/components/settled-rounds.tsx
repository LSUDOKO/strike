"use client";
import { useBoard } from "@/lib/hooks";
import { explorer, formatUsdc } from "@/lib/format";
import { RoundList } from "./round-list";

export function SettledRounds() {
  const { data: board, error } = useBoard();
  if (!board) return <p className="py-24 text-muted">{error ?? "Loading rounds from devnet…"}</p>;
  const done = board.rounds.filter((r) => r.outcome !== null);
  const ups = done.filter((r) => r.outcome === "up").length;

  return (
    <>
      <h1 className="semiwide mt-8 max-w-2xl text-[clamp(1.6rem,3.4vw,2.4rem)] leading-tight font-extrabold">Every round, with the prices that settled it</h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">
        Each strike is the first Pyth price published at or after the hour starts, and each close the first at or after it ends. The Strike
        program checks both on-chain against the signed Pyth update, so nobody picks the price or the result.
      </p>
      <dl className="mt-10 grid max-w-3xl grid-cols-2 gap-6 sm:grid-cols-4">
        <Stat label="Rounds settled" value={String(done.length)} />
        <Stat label="Up won" value={String(ups)} />
        <Stat label="Down won" value={String(done.length - ups)} />
        <Stat label="Treasury" value={`${formatUsdc(board.treasury.usdc)} mUSDC`} href={explorer(board.treasury.address)} />
      </dl>
      <section className="mt-12">
        <RoundList rounds={done} showSymbol />
      </section>
    </>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="wide mt-1 text-2xl font-extrabold">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
