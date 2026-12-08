"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HatchedMark } from "./logo";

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
    { label: "UTC now", value: d ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}` : "--:--:--", on: true },
    { label: "Next round opens in", value: left === null ? "--:--" : `${two(Math.floor(left / 60))}:${two(left % 60)}`, on: false },
    { label: "Settles from", value: "Pyth", on: false },
  ];
  return (
    <dl className="grid gap-1.5 text-[15px]">
      {rows.map((r) => (
        <div key={r.label} className={`flex justify-between gap-6 ${r.on ? "text-ink" : "text-muted"}`}>
          <dt>{r.label}</dt>
          <dd className="tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Footer() {
  return (
    <footer className="mt-32 overflow-hidden">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 md:grid-cols-[1.4fr_0.6fr_1fr]">
        <div>
          <p className="serif text-[clamp(3.5rem,9vw,6.5rem)] leading-[0.9]">Strike</p>
          <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-muted">Hourly crypto markets on Solana, settled on-chain from Pyth. Devnet, test money only.</p>
        </div>
        <nav aria-label="Footer" className="grid content-start gap-1.5 text-[15px]">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="w-fit hover:underline hover:underline-offset-4">
              {l.label}
            </Link>
          ))}
        </nav>
        <Clocks />
      </div>
      <HatchedMark className="mx-auto -mb-[18%] mt-10 block w-[min(900px,92vw)]" />
    </footer>
  );
}
