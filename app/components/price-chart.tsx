import { formatPrice, hourUtc } from "@/lib/format";

const W = 1000;
const H = 300;

interface Props {
  /** [unix seconds, price], oldest first. */
  points: [number, number][];
  /** The line the round is decided against; two lines (a band) on a volatility round. */
  lines: number[];
  start: number;
  end: number;
  now: number;
  /** Shade the area above the line green and below red; off for bands. */
  shade: boolean;
}

/** The price since the round opened, against its strike, with the time left as empty space to the right. */
export function PriceChart({ points, lines, start, end, now, shade }: Props) {
  const pts = points.filter(([t]) => t >= start && t <= now);
  if (pts.length < 2) {
    return <div className="grid h-[260px] place-items-center rounded-2xl bg-card text-sm text-muted">Loading the price since {hourUtc(start)}…</div>;
  }
  const values = [...pts.map(([, p]) => p), ...lines];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.3 || max * 0.001;
  const lo = min - pad;
  const hi = max + pad;
  const x = (t: number) => ((t - start) / (end - start)) * W;
  const y = (p: number) => H - ((p - lo) / (hi - lo)) * H;
  const line = pts.map(([t, p], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(p).toFixed(1)}`).join("");
  const sY = y(lines[0]);
  const [lt, lp] = pts[pts.length - 1];
  const area = `${line}L${x(lt).toFixed(1)} ${sY.toFixed(1)}L${x(pts[0][0]).toFixed(1)} ${sY.toFixed(1)}Z`;
  const above = lp > lines[0];
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const ticks = [0.2, 0.5, 0.8].map((f) => lo + (hi - lo) * f);

  return (
    <div className="relative h-[260px] pr-16 pb-6 sm:h-[300px]">
      <div className="relative h-full">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <clipPath id="pc-above">
              <rect x="0" y="0" width={W} height={sY} />
            </clipPath>
            <clipPath id="pc-below">
              <rect x="0" y={sY} width={W} height={H - sY} />
            </clipPath>
            <linearGradient id="pc-up" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--color-up)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--color-up)" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="pc-down" x1="0" x2="0" y1="1" y2="0">
              <stop offset="0" stopColor="var(--color-down)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--color-down)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {shade && (
            <>
              <path d={area} fill="url(#pc-up)" clipPath="url(#pc-above)" />
              <path d={area} fill="url(#pc-down)" clipPath="url(#pc-below)" />
            </>
          )}
          {lines.map((v) => (
            <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#e3a008" strokeWidth="1.4" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={x(now)} x2={x(now)} y1="0" y2={H} stroke="var(--color-muted)" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          <path d={line} fill="none" stroke={shade ? (above ? "var(--color-up)" : "var(--color-down)") : "var(--color-ink)"} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: pct(x(lt), W), top: pct(y(lp), H) }}
          aria-hidden
        >
          <span className={`block h-2.5 w-2.5 rounded-full ring-4 ${above || !shade ? "bg-up ring-up/20" : "bg-down ring-down/20"}`} />
        </span>
        {ticks.map((v) => (
          <span key={v} className="absolute left-full ml-2 -translate-y-1/2 text-[11px] text-muted tabular-nums" style={{ top: pct(y(v), H) }}>
            {formatPrice(v)}
          </span>
        ))}
        {lines.map((v, i) => (
          <span key={v}>
            <span className="absolute left-full ml-1 -translate-y-1/2 rounded-md bg-[#f5c542] px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums" style={{ top: pct(y(v), H) }}>
              {formatPrice(v)}
            </span>
            <span className="absolute left-2 -translate-y-1/2 rounded-md bg-[#fff4d6] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#8a6100] uppercase" style={{ top: pct(y(v), H) }}>
              {lines.length > 1 ? (i ? "Upper band" : "Lower band") : "Strike target"} {formatPrice(v)}
            </span>
          </span>
        ))}
        <span
          className={`absolute left-full z-10 ml-1 -translate-y-1/2 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums ${!shade ? "bg-ink" : above ? "bg-up" : "bg-down"}`}
          style={{ top: pct(y(lp), H) }}
        >
          {formatPrice(lp)}
        </span>
        <span className="absolute top-full mt-1.5 left-0 text-[11px] text-muted">{hourUtc(start)}</span>
        {x(now) / W > 0.12 && x(now) / W < 0.8 && (
          <span className="absolute top-full mt-1.5 -translate-x-1/2 text-[11px] text-muted" style={{ left: pct(x(now), W) }}>
            now
          </span>
        )}
        <span className="absolute top-full right-0 mt-1.5 text-[11px] font-semibold">Closes {hourUtc(end)}</span>
      </div>
    </div>
  );
}

/** A tiny price line for the market list. */
export function Sparkline({ points, up }: { points: [number, number][]; up: boolean }) {
  if (points.length < 2) return <span className="h-6 w-16" />;
  const ps = points.map(([, p]) => p);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps) || 1;
  const d = ps.map((p, i) => `${i ? "L" : "M"}${((i / (ps.length - 1)) * 64).toFixed(1)} ${(22 - ((p - lo) / (hi - lo || 1)) * 20).toFixed(1)}`).join("");
  return (
    <svg viewBox="0 0 64 24" className="h-6 w-16" aria-hidden>
      <path d={d} fill="none" stroke={up ? "var(--color-up)" : "var(--color-down)"} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
