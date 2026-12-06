import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-20">
      <h1 className="semiwide text-[clamp(1.6rem,3.4vw,2.4rem)] font-extrabold">This page does not exist</h1>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
        Rounds live on the trade page, and finished ones on the settled rounds page.
      </p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">
        Go to this hour&rsquo;s rounds
      </Link>
    </div>
  );
}
