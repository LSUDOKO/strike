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

#[constant]
pub const SHORT_SEED: &[u8] = b"short";

/// Length of the short rounds an admin can enable per asset.
#[constant]
pub const SHORT_ROUND_SECS: i64 = 900;

const SHORT_SECS_LE: [u8; 8] = SHORT_ROUND_SECS.to_le_bytes();

/// Last seed of a Round address. Regular rounds keep the address they always had (an empty seed adds
/// nothing); short rounds get their own, so both can run in the same hour. Keyed on the short length
/// itself, not on the config, so changing the config never moves an existing round's address.
pub fn round_len_seed(round_secs: i64) -> &'static [u8] {
    if round_secs == SHORT_ROUND_SECS {
        &SHORT_SECS_LE
    } else {
        &[]
    }
}
