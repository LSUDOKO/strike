"use client";
import { m, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

const LINES = [["Call", "the", "hour"], ["before", "it", "closes"]];

/** The home hero: a dithered sky around a clearing, drifting as the page scrolls. */
export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const skyY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const skyScale = useTransform(scrollYProgress, [0, 1], [1.04, 1.16]);
  const textY = useTransform(scrollYProgress, [0, 1], ["0%", "-30%"]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);

  let word = 0;
  return (
    <section
      ref={ref}
      className="relative left-1/2 -mt-[132px] sm:-mt-[78px] flex min-h-[min(88svh,860px)] w-screen -translate-x-1/2 items-center justify-center overflow-hidden"
    >
      <m.div aria-hidden className="absolute inset-0" style={{ y: skyY, scale: skyScale }}>
        <picture className="block h-full w-full">
          <source media="(max-width: 640px)" srcSet="/art/hero-sky-tall.png" />
          <img src="/art/hero-sky.png" alt="" className="pixel h-full w-full object-cover" />
        </picture>
      </m.div>
      <m.div style={{ y: textY, opacity: fade }} className="relative z-10 px-6 pt-24 pb-16 text-center">
        <h1 className="serif mx-auto max-w-5xl text-[clamp(3.4rem,10vw,8.5rem)] leading-[0.92]">
          {LINES.map((line, i) => (
            <span key={i} className="block">
              {line.map((w) => (
                <m.span
                  key={w}
                  className="inline-block pr-[0.22em] last:pr-0"
                  initial={{ opacity: 0, y: "0.4em", filter: "blur(8px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{ delay: 0.12 + word++ * 0.07, duration: 0.9 }}
                >
                  {w}
                </m.span>
              ))}
            </span>
          ))}
        </h1>
        <m.p
          className="mx-auto mt-7 max-w-xl text-[clamp(1rem,1.6vw,1.2rem)] leading-relaxed text-ink/85"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
        >
          Hourly Up or Down markets on SOL, BTC and ETH. Pick a side, watch the clock, and let Pyth settle it on-chain. No
          human resolver, no waiting for payouts.
        </m.p>
        <m.div
          className="mt-9 flex flex-wrap items-center justify-center gap-2"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.75 }}
        >
          <PillLink href="#trade">Trade this hour</PillLink>
          <a href="#how" className="rounded-full bg-paper/80 px-5 py-3 text-[15px] font-semibold backdrop-blur hover:bg-paper">
            How it settles
          </a>
        </m.div>
      </m.div>
    </section>
  );
}

/** The black pill with its round arrow button, the site's one call to action shape. */
export function PillLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  const ext = external ? { target: "_blank", rel: "noreferrer" } : {};
  return (
    <a href={href} {...ext} className="group inline-flex items-center gap-1.5">
      <span className="rounded-full bg-ink px-6 py-3 text-[15px] font-semibold text-paper">{children}</span>
      <span className="grid h-[46px] w-[46px] place-items-center rounded-full bg-ink text-paper transition-transform duration-300 group-hover:rotate-45">
        <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
          <path d="M4 12 12 4M5.5 4H12v6.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </a>
  );
}
