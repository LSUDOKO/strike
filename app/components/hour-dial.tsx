import { formatPct, formatPrice } from "@/lib/format";

const SIZE = 340;
const R = 148;
const C = 2 * Math.PI * R;

/** The round as a clock face: the arc is the part of the hour gone, coloured by which side is winning now. */
export function HourDial({
  progress,
  price,
  strike,
  symbol,
}: {
  progress: number;
  price: number | null;
  strike: number;
  symbol: string;
}) {
  const p = Math.min(Math.max(progress, 0), 1);
  const move = price === null ? null : price / strike - 1;
  const side = move === null ? "muted" : move > 0 ? "up" : "down";
  const color = side === "up" ? "var(--color-up)" : side === "down" ? "var(--color-down)" : "var(--color-muted)";
  const ticks = Array.from({ length: 12 }, (_, i) => i);

  return (
    <figure className="relative mx-auto aspect-square w-full max-w-[340px]">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full -rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--color-line)" strokeWidth={14} />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          stroke={color}
          strokeWidth={14}
          strokeDasharray={`${C * p} ${C}`}
          style={{ transition: "stroke-dasharray 1s linear, stroke 0.4s" }}
        />
        {ticks.map((i) => {
          const a = (i / 12) * 2 * Math.PI;
          const r1 = R + 16;
          const r2 = R + (i % 3 === 0 ? 26 : 21);
          return (
            <line
              key={i}
              x1={SIZE / 2 + r1 * Math.cos(a)}
              y1={SIZE / 2 + r1 * Math.sin(a)}
              x2={SIZE / 2 + r2 * Math.cos(a)}
              y2={SIZE / 2 + r2 * Math.sin(a)}
              stroke={i === 0 ? "var(--color-strike)" : "var(--color-muted)"}
              strokeWidth={i === 0 ? 3 : 1.5}
            />
          );
        })}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-sm text-muted">{symbol} now</span>
        <span className="wide mt-1 text-[clamp(1.9rem,6vw,2.75rem)] leading-none font-extrabold">
          {price === null ? "…" : formatPrice(price)}
        </span>
        <span className="mt-3 text-sm text-muted">
          Strike <span className="font-semibold text-strike">{formatPrice(strike)}</span>
        </span>
        {move !== null && (
          <span className={`semiwide mt-1 text-lg font-bold ${side === "up" ? "text-up" : "text-down"}`}>
            {move > 0 ? "Up" : "Down"} {formatPct(move, true)}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
