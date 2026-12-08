import { Reveal } from "./motion";

/** A page's title and one-line summary, with its longer introduction in a box beside them. */
export function PageHead({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 mb-8 grid gap-6 md:grid-cols-[1fr_minmax(0,29rem)] md:items-center">
      <Reveal>
        <h1 className="text-[clamp(2.2rem,4.4vw,3rem)] leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-[16px] text-muted">{sub}</p>
      </Reveal>
      <Reveal delay={0.1}>
        <div className="rounded-xl border border-line/80 bg-card/60 px-4 py-3 text-[14px] leading-relaxed text-ink/80">{children}</div>
      </Reveal>
    </div>
  );
}
