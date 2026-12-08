"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { m, useReducedMotion } from "motion/react";
import { MARK_PATH, MARK_T } from "./logo";

const LINKS = [
  { href: "/", label: "Trade" },
  { href: "/portfolio", label: "Positions" },
  { href: "/rounds", label: "Rounds" },
  { href: "/stats", label: "Leaderboard" },
  { href: "/vault", label: "Be the house" },
];

const two = (n: number) => String(n).padStart(2, "0");

/** UTC now and the time to the next hourly open; both tick every second once mounted. */
function Clocks() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const d = now === null ? null : new Date(now);
  const left = now === null ? null : 3600 - (Math.floor(now / 1000) % 3600);
  const rows = [
    {
      label: "UTC now",
      value: d
        ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`
        : "--:--:--",
    },
    {
      label: "Next round opens in",
      value:
        left === null
          ? "--:--"
          : `${two(Math.floor(left / 60))}:${two(left % 60)}`,
    },
    { label: "Settles from", value: "Pyth" },
  ];
  return (
    <dl className="flex flex-wrap gap-2 text-[12px]">
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex gap-1.5 rounded-lg border border-line px-2.5 py-1.5"
        >
          <dt className="text-muted">{r.label}:</dt>
          <dd className="font-semibold tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The falcon, whole: it stoops into place when the footer scrolls in, then hangs on the wind,
 * its hatching drifting and three speed lines streaming off its tail.
 */
function Falcon() {
  const still = useReducedMotion();
  return (
    <m.div
      className="mx-auto w-[min(560px,82vw)]"
      initial={{ opacity: 0, x: "-28%", y: "-22%", rotate: -10, scale: 0.85 }}
      whileInView={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
      viewport={{ once: true, margin: "0px 0px -15% 0px" }}
      transition={{ type: "spring", stiffness: 55, damping: 13 }}
    >
      <m.svg
        viewBox="-20 5 86 47"
        className="block w-full"
        aria-hidden
        animate={still ? undefined : { y: [0, -8, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
      >
        <defs>
          <pattern
            id="falcon-hatch"
            width="1.6"
            height="1.6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-45)"
          >
            <rect width="0.7" height="1.6" fill="var(--color-sky)" />
            {!still && (
              <animate
                attributeName="x"
                from="0"
                to="1.6"
                dur="1.4s"
                repeatCount="indefinite"
              />
            )}
          </pattern>
        </defs>
        <g transform={MARK_T}>
          {[25, 32, 39].map((y, i) => (
            <m.path
              key={y}
              d={`M${-26 + i * 6} ${y}H${4 - i}`}
              stroke="var(--color-sky)"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeDasharray="6 4"
              fill="none"
              initial={{ opacity: 0 }}
              whileInView={{
                opacity: 0.6,
                strokeDashoffset: still ? 0 : [0, 10],
              }}
              viewport={{ once: true }}
              transition={{
                opacity: { delay: 0.6 + i * 0.12, duration: 0.5 },
                strokeDashoffset: {
                  duration: 0.9,
                  repeat: Infinity,
                  ease: "linear",
                },
              }}
            />
          ))}
          <path d={MARK_PATH} fill="url(#falcon-hatch)" />
          <path
            d={MARK_PATH}
            fill="none"
            stroke="var(--color-sky)"
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <circle cx="53.5" cy="30.6" r="1.5" fill="var(--color-paper)" />
        </g>
      </m.svg>
    </m.div>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 overflow-hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-10 gap-y-5 border-t border-line px-5 py-7 sm:px-8">
        <div className="flex items-center gap-4">
          <p className="serif text-[36px] leading-none">Strike</p>
          <p className="max-w-[17rem] text-[13px] leading-snug text-muted">
            Hourly crypto markets on Solana, settled on-chain from Pyth. Devnet,
            test money only.
          </p>
        </div>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]"
        >
          {LINKS.map((l, i) => (
            <span key={l.href} className="flex items-center gap-2">
              {i > 0 && (
                <span className="text-muted" aria-hidden>
                  ·
                </span>
              )}
              <Link
                href={l.href}
                className="hover:underline hover:underline-offset-4"
              >
                {l.label}
              </Link>
            </span>
          ))}
        </nav>
        <div className="lg:ml-auto">
          <Clocks />
        </div>
      </div>
      <div className="pt-2 pb-10">
        <Falcon />
      </div>
    </footer>
  );
}
