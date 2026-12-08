//! Level rounds: will the price close above a level someone picked, at an hour boundary up to a day
//! ahead? They let a trader protect a price near their position, and they make Strike an open Pyth
//! resolver: anyone can open one, the program alone settles it.
use core::cmp::Ordering;

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_spl::token::{Mint, Token, TokenAccount};
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};

use crate::constants::*;
use crate::error::StrikeError;
use crate::instructions::open_round::{civil_from_days, MAX_SPOT_AGE_SECS};
use crate::instructions::recycle_round::release_treasury_lp;
use crate::oracle::{
    compare_prices, first_price_at_or_after, level_market_id_for, level_open_bps, level_price,
};
use crate::pm_amm::{self, program::PmAmm, types::Side};
use crate::state::*;

#[derive(Accounts)]
#[instruction(end_ts: i64, offset_bps: i16, salt: u64)]
pub struct OpenLevelRound<'info> {
    /// Anyone can open a level round. They pay for the LevelRound account and repay the treasury the
    /// rent the pm-AMM accounts cost it, so opening one costs the treasury no SOL.
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(seeds = [ASSET_SEED, asset.feed_id.as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,

    #[account(
        init,
        payer = payer,
        space = 8 + LevelRound::INIT_SPACE,
        seeds = [LEVEL_SEED, asset.feed_id.as_ref(), &end_ts.to_le_bytes(), &offset_bps.to_le_bytes()],
        bump,
    )]
    pub level_round: Box<Account<'info, LevelRound>>,

    /// A recent price of the asset: the level is this spot times `1 + offset`.
    pub spot_update: Box<Account<'info, PriceUpdateV2>>,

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
pub struct LevelRoundOpened {
    pub feed_id: [u8; 32],
    pub end_ts: i64,
    pub offset_bps: i16,
    pub pm_market: Pubkey,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub open_bps: u16,
    pub opener: Pubkey,
}

pub fn handle_open_level_round(
    ctx: Context<OpenLevelRound>,
    end_ts: i64,
    offset_bps: i16,
    salt: u64,
) -> Result<()> {
    let config = &ctx.accounts.config;
    let asset = &ctx.accounts.asset;
    let now = Clock::get()?.unix_timestamp;

    require!(asset.active, StrikeError::AssetPaused);
    require!(
        offset_bps != 0
            && offset_bps % LEVEL_STEP_BPS == 0
            && offset_bps.abs() <= LEVEL_MAX_OFFSET_BPS,
        StrikeError::InvalidLevel
    );
    let secs = end_ts - now;
    require!(
        end_ts % config.round_secs == 0 && secs > MIN_TRADING_SECS && secs <= LEVEL_MAX_SECS,
        StrikeError::InvalidLevelEnd
    );

    let spot = &ctx.accounts.spot_update;
    require!(
        spot.verification_level == VerificationLevel::Full,
        StrikeError::NotFullyVerified
    );
    let msg = &spot.price_message;
    require!(msg.feed_id == asset.feed_id, StrikeError::WrongFeed);
    require!(
        now - msg.publish_time <= MAX_SPOT_AGE_SECS,
        StrikeError::SpotTooOld
    );

    let open_bps = level_open_bps(offset_bps, secs);
    require!(
        (LEVEL_BPS_MIN..=LEVEL_BPS_MAX).contains(&open_bps),
        StrikeError::LevelOutOfBand
    );
    let reserve = config.seed_usdc.saturating_mul(LEVEL_RESERVE_SEEDS + 1);
    require!(
        ctx.accounts.treasury_usdc.amount >= reserve,
        StrikeError::TreasuryReserve
    );

    let strike_price = level_price(msg.price, offset_bps)?;
    let (strike_expo, strike_publish_time) = (msg.exponent, msg.publish_time);
    let market_id = level_market_id_for(&asset.feed_id, end_ts, offset_bps, salt);

    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, &[config.treasury_bump]];
    let signer = &[treasury_seeds];
    let a = &ctx.accounts;
    let lamports_before = a.treasury.lamports();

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
        level_market_name(&asset.symbol, offset_bps, end_ts),
        open_bps,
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

    // Repay the treasury exactly the rent pm-AMM took from it.
    let spent = lamports_before.saturating_sub(a.treasury.lamports());
    if spent > 0 {
        transfer(
            CpiContext::new(
                a.system_program.key(),
                Transfer {
                    from: a.payer.to_account_info(),
                    to: a.treasury.to_account_info(),
                },
            ),
            spent,
        )?;
    }

    let seed = config.seed_usdc;
    let vault = &mut ctx.accounts.vault;
    if now >= vault.start_ts {
        vault.deployed = vault
            .deployed
            .checked_add(seed)
            .ok_or(StrikeError::PriceOverflow)?;
    }

    let feed_id = asset.feed_id;
    let pm_market = ctx.accounts.pm_market.key();
    let opener = ctx.accounts.payer.key();
    ctx.accounts.level_round.set_inner(LevelRound {
        feed_id,
        opened_at: now,
        end_ts,
        offset_bps,
        pm_market,
        market_id,
        strike_price,
        strike_expo,
        strike_publish_time,
        settle_price: 0,
        settle_expo: 0,
        settle_publish_time: 0,
        outcome: OUTCOME_OPEN,
        status: STATUS_OPEN,
        opener,
        bump: ctx.bumps.level_round,
    });

    emit!(LevelRoundOpened {
        feed_id,
        end_ts,
        offset_bps,
        pm_market,
        strike_price,
        strike_expo,
        open_bps,
        opener
    });
    Ok(())
}

