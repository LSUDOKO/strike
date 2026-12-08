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

#[constant]
pub const VOL_SEED: &[u8] = b"vol";

/// Round kinds. A directional round pays Up if the close is above the strike; a volatility round pays
/// Up (YES) if the close is more than `VOL_BAND_BPS` away from the strike, either way.
#[constant]
pub const KIND_DIRECTION: u8 = 0;
#[constant]
pub const KIND_VOLATILITY: u8 = 1;

/// Band of a volatility round: 0.40%. At 0.6% hourly volatility a move past it is close to a coin
/// flip (2 * (1 - Phi(0.67)) = 0.50), so the pool opens at 50%.
#[constant]
pub const VOL_BAND_BPS: i128 = 40;

const KIND_VOL_SEED: [u8; 1] = [KIND_VOLATILITY];

/// Seed after the length seed: empty for directional rounds, so their addresses never change.
pub fn round_kind_seed(kind: u8) -> &'static [u8] {
    if kind == KIND_VOLATILITY {
        &KIND_VOL_SEED
    } else {
        &[]
    }
}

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

#[constant]
pub const LEVEL_SEED: &[u8] = b"level";

/// Level rounds sit on a 0.25% grid around the spot at opening.
#[constant]
pub const LEVEL_STEP_BPS: i16 = 25;
#[constant]
pub const LEVEL_MAX_OFFSET_BPS: i16 = 2_000;

/// Furthest end a level round may have: one day ahead.
#[constant]
pub const LEVEL_MAX_SECS: i64 = 86_400;

/// A level round must open at its fair price, never a clamped one (that would hand the seed to the
/// first trader), so the fair price must sit inside this band. Opens near its edges measured about
/// 930K compute units in tests, under the 1.4M limit.
#[constant]
pub const LEVEL_BPS_MIN: u16 = 500;
#[constant]
pub const LEVEL_BPS_MAX: u16 = 9_500;

/// Level opens leave the treasury this many seeds, so user-opened rounds never starve the keeper's.
#[constant]
pub const LEVEL_RESERVE_SEEDS: u64 = 12;

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const VAULT_SHARES_SEED: &[u8] = b"vault_shares";
