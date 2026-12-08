import { TradeBoard } from "@/components/trade-board";
import { Hero } from "@/components/hero";
import { ClockBand, Faq, Stamps } from "@/components/home-sections";

export default function Home() {
  return (
    <>
      <Hero />
      <section id="trade" className="scroll-mt-24 pt-6">
        <TradeBoard />
      </section>
      <ClockBand />
      <Stamps />
      <Faq />
    </>
  );
}