/// "SOL -0.50% 12-08 07:00 UTC" (at most 32 bytes, pm-AMM's limit).
pub fn level_market_name(symbol: &[u8; 8], offset_bps: i16, end_ts: i64) -> String {
    let sym_len = symbol.iter().position(|&b| b == 0).unwrap_or(8);
    let sym = core::str::from_utf8(&symbol[..sym_len]).unwrap_or("?");
    let (_, m, d) = civil_from_days(end_ts.div_euclid(86_400));
    let secs = end_ts.rem_euclid(86_400);
    let sign = if offset_bps < 0 { '-' } else { '+' };
    let abs = offset_bps.unsigned_abs();
    format!(
        "{sym} {sign}{}.{:02}% {m:02}-{d:02} {:02}:{:02} UTC",
        abs / 100,
        abs % 100,
        secs / 3600,
        secs % 3600 / 60
    )
}

/// Permissionless: settles a level round from the first Pyth price at or after its end.
#[derive(Accounts)]
pub struct SettleLevelRound<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [LEVEL_SEED, level_round.feed_id.as_ref(), &level_round.end_ts.to_le_bytes(), &level_round.offset_bps.to_le_bytes()],
        bump = level_round.bump,
        has_one = pm_market @ StrikeError::WrongMarket,
    )]
    pub level_round: Box<Account<'info, LevelRound>>,

    pub price_update: Box<Account<'info, PriceUpdateV2>>,

    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    /// CHECK: bound to the round by has_one; pm-AMM checks the treasury is its authority.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
}

#[event]
pub struct LevelRoundSettled {
    pub feed_id: [u8; 32],
    pub end_ts: i64,
    pub offset_bps: i16,
    pub outcome: u8,
    pub settle_price: i64,
    pub settle_expo: i32,
}

pub fn handle_settle_level_round(ctx: Context<SettleLevelRound>) -> Result<()> {
    let round = &ctx.accounts.level_round;
    require!(round.status == STATUS_OPEN, StrikeError::AlreadySettled);
    require!(
        Clock::get()?.unix_timestamp >= round.end_ts,
        StrikeError::RoundNotEnded
    );

    let settle = first_price_at_or_after(&ctx.accounts.price_update, &round.feed_id, round.end_ts)?;
    // YES only strictly above the level; a close exactly on it pays NO.
    let up = compare_prices(
        settle.price,
        settle.expo,
        round.strike_price,
        round.strike_expo,
    )? == Ordering::Greater;

    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, &[ctx.accounts.config.treasury_bump]];
    pm_amm::cpi::resolve_market(
        CpiContext::new_with_signer(
            ctx.accounts.pm_amm_program.key(),
            pm_amm::cpi::accounts::ResolveMarket {
                signer: ctx.accounts.treasury.to_account_info(),
                market: ctx.accounts.pm_market.to_account_info(),
            },
            &[treasury_seeds],
        ),
        if up { Side::Yes } else { Side::No },
    )?;

    let round = &mut ctx.accounts.level_round;
    round.settle_price = settle.price;
    round.settle_expo = settle.expo;
    round.settle_publish_time = settle.publish_time;
    round.outcome = if up { OUTCOME_UP } else { OUTCOME_DOWN };
    round.status = STATUS_SETTLED;
    emit!(LevelRoundSettled {
        feed_id: round.feed_id,
        end_ts: round.end_ts,
        offset_bps: round.offset_bps,
        outcome: round.outcome,
        settle_price: settle.price,
        settle_expo: settle.expo,
    });
    Ok(())
}

