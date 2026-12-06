use anchor_lang::prelude::*;

#[error_code]
pub enum StrikeError {
    #[msg("Only the admin can do this")]
    Unauthorized,
    #[msg("round_secs must be at least 600")]
    InvalidRoundSecs,
    #[msg("seed_usdc must be greater than zero")]
    InvalidSeed,
}
