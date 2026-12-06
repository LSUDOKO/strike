use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const TREASURY_SEED: &[u8] = b"treasury";

#[constant]
pub const ASSET_SEED: &[u8] = b"asset";

#[constant]
pub const ROUND_SEED: &[u8] = b"round";

/// Shortest round the admin may configure.
pub const MIN_ROUND_SECS: i64 = 600;

/// pm-AMM rejects markets shorter than 300 s, so a round cannot open later than this before its end.
pub const MIN_TRADING_SECS: i64 = 300;

/// Latest a round may open after `t0`. The strike is the `t0` price but the pm-AMM is seeded at 50%,
/// so a late open would hand the seed to whoever already knows which way the price moved.
#[constant]
pub const MAX_OPEN_DELAY_SECS: i64 = 120;
