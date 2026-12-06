use anchor_lang::prelude::*;

#[error_code]
pub enum StrikeError {
    #[msg("Only the admin can do this")]
    Unauthorized,
    #[msg("round_secs must be at least 600 and not the short round length")]
    InvalidRoundSecs,
    #[msg("seed_usdc must be greater than zero")]
    InvalidSeed,
    #[msg("Price update was published before the requested time")]
    PriceTooEarly,
    #[msg("Price update is not the first one at or after the requested time")]
    PriceNotFirst,
    #[msg("Price update is for a different feed")]
    WrongFeed,
    #[msg("Price update is not fully verified")]
    NotFullyVerified,
    #[msg("Price comparison overflowed")]
    PriceOverflow,
    #[msg("Asset is paused")]
    AssetPaused,
    #[msg("t0 must be a multiple of round_secs")]
    UnalignedT0,
    #[msg("Round has not started yet")]
    RoundNotStarted,
    #[msg("Too little time left in the round to open it")]
    RoundTooLate,
    #[msg("Round has not ended yet")]
    RoundNotEnded,
    #[msg("Round is already settled")]
    AlreadySettled,
    #[msg("pm-AMM market does not belong to this round")]
    WrongMarket,
    #[msg("Round is not settled yet")]
    NotSettled,
    #[msg("Round is already recycled")]
    AlreadyRecycled,
    #[msg("Too late to open this round")]
    OpenWindowClosed,
    #[msg("Spot price is too old to set the opening price")]
    SpotTooOld,
    #[msg("This round length is not enabled for the asset")]
    RoundLengthNotAllowed,
    #[msg("Volatility rounds need the admin's marker and the regular length")]
    KindNotAllowed,
}
