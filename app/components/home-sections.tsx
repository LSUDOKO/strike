"use client";
import Link from "next/link";
import { m } from "motion/react";
import { PillLink } from "./hero";
import { Reveal } from "./motion";

/** Full-bleed blue band: the globe turns while the round's three parts float around it. */
export function ClockBand() {
  const chips = [
    { label: "Pyth price at :00", pos: "left-[2%] top-[14%]", dot: "bg-pink" },
    { label: "Solana program", pos: "right-[0%] top-[30%]", dot: "bg-lilac" },
    { label: "pm-AMM pool", pos: "left-[8%] bottom-[16%]", dot: "bg-up" },
  ];
  return (
    <section id="how" className="relative left-1/2 mt-24 w-screen -translate-x-1/2 scroll-mt-20 bg-sky text-paper">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
        <div className="relative mx-auto aspect-square w-full max-w-[440px]">
          <m.div
            className="globe absolute inset-[8%] rounded-full"
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 1.1 }}
          />
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
            <m.circle
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke="white"
              strokeWidth="0.6"
              strokeDasharray="1.2 2.2"
              initial={{ pathLength: 0 }}
              whileInView={{ pathLength: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 2 }}
            />
          </svg>
          {chips.map((c, i) => (
            <m.span
              key={c.label}
              className={`absolute ${c.pos} flex items-center gap-2 rounded-lg bg-paper px-3 py-1.5 text-sm font-semibold text-ink shadow-[0_6px_24px_rgba(14,15,20,0.12)]`}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.5 + i * 0.18 }}
            >
              <span className={`h-2.5 w-2.5 rounded-sm ${c.dot}`} />
              {c.label}
            </m.span>
          ))}
        </div>
        <div className="mt-16 grid items-end gap-10 md:grid-cols-2">
          <Reveal>
            <h2 className="wide text-[clamp(2.6rem,6vw,4.6rem)] leading-[1] font-medium">Settled by the clock</h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="text-[17px] leading-relaxed text-paper/90">
              Each round opens on the hour with the first Pyth price as its strike and closes on the next. Anyone can settle it:
              the program reads the closing price on-chain and pays the winning side straight from the pool. Nobody votes, nobody
              can overrule the clock.
            </p>
            <div className="mt-7">
              <PillLink href="/rounds">See settled rounds</PillLink>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

const STAMPS = [
  { img: "level", tag: "Insurance", title: ["Protect", "a level"], n: "01", color: "#ff3fa4", href: "/#trade", body: "Open your own round at a price you pick, ending at an hour you pick." },
  { img: "move", tag: "Volatility", title: ["Bet on", "a big move"], n: "02", color: "#ff9500", href: "/#trade", body: "Pays if the price ends the hour more than 0.4% from where it started, either way." },
  { img: "parlay", tag: "Parlays", title: ["Let it", "ride"], n: "03", color: "#0ea2ff", href: "/#trade", body: "Chain the next hours together; each win rolls into the next round." },
  { img: "house", tag: "Liquidity", title: ["Be the", "house"], n: "04", color: "#2fc27a", href: "/vault", body: "Deposit into the treasury that seeds every pool and earns 1% of every trade." },
];

/** Four ways to play, as postage stamps. */
export function Stamps() {
  return (
    <section className="mt-28">
      <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
        <Reveal>
          <h2 className="wide text-[clamp(2.6rem,6.4vw,5rem)] leading-none font-medium">More than up or down</h2>
        </Reveal>
        <Reveal delay={0.1} className="max-w-sm">
          <p className="text-[16px] leading-relaxed text-muted">Every market on Strike is a bet on a line and a time. These four move the line, the time or who takes the other side.</p>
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
            transition={{ delay: i * 0.08, type: "spring", stiffness: 160, damping: 18 }}
          >
            <Link href={s.href} className="block">
              <div className="stamp p-[9px]">
                <div className="bg-[#ececf0] p-3 pb-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/art/stamp-${s.img}.png`} alt="" className="pixel aspect-square w-full" />
                  <div className="mt-4 flex items-end justify-between gap-2" style={{ color: s.color }}>
                    <div>
                      <span className="block text-[11px] font-semibold tracking-wide uppercase">{s.tag}</span>
                      <span className="serif block text-[clamp(1.3rem,2.2vw,1.7rem)] leading-[0.95]">
                        {s.title[0]}
                        <br />
                        {s.title[1]}
                      </span>
                    </div>
                    <span className="text-[clamp(1.6rem,3vw,2.3rem)] leading-none font-medium">{s.n}</span>
                  </div>
                  <p className="mt-3 text-[13px] leading-snug text-muted">{s.body}</p>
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
  { q: "What am I betting on?", a: "Whether SOL, BTC or ETH closes the hour above the price it opened at. The opening price, the strike, is the first Pyth price published at or after the hour." },
  { q: "Who decides the result?", a: "Nobody. The Solana program reads the closing Pyth price on-chain when anyone settles the round, and the winning side is paid from the pool." },
  { q: "Why does Up cost 62 cents?", a: "Each round is a pm-AMM pool. The price of a side is the market's chance that it wins; buy the side you think is cheap and it pays 1 USDC per share if it wins." },
  { q: "Do I need SOL or USDC?", a: "No. On devnet the faucet sends test USDC and a little SOL for fees to any new wallet." },
  { q: "Can I get out before the hour ends?", a: "Yes. Sell Up or Down back to the pool until five seconds before the hour ends, at the pool's price less the 2% fee." },
];

/** Short answers, as an accordion. */
export function Faq() {
  return (
    <section className="mt-28 grid gap-10 md:grid-cols-2">
      <Reveal>
        <h2 className="wide text-[clamp(2.6rem,6.4vw,5rem)] leading-none font-medium">Small print</h2>
        <p className="mt-5 max-w-sm text-[16px] leading-relaxed text-muted">The short answers. The program, the keeper and the API are all open to read.</p>
      </Reveal>
      <div className="grid gap-2">
        {FAQ.map((f, i) => (
          <Reveal key={f.q} delay={i * 0.05} y={14}>
            <details className="group rounded-xl bg-card px-5 py-4 open:pb-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden className="text-2xl leading-none font-light text-muted transition-transform duration-300 group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">{f.a}</p>
            </details>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
