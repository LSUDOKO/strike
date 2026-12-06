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
