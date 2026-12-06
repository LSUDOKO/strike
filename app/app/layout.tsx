import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Archivo } from "next/font/google";
import { Header } from "@/components/header";
import { Providers } from "@/components/providers";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });

export const metadata: Metadata = {
  // Absolute URLs for link previews; Vercel sets the production host.
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: "Strike: hourly crypto up/down markets on Solana",
  description:
    "Bet whether SOL, BTC or ETH ends the hour above where it started. Markets run on the pm-AMM and settle on-chain from Pyth.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="min-h-dvh">
        <Providers>
          <Header />
          <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">{children}</main>
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
