"use client";
import { useState } from "react";
import { useBoard } from "@/lib/hooks";
import { dateHourUtc, explorer, formatPct, formatUsdc } from "@/lib/format";
import { RoundList } from "./round-list";
import { PageHead } from "./page-head";
import { Coin, Icon, Segmented, StatCard } from "./ui";

const PAGE = 25;

export function SettledRounds() {
  const { data: board, error } = useBoard();
  const [asset, setAsset] = useState("all");
  const [result, setResult] = useState<"all" | "up" | "down">("all");
  const [query, setQuery] = useState("");
  const [day, setDay] = useState("");
  const [shown, setShown] = useState(PAGE);

  const head = (
    <PageHead title="Settled rounds" sub="Every expired round, with the two Pyth prices that resolved it on-chain">
      Each strike is the first Pyth price published at or after the round starts, and each close the first at or after it ends. The Strike program checks both on-chain against
      the signed Pyth update, so nobody picks the price or the result.
    </PageHead>
  );
  if (!board)
    return (
      <>
        {head}
        <p className="py-16 text-muted">{error ?? "Loading rounds from devnet…"}</p>
      </>
    );

  const done = board.rounds.filter((r) => r.outcome !== null);
  const ups = done.filter((r) => r.outcome === "up").length;
  const share = (n: number) => (done.length ? formatPct(n / done.length) : "–");
  const q = query.trim().toLowerCase();
  const rows = done.filter(
    (r) =>
      (asset === "all" || r.symbol === asset) &&
      (result === "all" || r.outcome === result) &&
      (!day || new Date((r.level === null ? r.t0 : r.endTs) * 1000).toISOString().startsWith(day)) &&
      (!q || `${r.symbol} ${dateHourUtc(r.level === null ? r.t0 : r.endTs)} ${r.round} ${r.market}`.toLowerCase().includes(q)),
  );
  const reset = () => setShown(PAGE);

  return (
    <>
      {head}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Rounds settled" icon="list" value={String(done.length)} foot={`${board.assets.length} assets`} />
        <StatCard
          label="Up won"
          icon="up"
          tone="text-up"
          value={String(ups)}
          foot={`${share(ups)} of rounds`}
          badge={<span className="rounded-md bg-up/10 px-2 py-1 font-semibold text-up">▲ Up</span>}
        />
        <StatCard
          label="Down won"
          icon="down"
          tone="text-down"
          value={String(done.length - ups)}
          foot={`${share(done.length - ups)} of rounds`}
          badge={<span className="rounded-md bg-down/10 px-2 py-1 font-semibold text-down">▼ Down</span>}
        />
        <StatCard
          label="Treasury, mUSDC"
          icon="safe"
          value={formatUsdc(board.treasury.usdc)}
          foot={
            <a href={explorer(board.treasury.address)} target="_blank" rel="noreferrer" className="hover:text-ink">
              Held on-chain ↗
            </a>
          }
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented
          label="Asset"
          value={asset}
          onChange={(v) => {
            setAsset(v);
            reset();
          }}
          options={[
            { id: "all", label: "All assets" },
            ...board.assets.map((a) => ({
              id: a.symbol,
              label: (
                <>
                  <Coin symbol={a.symbol} /> {a.symbol}
                </>
              ),
            })),
          ]}
        />
        <Segmented
          label="Result"
          value={result}
          onChange={(v) => {
            setResult(v);
            reset();
          }}
          options={[
            { id: "all", label: "All" },
            { id: "up", label: "Up won" },
            { id: "down", label: "Down won" },
          ]}
        />
        <label className="ml-auto flex min-w-[14rem] flex-1 items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-[14px] sm:max-w-xs">
          <Icon name="search" className="h-4 w-4 text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search round or hour…" aria-label="Search rounds" className="w-full bg-transparent outline-none" />
        </label>
        <input
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          aria-label="Day (UTC)"
          title="Only rounds on this UTC day"
          className="rounded-xl border border-line bg-paper px-3 py-2 text-[14px] text-muted"
        />
      </div>

      <section className="mt-4">
        <RoundList rounds={rows.slice(0, shown)} />
        {rows.length > shown && (
          <button onClick={() => setShown((n) => n + PAGE)} className="mx-auto mt-4 block rounded-xl border border-line px-5 py-2 text-[14px] font-semibold hover:border-ink">
            Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}
          </button>
        )}
      </section>
    </>
  );
}
