use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::constants::*;
use crate::error::StrikeError;
use crate::oracle::{first_price_at_or_after, market_id_for, open_price_bps};
use crate::pm_amm::{self, program::PmAmm};
use crate::state::*;
use pyth_solana_receiver_sdk::price_update::VerificationLevel;

/// A spot price older than this cannot set the opening price.
pub(crate) const MAX_SPOT_AGE_SECS: i64 = 30;

#[derive(Accounts)]
#[instruction(t0: i64, salt: u64, round_secs: i64, kind: u8)]
pub struct OpenRound<'info> {
    /// Anyone can open a round; they pay only for the Round account.
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(seeds = [ASSET_SEED, asset.feed_id.as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,

    #[account(
        init,
        payer = payer,
        space = 8 + Round::INIT_SPACE,
        seeds = [ROUND_SEED, asset.feed_id.as_ref(), &t0.to_le_bytes(), round_len_seed(round_secs), round_kind_seed(kind)],
        bump,
    )]
    pub round: Box<Account<'info, Round>>,

    /// Owner is checked by Anchor: only the Pyth receiver can write these.
    pub price_update: Box<Account<'info, PriceUpdateV2>>,

    /// Present only when the admin has enabled 15-minute rounds for this asset.
    #[account(seeds = [SHORT_SEED, asset.feed_id.as_ref()], bump = short_series.bump)]
    pub short_series: Option<Account<'info, ShortSeries>>,

    /// Optional recent price of the same feed. With it the pool opens at the fair price instead of
    /// 50%, so the first trader cannot take the move since `t0` from the treasury.
    pub spot_update: Option<Box<Account<'info, PriceUpdateV2>>>,

    /// Present only for a volatility round, which the admin must have enabled for this asset.
    #[account(seeds = [VOL_SEED, asset.feed_id.as_ref()], bump = vol_series.bump)]
    pub vol_series: Option<Account<'info, VolSeries>>,

    #[account(mut, seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,

    pub collateral_mint: Box<Account<'info, Mint>>,

    /// CHECK: created by pm-AMM, which checks it against the market id Strike derives from the salt.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub yes_mint: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub no_mint: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,
    /// CHECK: created by Metaplex through pm-AMM.
    #[account(mut)]
    pub yes_metadata: UncheckedAccount<'info>,
    /// CHECK: created by Metaplex through pm-AMM.
    #[account(mut)]
    pub no_metadata: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM (seeds: "lp", market, treasury).
    #[account(mut)]
    pub lp_position: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    /// CHECK: pm-AMM checks this is the Metaplex Token Metadata program.
    pub token_metadata_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
    /// The house vault: this round's seed counts towards its value until the round is recycled.
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
}

#[event]
pub struct RoundOpened {
    pub feed_id: [u8; 32],
    pub t0: i64,
    pub end_ts: i64,
    pub pm_market: Pubkey,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub strike_publish_time: i64,
}

