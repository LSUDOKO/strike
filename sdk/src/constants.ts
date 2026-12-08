import { PublicKey } from "@solana/web3.js";

export type Cluster = "devnet" | "mainnet";

export const STRIKE_PROGRAM_ID = new PublicKey("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d");
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const METAPLEX_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
export const PYTH_RECEIVER_PROGRAM_ID = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
/** pm-AMM protocol DAO: receives half of every swap fee. */
export const PM_AMM_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");

export const USDC_MINT: Record<Cluster, PublicKey> = {
  devnet: new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
  mainnet: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
};
export const USDC_DECIMALS = 6;

export const HERMES_URL = "https://hermes.pyth.network";

/** Pyth price feed ids (https://docs.pyth.network/price-feeds/price-feed-ids). */
export const FEEDS = {
  SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
} as const;
export type Symbol = keyof typeof FEEDS;

export const DEFAULT_ROUND_SECS = 3600;
/** Optional shorter rounds, opened for assets the admin marked with a ShortSeries. */
export const SHORT_ROUND_SECS = 900;
/** Round kinds: Up/Down on the strike, or a move of more than VOL_BAND_BPS either way. */
export const KIND = { direction: 0, volatility: 1 } as const;
export type RoundKind = (typeof KIND)[keyof typeof KIND];
export const VOL_BAND_BPS = 40;
/** Level rounds: a 0.25% grid, within 20% of spot, ending on an hour up to a day ahead, opening at a fair price in 5%-95%. */
export const LEVEL_STEP_BPS = 25;
export const LEVEL_MAX_OFFSET_BPS = 2000;
export const LEVEL_MAX_SECS = 86_400;
export const LEVEL_BPS_MIN = 500;
export const LEVEL_BPS_MAX = 9500;
/** Hourly volatility the program prices fresh pools with (0.6%), as in `OPEN_VOL_PPM`. */
export const OPEN_VOL = 0.006;
/** Parlay limits and states (programs/strike/src/instructions/parlay.rs). */
export const MAX_PARLAY_STAKE = 10_000_000n;
export const PARLAY_STATUS = ["live", "won", "lost", "cashed out"] as const;
/** pm-AMM rejects markets with 300 s or less left. */
export const MIN_TRADING_SECS = 300;

export const OUTCOME = { open: 0, up: 1, down: 2 } as const;
export const STATUS = { open: 0, settled: 1, recycled: 2 } as const;
