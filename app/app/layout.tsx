import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Archivo, Instrument_Serif } from "next/font/google";
import { Header } from "@/components/header";
import { Providers } from "@/components/providers";
import { Footer } from "@/components/footer";
import { Frame } from "@/components/frame";
import { MotionProvider } from "@/components/motion";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif-display" });

export const metadata: Metadata = {
  // Absolute URLs for link previews; Vercel sets the production host.
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: "Strike: hourly crypto up/down markets on Solana",
  description:
    "Bet whether SOL, BTC or ETH ends the hour above where it started. Markets run on the pm-AMM and settle on-chain from Pyth.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${serif.variable}`}>
      <body className="min-h-dvh">
        <Providers>
          <MotionProvider>
            <Frame>
              <Header />
              <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">{children}</main>
              <Footer />
            </Frame>
          </MotionProvider>
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