pub fn handle_open_round(
    ctx: Context<OpenRound>,
    t0: i64,
    salt: u64,
    round_secs: i64,
    kind: u8,
) -> Result<()> {
    let config = &ctx.accounts.config;
    let asset = &ctx.accounts.asset;
    let now = Clock::get()?.unix_timestamp;

    require!(asset.active, StrikeError::AssetPaused);
    let short = round_secs == SHORT_ROUND_SECS && ctx.accounts.short_series.is_some();
    require!(
        round_secs == config.round_secs || short,
        StrikeError::RoundLengthNotAllowed
    );
    require!(t0 % round_secs == 0, StrikeError::UnalignedT0);
    let vol = kind == KIND_VOLATILITY;
    require!(
        kind == KIND_DIRECTION
            || (vol && round_secs == config.round_secs && ctx.accounts.vol_series.is_some()),
        StrikeError::KindNotAllowed
    );
    require!(now >= t0, StrikeError::RoundNotStarted);
    require!(
        now - t0 <= MAX_OPEN_DELAY_SECS,
        StrikeError::OpenWindowClosed
    );
    let end_ts = t0 + round_secs;
    require!(end_ts - now > MIN_TRADING_SECS, StrikeError::RoundTooLate);

    let strike = first_price_at_or_after(&ctx.accounts.price_update, &asset.feed_id, t0)?;
    let market_id = market_id_for(&asset.feed_id, t0, salt);

    // A volatility round opens at 50% (see VOL_BAND_BPS); the spot price moves only directional pools.
    let initial_price_bps = match &ctx.accounts.spot_update {
        _ if vol => 5_000,
        None => 5_000,
        Some(spot) => {
            let msg = &spot.price_message;
            require!(
                spot.verification_level == VerificationLevel::Full,
                StrikeError::NotFullyVerified
            );
            require!(msg.feed_id == asset.feed_id, StrikeError::WrongFeed);
            require!(
                msg.publish_time >= strike.publish_time,
                StrikeError::PriceTooEarly
            );
            require!(
                now - msg.publish_time <= MAX_SPOT_AGE_SECS,
                StrikeError::SpotTooOld
            );
            open_price_bps(msg.price, msg.exponent, strike.price, strike.expo)
        }
    };

    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, &[config.treasury_bump]];
    let signer = &[treasury_seeds];
    let a = &ctx.accounts;

    pm_amm::cpi::initialize_market(
        CpiContext::new_with_signer(
            a.pm_amm_program.key(),
            pm_amm::cpi::accounts::InitializeMarket {
                authority: a.treasury.to_account_info(),
                market: a.pm_market.to_account_info(),
                collateral_mint: a.collateral_mint.to_account_info(),
                yes_mint: a.yes_mint.to_account_info(),
                no_mint: a.no_mint.to_account_info(),
                vault: a.pm_vault.to_account_info(),
                yes_metadata: a.yes_metadata.to_account_info(),
                no_metadata: a.no_metadata.to_account_info(),
                token_metadata_program: a.token_metadata_program.to_account_info(),
                system_program: a.system_program.to_account_info(),
                token_program: a.token_program.to_account_info(),
                rent: a.rent.to_account_info(),
            },
            signer,
        ),
        market_id,
        end_ts,
        market_name(&asset.symbol, t0, vol),
        initial_price_bps,
    )?;

    pm_amm::cpi::deposit_liquidity(
        CpiContext::new_with_signer(
            a.pm_amm_program.key(),
            pm_amm::cpi::accounts::DepositLiquidity {
                signer: a.treasury.to_account_info(),
                market: a.pm_market.to_account_info(),
                collateral_mint: a.collateral_mint.to_account_info(),
                vault: a.pm_vault.to_account_info(),
                user_collateral: a.treasury_usdc.to_account_info(),
                lp_position: a.lp_position.to_account_info(),
                system_program: a.system_program.to_account_info(),
                token_program: a.token_program.to_account_info(),
            },
            signer,
        ),
        config.seed_usdc,
    )?;

    // Rounds that started before the vault opened are left out of its value on both ends.
    let vault = &mut ctx.accounts.vault;
    if t0 >= vault.start_ts {
        vault.deployed = vault
            .deployed
            .checked_add(config.seed_usdc)
            .ok_or(StrikeError::PriceOverflow)?;
    }

    let feed_id = asset.feed_id;
    ctx.accounts.round.set_inner(Round {
        feed_id,
        t0,
        end_ts,
        pm_market: ctx.accounts.pm_market.key(),
        market_id,
        strike_price: strike.price,
        strike_expo: strike.expo,
        strike_publish_time: strike.publish_time,
        settle_price: 0,
        settle_expo: 0,
        settle_publish_time: 0,
        outcome: OUTCOME_OPEN,
        status: STATUS_OPEN,
        bump: ctx.bumps.round,
    });

    emit!(RoundOpened {
        feed_id,
        t0,
        end_ts,
        pm_market: ctx.accounts.pm_market.key(),
        strike_price: strike.price,
        strike_expo: strike.expo,
        strike_publish_time: strike.publish_time,
    });
    Ok(())
}

/// "SOL Up/Down 2026-12-06 14:00 UTC".
pub fn market_name(symbol: &[u8; 8], t0: i64, vol: bool) -> String {
    let sym_len = symbol.iter().position(|&b| b == 0).unwrap_or(8);
    let sym = core::str::from_utf8(&symbol[..sym_len]).unwrap_or("?");
    let (y, m, d) = civil_from_days(t0.div_euclid(86_400));
    let secs = t0.rem_euclid(86_400);
    let what = if vol { "Move" } else { "Up/Down" };
    format!(
        "{sym} {what} {y:04}-{m:02}-{d:02} {:02}:{:02} UTC",
        secs / 3600,
        secs % 3600 / 60
    )
}

/// Days since 1970-01-01 to (year, month, day). Howard Hinnant's algorithm.
pub(crate) fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
mod tests {
    use super::market_name;

    #[test]
    fn names_round_in_utc() {
        let mut sym = [0u8; 8];
        sym[..3].copy_from_slice(b"SOL");
        assert_eq!(
            market_name(&sym, 1_796_576_400, false),
            "SOL Up/Down 2026-12-06 17:00 UTC"
        );
        assert_eq!(
            market_name(&sym, 0, false),
            "SOL Up/Down 1970-01-01 00:00 UTC"
        );
        assert_eq!(
            market_name(&sym, 951_782_400, false),
            "SOL Up/Down 2000-02-29 00:00 UTC"
        );
        assert_eq!(
            market_name(&sym, 1_796_576_400, true),
            "SOL Move 2026-12-06 17:00 UTC"
        );
    }
}
