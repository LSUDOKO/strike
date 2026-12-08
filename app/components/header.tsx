"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Mark } from "./logo";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-[46px] w-40 rounded-full bg-ink/10" /> },
);

const NAV = [
  { href: "/", label: "Trade" },
  { href: "/portfolio", label: "Positions" },
  { href: "/rounds", label: "Rounds" },
  { href: "/stats", label: "Leaderboard" },
  { href: "/vault", label: "Be the house" },
];

export function Header() {
  const path = usePathname();
  // Clear over the hero; a frosted bar once the page scrolls, so content never shows between the pills.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`sticky top-0 z-40 transition-colors duration-300 ${scrolled ? "bg-paper/85 shadow-[0_1px_0_var(--color-line)] backdrop-blur-md" : ""}`}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-5 py-4 sm:px-8">
      <nav
        aria-label="Main"
        className="order-2 flex w-full items-center gap-1 overflow-x-auto rounded-full bg-card/85 py-1.5 pr-2 pl-3 backdrop-blur-md [scrollbar-width:none] sm:order-none sm:w-auto"
      >
        <Link href="/" aria-label="Strike, home" className="mr-2 hidden shrink-0 items-center gap-1.5 py-1 sm:flex">
          <Mark className="h-7 w-7" />
          <span className="serif text-[22px] leading-none">Strike</span>
        </Link>
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={path === n.href ? "page" : undefined}
            className="shrink-0 rounded-full px-3 py-1.5 text-[15px] text-ink/80 transition-colors hover:bg-ink/5 hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:text-ink"
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <Link href="/" aria-label="Strike, home" className="flex items-center gap-1.5 rounded-full bg-card/85 py-2 pr-4 pl-3 backdrop-blur-md sm:hidden">
        <Mark className="h-7 w-7" />
        <span className="serif text-[22px] leading-none">Strike</span>
      </Link>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden rounded-full bg-card/85 px-3 py-1.5 text-xs font-semibold text-muted backdrop-blur-md sm:inline">Devnet</span>
        <WalletMultiButton />
      </div>
      </div>
    </header>
  );
}
