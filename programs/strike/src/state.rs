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
