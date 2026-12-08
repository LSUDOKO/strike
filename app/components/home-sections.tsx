"use client";
import Link from "next/link";
import { m } from "motion/react";
import { PillLink } from "./hero";
import { Reveal } from "./motion";
import { Icon } from "./ui";
import { useNow } from "@/lib/hooks";
import { hourUtc } from "@/lib/format";

const TICKS = Array.from({ length: 60 }, (_, i) => i);

/** Full-bleed blue band: the globe turns inside a clock face whose ring fills as the hour runs out. */
export function ClockBand() {
  const now = useNow();
  const into = now ? (now % 3600) / 3600 : 0;
  const close = now ? (Math.floor(now / 3600) + 1) * 3600 : null;
  const chips = [
    { label: "Pyth price at :00", pos: "left-[0%] top-[22%]", dot: "bg-pink" },
    { label: "Solana program", pos: "right-[-2%] top-[44%]", dot: "bg-lilac" },
    { label: "pm-AMM pool", pos: "left-[6%] bottom-[18%]", dot: "bg-up" },
  ];
  const facts = [
    { icon: "verified" as const, label: "0 human resolvers" },
    { icon: "clock" as const, label: "60-minute rounds" },
    { icon: "zap" as const, label: "Pyth signed prices" },
  ];
  return (
    <section
      id="how"
      className="relative left-1/2 mt-24 w-screen -translate-x-1/2 scroll-mt-20 overflow-hidden bg-sky text-paper"
    >
      {/* The hero's sky, drained to the band's blue. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/art/hero-sky.png"
        alt=""
        aria-hidden
        className="pixel absolute inset-0 h-full w-full object-cover opacity-45 mix-blend-luminosity"
      />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 py-24 sm:px-8 md:grid-cols-[1fr_1.05fr]">
        <div>
          <Reveal>
            <h2 className="text-[clamp(3rem,6.6vw,5.4rem)] leading-[0.98] font-medium tracking-tight">
              Settled by
              <br />
              the <span className="serif italic">clock</span>
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="mt-7 max-w-lg text-[17px] leading-relaxed text-paper/90">
              Each round opens on the hour with the first Pyth price as its
              strike and closes on the next. Anyone can settle it: the program
              reads the closing price on-chain and pays the winning side
              straight from the pool. Nobody votes, nobody can overrule the
              clock.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {facts.map((f) => (
                <li
                  key={f.label}
                  className="flex items-center gap-1.5 rounded-full border border-paper/25 bg-paper/10 px-3 py-1.5 text-[13px] backdrop-blur-sm"
                >
                  <Icon name={f.icon} className="h-4 w-4" /> {f.label}
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <PillLink href="/rounds">See settled rounds</PillLink>
            </div>
          </Reveal>
        </div>

        <div className="relative mx-auto aspect-square w-full max-w-[480px]">
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 h-full w-full"
            aria-hidden
          >
            <circle
              cx="50"
              cy="50"
              r="49.5"
              fill="none"
              stroke="white"
              strokeOpacity="0.25"
              strokeWidth="0.3"
            />
            <circle
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke="white"
              strokeOpacity="0.18"
              strokeWidth="1.6"
            />
            {/* The hour so far, filling clockwise from the top. */}
            <circle
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke="white"
              strokeWidth="1.6"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={`${into} 1`}
              transform="rotate(-90 50 50)"
            />
            {TICKS.map((i) => (
              <line
                key={i}
                x1="50"
                y1={i % 5 ? 6.2 : 5.2}
                x2="50"
                y2="8"
                stroke="white"
                strokeOpacity={i % 5 ? 0.35 : 0.8}
                strokeWidth={i % 5 ? 0.35 : 0.6}
                transform={`rotate(${i * 6} 50 50)`}
              />
            ))}
            <circle
              cx="50"
              cy="3"
              r="1.6"
              fill="white"
              transform={`rotate(${into * 360} 50 50)`}
            />
          </svg>
          <m.div
            className="globe absolute inset-[13%] rounded-full"
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 1.1 }}
          />
          {chips.map((c, i) => (
            <m.span
              key={c.label}
              className={`absolute ${c.pos} flex items-center gap-2 rounded-lg bg-paper/95 px-3 py-1.5 text-sm font-semibold text-ink shadow-[0_6px_24px_rgba(14,15,20,0.15)]`}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.5 + i * 0.18 }}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${c.dot}`} />
              {c.label}
            </m.span>
          ))}
          {close && (
            <span className="absolute top-[6%] right-[2%] flex items-center gap-1.5 rounded-full border border-paper/40 bg-[#0b5fa3]/70 px-3 py-1 text-[12px] font-medium backdrop-blur-sm">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-paper" />{" "}
              {hourUtc(close)} close · read on-chain
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

const STAMPS = [
  {
    img: "level",
    tag: "Insurance",
    title: ["Protect", "a level"],
    n: "01",
    color: "#ff3fa4",
    href: "/#trade",
    body: "Open your own round at a price you pick, ending at an hour you pick.",
  },
  {
    img: "move",
    tag: "Volatility",
    title: ["Bet on", "a big move"],
    n: "02",
    color: "#ff9500",
    href: "/#trade",
    body: "Pays if the price ends the hour more than 0.4% from where it started, either way.",
  },
  {
    img: "parlay",
    tag: "Parlays",
    title: ["Let it", "ride"],
    n: "03",
    color: "#0ea2ff",
    href: "/#trade",
    body: "Chain the next hours together; each win rolls into the next round.",
  },
  {
    img: "house",
    tag: "Liquidity",
    title: ["Be the", "house"],
    n: "04",
    color: "#2fc27a",
    href: "/vault",
    body: "Deposit into the treasury that seeds every pool and earns 1% of every trade.",
  },
];

/** Four ways to play, as postage stamps. */
export function Stamps() {
  return (
    <section className="mt-28">
      <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
        <Reveal>
          <h2 className="wide text-[clamp(2.6rem,6.4vw,5rem)] leading-none font-medium">
            More than up or down
          </h2>
        </Reveal>
        <Reveal delay={0.1} className="max-w-sm">
          <p className="text-[16px] leading-relaxed text-muted">
            Every market on Strike is a bet on a line and a time. These four
            move the line, the time or who takes the other side.
          </p>
        </Reveal>
      </div>
      <div className="mt-12 grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">
        {STAMPS.map((s, i) => (
          <m.div
            key={s.img}
            initial={{ opacity: 0, y: 40, rotate: 0 }}
            whileInView={{ opacity: 1, y: 0, rotate: i % 2 ? 1.5 : -1.5 }}
            whileHover={{ rotate: 0, y: -6, scale: 1.02 }}
            viewport={{ once: true, margin: "0px 0px -10% 0px" }}
            transition={{
              delay: i * 0.08,
              type: "spring",
              stiffness: 160,
              damping: 18,
            }}
          >
            <Link href={s.href} className="block">
              <div className="stamp p-[9px]">
                <div className="bg-[#ececf0] p-3 pb-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/art/stamp-${s.img}.png`}
                    alt=""
                    className="pixel aspect-square w-full"
                  />
                  <div
                    className="mt-4 flex items-end justify-between gap-2"
                    style={{ color: s.color }}
                  >
                    <div>
                      <span className="block text-[11px] font-semibold tracking-wide uppercase">
                        {s.tag}
                      </span>
                      <span className="serif block text-[clamp(1.3rem,2.2vw,1.7rem)] leading-[0.95]">
                        {s.title[0]}
                        <br />
                        {s.title[1]}
                      </span>
                    </div>
                    <span className="text-[clamp(1.6rem,3vw,2.3rem)] leading-none font-medium">
                      {s.n}
                    </span>
                  </div>
                  <p className="mt-3 text-[13px] leading-snug text-muted">
                    {s.body}
                  </p>
                </div>
              </div>
            </Link>
          </m.div>
        ))}
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: "What am I betting on?",
    a: "Whether SOL, BTC or ETH closes the hour above the price it opened at. The opening price, the strike, is the first Pyth price published at or after the hour.",
  },
  {
    q: "Who decides the result?",
    a: "Nobody. The Solana program reads the closing Pyth price on-chain when anyone settles the round, and the winning side is paid from the pool.",
  },
  {
    q: "Why does Up cost 62 cents?",
    a: "Each round is a pm-AMM pool. The price of a side is the market's chance that it wins; buy the side you think is cheap and it pays 1 USDC per share if it wins.",
  },
  {
    q: "Do I need SOL or USDC?",
    a: "No. On devnet the faucet sends test USDC and a little SOL for fees to any new wallet.",
  },
  {
    q: "Can I get out before the hour ends?",
    a: "Yes. Sell Up or Down back to the pool until five seconds before the hour ends, at the pool's price less the 2% fee.",
  },
];

/** Short answers, as an accordion. */
export function Faq() {
  return (
    <section className="mt-28 grid gap-10 md:grid-cols-2">
      <Reveal>
        <h2 className="wide text-[clamp(2.6rem,6.4vw,5rem)] leading-none font-medium">
          Small print
        </h2>
        <p className="mt-5 max-w-sm text-[16px] leading-relaxed text-muted">
          The short answers. The program, the keeper and the API are all open to
          read.
        </p>
      </Reveal>
      <div className="grid gap-2">
        {FAQ.map((f, i) => (
          <Reveal key={f.q} delay={i * 0.05} y={14}>
            <details className="group rounded-xl bg-card px-5 py-4 open:pb-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                {f.q}
                <span
                  aria-hidden
                  className="text-2xl leading-none font-light text-muted transition-transform duration-300 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">
                {f.a}
              </p>
            </details>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
