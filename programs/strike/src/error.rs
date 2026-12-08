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
    #[msg("A parlay has 2 or 3 legs, each Up or Down")]
    ParlayLegs,
    #[msg("Parlay stake must be between 0 and 10 USDC")]
    ParlayStake,
    #[msg("Parlay has ended")]
    ParlayNotLive,
    #[msg("Parlay is still live")]
    ParlayNotFinished,
    #[msg("Level must be a non-zero multiple of 0.25% within 20% of the spot")]
    InvalidLevel,
    #[msg("Level rounds end on an hour boundary, more than 5 minutes and at most a day ahead")]
    InvalidLevelEnd,
    #[msg("At this level and horizon the fair price is outside the band the pool can open at")]
    LevelOutOfBand,
    #[msg("The treasury must keep a reserve for the regular rounds")]
    TreasuryReserve,
    #[msg("Amount must be greater than zero and buy at least one share or one raw USDC unit")]
    VaultAmount,
    #[msg("The treasury does not hold enough idle USDC for this withdrawal right now")]
    VaultIlliquid,
    #[msg("The vault is open: the treasury's USDC belongs to its shareholders")]
    VaultOpen,
}
