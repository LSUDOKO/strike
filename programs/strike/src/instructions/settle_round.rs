use core::cmp::Ordering;

use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::constants::*;
use crate::error::StrikeError;
use crate::oracle::{compare_prices, first_price_at_or_after, moved_beyond};
use crate::pm_amm::{self, program::PmAmm, types::Side};
use crate::state::*;

/// Permissionless: anyone may settle a finished round. The outcome follows from the price rule alone.
/// `kind` must be the round's kind: it is part of the round's address, so a round cannot be settled
/// under the other kind's rule.
#[derive(Accounts)]
#[instruction(kind: u8)]
pub struct SettleRound<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [ROUND_SEED, round.feed_id.as_ref(), &round.t0.to_le_bytes(), round_len_seed(round.end_ts - round.t0), round_kind_seed(kind)],
        bump = round.bump,
        has_one = pm_market @ StrikeError::WrongMarket,
    )]
    pub round: Box<Account<'info, Round>>,

    pub price_update: Box<Account<'info, PriceUpdateV2>>,

    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    /// CHECK: bound to the round by has_one; pm-AMM checks the treasury is its authority.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
}

#[event]
pub struct RoundSettled {
    pub feed_id: [u8; 32],
    pub t0: i64,
    pub outcome: u8,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub strike_publish_time: i64,
    pub settle_price: i64,
    pub settle_expo: i32,
    pub settle_publish_time: i64,
}

pub fn handle_settle_round(ctx: Context<SettleRound>, kind: u8) -> Result<()> {
    let round = &ctx.accounts.round;
    require!(round.status == STATUS_OPEN, StrikeError::AlreadySettled);
    require!(
        Clock::get()?.unix_timestamp >= round.end_ts,
        StrikeError::RoundNotEnded
    );

    let settle = first_price_at_or_after(&ctx.accounts.price_update, &round.feed_id, round.end_ts)?;
    // Directional: a tie resolves DOWN. Volatility: YES only strictly beyond the band.
    let up = if kind == KIND_VOLATILITY {
        moved_beyond(
            settle.price,
            settle.expo,
            round.strike_price,
            round.strike_expo,
            VOL_BAND_BPS,
        )?
    } else {
        compare_prices(
            settle.price,
            settle.expo,
            round.strike_price,
            round.strike_expo,
        )? == Ordering::Greater
    };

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

    let round = &mut ctx.accounts.round;
    round.settle_price = settle.price;
    round.settle_expo = settle.expo;
    round.settle_publish_time = settle.publish_time;
    round.outcome = if up { OUTCOME_UP } else { OUTCOME_DOWN };
    round.status = STATUS_SETTLED;

    emit!(RoundSettled {
        feed_id: round.feed_id,
        t0: round.t0,
        outcome: round.outcome,
        strike_price: round.strike_price,
        strike_expo: round.strike_expo,
        strike_publish_time: round.strike_publish_time,
        settle_price: settle.price,
        settle_expo: settle.expo,
        settle_publish_time: settle.publish_time,
    });
    Ok(())
}
