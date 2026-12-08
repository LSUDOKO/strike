"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-10 w-36 rounded-full bg-ink/10" /> },
);

const NAV = [
  { href: "/", label: "Trade" },
  { href: "/portfolio", label: "Your positions" },
  { href: "/rounds", label: "Settled rounds" },
  { href: "/stats", label: "Leaderboard" },
  { href: "/vault", label: "Be the house" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-5 py-5 sm:px-8">
      <Link href="/" className="wide text-2xl font-black tracking-tight">
        Strike
      </Link>
      <nav className="order-3 flex w-full gap-6 text-sm sm:order-none sm:w-auto">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={path === n.href ? "page" : undefined}
            className="py-1 text-muted hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-4">
        <span className="hidden text-sm text-muted sm:inline">Devnet</span>
        <WalletMultiButton />
      </div>
    </header>
  );
}
