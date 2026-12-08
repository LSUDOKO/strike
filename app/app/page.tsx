import { TradeBoard } from "@/components/trade-board";
import { Hero } from "@/components/hero";
import { ClockBand, Faq, Stamps } from "@/components/home-sections";

export default function Home() {
  return (
    <>
      <Hero />
      <section id="trade" className="relative left-1/2 w-screen -translate-x-1/2 scroll-mt-20 overflow-hidden py-10 sm:py-14">
        {/* The sky continues from the hero: flipped, so its lilac edge meets the hero's. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/art/hero-sky.png" alt="" aria-hidden className="pixel absolute inset-0 h-full w-full -scale-y-100 object-cover" />
        <div className="relative mx-auto max-w-[1320px] px-3 sm:px-6">
          <TradeBoard />
        </div>
      </section>
      <ClockBand />
      <Stamps />
      <Faq />
    </>
  );
}
