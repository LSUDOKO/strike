use anchor_lang::prelude::*;

/// Global settings. One per deployment, at `["config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// USDC on mainnet, mUSDC on devnet.
    pub collateral_mint: Pubkey,
    /// Liquidity Strike's treasury puts into every new round, in raw 6-dp units.
    pub seed_usdc: u64,
    pub round_secs: i64,
    pub bump: u8,
    pub treasury_bump: u8,
}

/// A tradable asset, at `["asset", feed_id]`.
#[account]
#[derive(InitSpace)]
pub struct Asset {
    /// Pyth price feed id.
    pub feed_id: [u8; 32],
    /// Ticker, zero-padded ASCII (e.g. "SOL").
    pub symbol: [u8; 8],
    pub active: bool,
    pub bump: u8,
}

/// Marks an asset as open for 15-minute rounds, at `["short", feed_id]`. Exists or not; the admin
/// creates and closes it, so strangers cannot make the treasury pay for four rounds an hour.
#[account]
#[derive(InitSpace)]
pub struct ShortSeries {
    pub feed_id: [u8; 32],
    pub bump: u8,
}

/// Marks an asset as open for hourly volatility rounds, at `["vol", feed_id]`. Admin-created, like
/// ShortSeries, because each round costs the treasury rent and seed.
#[account]
#[derive(InitSpace)]
pub struct VolSeries {
    pub feed_id: [u8; 32],
    pub bump: u8,
}

pub const OUTCOME_OPEN: u8 = 0;
pub const OUTCOME_UP: u8 = 1;
pub const OUTCOME_DOWN: u8 = 2;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_SETTLED: u8 = 1;
pub const STATUS_RECYCLED: u8 = 2;

/// One hourly round, at `["round", feed_id, t0_le]`.
#[account]
#[derive(InitSpace)]
pub struct Round {
    pub feed_id: [u8; 32],
    pub t0: i64,
    pub end_ts: i64,
    /// The pm-AMM market this round trades on. Its authority is the treasury PDA.
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub strike_publish_time: i64,
    pub settle_price: i64,
    pub settle_expo: i32,
    pub settle_publish_time: i64,
    /// 0 open, 1 up, 2 down.
    pub outcome: u8,
    /// 0 open, 1 settled, 2 recycled.
    pub status: u8,
    pub bump: u8,
}

/// A round at a price level someone picked, at `["level", feed_id, end_ts_le, offset_bps_le]`.
/// YES (Up) pays if the close is above `strike_price`; NO (Down) pays at or below it. Anyone can open
/// one for an hour boundary up to a day ahead; the level is the spot at opening times `1 + offset`.
#[account]
#[derive(InitSpace)]
pub struct LevelRound {
    pub feed_id: [u8; 32],
    pub opened_at: i64,
    pub end_ts: i64,
    /// Level relative to the spot at opening, in basis points (a multiple of `LEVEL_STEP_BPS`).
    pub offset_bps: i16,
    /// The pm-AMM market this round trades on. Its authority is the treasury PDA.
    pub pm_market: Pubkey,
    pub market_id: u64,
    /// The level: spot at opening times `1 + offset`.
    pub strike_price: i64,
    pub strike_expo: i32,
    /// Publish time of the spot price the level was taken from.
    pub strike_publish_time: i64,
    pub settle_price: i64,
    pub settle_expo: i32,
    pub settle_publish_time: i64,
    pub outcome: u8,
    pub status: u8,
    /// Who opened it (and repaid the treasury's rent).
    pub opener: Pubkey,
    pub bump: u8,
}

/// The house vault, at `["vault"]`. Anyone can deposit USDC into the treasury for shares and become
/// part of the house that seeds every round and earns its 1% of every trade.
///
/// Net asset value is the treasury's USDC plus the seed it has deployed into rounds still running,
/// counted at cost. A round's profit or loss reaches the value when the round is recycled.
#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub share_mint: Pubkey,
    /// Seed USDC in rounds opened since `start_ts` and not yet recycled, raw 6-dp units.
    pub deployed: u64,
    /// When the vault opened. Rounds opened before it were never counted in `deployed`.
    pub start_ts: i64,
    pub bump: u8,
    pub mint_bump: u8,
}
