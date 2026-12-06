import { ImageResponse } from "next/og";

export const alt = "Strike: hourly crypto Up/Down markets on Solana, settled on-chain from Pyth";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#1b2333", color: "#f2f4f7", padding: 72 }}>
        <div style={{ display: "flex", fontSize: 44, fontWeight: 800 }}>Strike</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 800, lineHeight: 1.05 }}>Up or Down by the end of the hour?</div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 34, color: "#b8c0cf" }}>Hourly SOL, BTC and ETH markets on the pm-AMM, settled on-chain from Pyth.</div>
        </div>
        <div style={{ display: "flex", fontSize: 30 }}>
          <div style={{ display: "flex", color: "#2fb891", marginRight: 40 }}>Up</div>
          <div style={{ display: "flex", color: "#ff7a66", marginRight: 40 }}>Down</div>
          <div style={{ display: "flex", color: "#7d91ff" }}>No human resolver</div>
        </div>
      </div>
    ),
    size,
  );
}