/// Permissionless: returns the treasury's LP value from a settled level round, as `recycle_round` does.
#[derive(Accounts)]
pub struct RecycleLevelRound<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [LEVEL_SEED, level_round.feed_id.as_ref(), &level_round.end_ts.to_le_bytes(), &level_round.offset_bps.to_le_bytes()],
        bump = level_round.bump,
        has_one = pm_market @ StrikeError::WrongMarket,
    )]
    pub level_round: Box<Account<'info, LevelRound>>,

    #[account(mut, seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,

    #[account(mut, associated_token::mint = yes_mint, associated_token::authority = treasury)]
    pub treasury_yes: Box<Account<'info, TokenAccount>>,

    #[account(mut, associated_token::mint = no_mint, associated_token::authority = treasury)]
    pub treasury_no: Box<Account<'info, TokenAccount>>,

    /// CHECK: bound to the round by has_one; pm-AMM checks the rest.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: checked by pm-AMM against the market.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,
    /// CHECK: checked by pm-AMM (seeds: "lp", market, treasury).
    #[account(mut)]
    pub lp_position: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
    /// The house vault: this round's seed counts towards its value until the round is recycled.
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
}

#[event]
pub struct LevelRoundRecycled {
    pub feed_id: [u8; 32],
    pub end_ts: i64,
    pub offset_bps: i16,
    pub returned_usdc: u64,
}

pub fn handle_recycle_level_round(ctx: Context<RecycleLevelRound>) -> Result<()> {
    match ctx.accounts.level_round.status {
        STATUS_SETTLED => {}
        STATUS_RECYCLED => return err!(StrikeError::AlreadyRecycled),
        _ => return err!(StrikeError::NotSettled),
    }
    let a = &ctx.accounts;
    let before = a.treasury_usdc.amount;
    release_treasury_lp(
        &a.pm_amm_program,
        &a.config,
        &a.treasury,
        &a.pm_market,
        &a.collateral_mint,
        &a.yes_mint,
        &a.no_mint,
        &a.pm_vault,
        &a.lp_position,
        &a.treasury_yes,
        &a.treasury_no,
        &a.treasury_usdc,
        &a.token_program,
    )?;
    ctx.accounts.treasury_usdc.reload()?;
    let returned_usdc = ctx.accounts.treasury_usdc.amount.saturating_sub(before);
    let seed = ctx.accounts.config.seed_usdc;
    let vault = &mut ctx.accounts.vault;
    if ctx.accounts.level_round.opened_at >= vault.start_ts {
        vault.deployed = vault.deployed.saturating_sub(seed);
    }
    let round = &mut ctx.accounts.level_round;
    round.status = STATUS_RECYCLED;
    emit!(LevelRoundRecycled {
        feed_id: round.feed_id,
        end_ts: round.end_ts,
        offset_bps: round.offset_bps,
        returned_usdc
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::level_market_name;

    #[test]
    fn names_fit_pm_amm() {
        let mut sym = [0u8; 8];
        sym[..3].copy_from_slice(b"SOL");
        assert_eq!(
            level_market_name(&sym, -50, 1_796_576_400),
            "SOL -0.50% 12-06 17:00 UTC"
        );
        assert_eq!(
            level_market_name(&sym, 125, 1_796_576_400),
            "SOL +1.25% 12-06 17:00 UTC"
        );
        let long = *b"ABCDEFGH";
        assert!(level_market_name(&long, -2_000, 1_796_576_400).len() <= 32);
    }
}
