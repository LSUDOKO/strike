import { Reveal } from "./motion";

/** A page's big title with its one-paragraph introduction beside it. */
export function PageHead({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-12 mb-4 grid gap-6 md:grid-cols-[1fr_minmax(0,24rem)] md:items-end">
      <Reveal>
        <h1 className="wide text-[clamp(2.8rem,7.5vw,5.6rem)] leading-[0.95] font-medium">{title}</h1>
      </Reveal>
      <Reveal delay={0.1}>
        <div className="text-[16px] leading-relaxed text-muted">{children}</div>
      </Reveal>
    </div>
  );
}
