import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Strike: hourly crypto Up/Down markets on Solana, settled on-chain from Pyth";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const sky = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/art/og-sky.png"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", color: "#0e0f14" }}>
        <img src={sky} width={1200} height={630} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>Strike</div>
          <div style={{ display: "flex", marginTop: 18, fontSize: 80, fontWeight: 700, lineHeight: 1.02, letterSpacing: -2, maxWidth: 760 }}>
            Up or Down by the end of the hour?
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 28, color: "#3a3d47", maxWidth: 720 }}>
            Hourly SOL, BTC and ETH markets, settled on-chain from Pyth.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
