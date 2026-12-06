"use client";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="py-20">
      <h1 className="semiwide text-[clamp(1.6rem,3.4vw,2.4rem)] font-extrabold">This page failed to load</h1>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
        {error instanceof Error && error.message ? error.message : "Something broke while rendering it."} Your funds and positions are
        on-chain and are not affected.
      </p>
      <button onClick={() => retry()} className="mt-6 rounded-full bg-ink px-6 py-3 font-semibold text-paper">
        Load it again
      </button>
    </div>
  );
}
