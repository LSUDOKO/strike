import { formatPct, sideName } from "@/lib/format";
import type { RoundView } from "@/lib/types";

/** The white card every panel sits in. */
export const card = "rounded-2xl border border-line/80 bg-paper shadow-[0_6px_24px_rgba(14,15,20,0.05)]";

const PATHS = {
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  up: "M3 17l6-6 4 4 8-8M15 7h6v6",
  down: "M3 7l6 6 4-4 8 8M15 17h6v-6",
  safe: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  users: "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  swap: "M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7",
  bars: "M6 20v-6M12 20V8M18 20V4",
  receipt: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6",
  wallet: "M20 7V5H5a2 2 0 0 0 0 4h15v10H5a2 2 0 0 1-2-2V7M16 14h.01",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15 9.5c0-1.4-1.3-2-3-2s-3 .8-3 2c0 2.8 6 1.2 6 4 0 1.3-1.3 2-3 2s-3-.7-3-2M12 6v1.5M12 16.5V18",
  pulse: "M3 12h4l3-7 4 14 3-7h4",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M5 12l5 5 9-10",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  zap: "M13 2 4 14h7l-1 8 9-12h-7z",
  verified: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6",
  live: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
  out: "M7 17 17 7M8 7h9v9",
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

const COIN_LOGO: Record<string, string> = { SOL: "/coins/sol.svg", BTC: "/coins/btc.svg", ETH: "/coins/eth.svg" };

/** The asset's logo (Solana, Bitcoin, Ethereum), or a plain disc with its initial for anything else. */
export function Coin({ symbol, className = "h-5 w-5 text-[10px]" }: { symbol: string; className?: string }) {
  const logo = COIN_LOGO[symbol];
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" aria-hidden width={24} height={24} className={`shrink-0 rounded-full ${className}`} />;
  }
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-muted font-bold text-white ${className}`}>
      {symbol[0]}
    </span>
  );
}

/** "▲ Up +0.15%": a settled round's winner and the move that decided it. */
export function ResultPill({ round }: { round: RoundView }) {
  if (!round.outcome) return <span className="text-muted">Open</span>;
  const up = round.outcome === "up";
  const move = round.settle === null ? null : round.settle / round.strike - 1;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold whitespace-nowrap ${up ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}>
      {up ? "▲" : "▼"} {sideName(round, round.outcome)} {move !== null && <span className="font-normal">{formatPct(move, true)}</span>}
    </span>
  );
}

/** One headline number in a card. */
export function StatCard({ label, icon, value, unit, tone = "", foot, badge }: { label: string; icon: IconName; value: string; unit?: string; tone?: string; foot?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className={`${card} p-5`}>
      <div className="flex items-start justify-between gap-3 text-[14px] text-muted">
        <span>{label}</span>
        <Icon name={icon} className="h-5 w-5 shrink-0" />
      </div>
      <p className={`mt-2 text-[clamp(1.8rem,3vw,2.2rem)] leading-none font-semibold tabular-nums ${tone}`}>
        {value}
        {unit && <span className="ml-1.5 text-[15px] font-medium text-muted">{unit}</span>}
      </p>
      {(foot || badge) && (
        <div className="mt-4 flex items-center justify-between gap-2 text-[12px]">
          {foot && <span className="rounded-md bg-card px-2 py-1 text-muted">{foot}</span>}
          {badge}
        </div>
      )}
    </div>
  );
}

/** A row of mutually exclusive buttons on a grey track. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: React.ReactNode }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex gap-1 rounded-xl bg-card p-1 text-[14px]">
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 whitespace-nowrap ${value === o.id ? "bg-paper font-semibold shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A thin bordered strip of facts separated by dots. */
export function InfoStrip({ items }: { items: React.ReactNode[] }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line/80 bg-card/60 px-4 py-3 text-[13px] text-muted">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-3">
          {i > 0 && <span aria-hidden>•</span>}
          {it}
        </span>
      ))}
    </p>
  );
}

/** "6BA9…LSQk" */
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
