use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::error::StrikeError;
use crate::pm_amm::{self, program::PmAmm};
use crate::state::*;

/// Permissionless: after settlement, returns the treasury's LP value to its USDC account.
///
/// pm-AMM releases all remaining reserves to LPs when a market resolves, so the treasury
/// claims its residual YES+NO tokens and redeems them; the winning side pays 1 USDC each.
/// `treasury_yes` and `treasury_no` are the treasury's ATAs for the round's mints: the caller
/// creates them (idempotently) earlier in the same transaction, and pm-AMM closes them back to
/// the treasury once they are empty.
#[derive(Accounts)]
#[instruction(kind: u8)]
pub struct RecycleRound<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [ROUND_SEED, round.feed_id.as_ref(), &round.t0.to_le_bytes(), round_len_seed(round.end_ts - round.t0), round_kind_seed(kind)],
        bump = round.bump,
        has_one = pm_market @ StrikeError::WrongMarket,
    )]
    pub round: Box<Account<'info, Round>>,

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
pub struct RoundRecycled {
    pub feed_id: [u8; 32],
    pub t0: i64,
    /// USDC the treasury got back from this round, raw 6-dp units.
    pub returned_usdc: u64,
}

/// `kind` only locates the round; recycling is the same for both kinds.
pub fn handle_recycle_round(ctx: Context<RecycleRound>, _kind: u8) -> Result<()> {
    match ctx.accounts.round.status {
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
    if ctx.accounts.round.t0 >= vault.start_ts {
        // ponytail: assumes the seed has not changed since the round opened; update_config mid-round
        // leaves `deployed` off by the difference until it drains. Store the seed per round to fix.
        vault.deployed = vault.deployed.saturating_sub(seed);
    }
    let round = &mut ctx.accounts.round;
    round.status = STATUS_RECYCLED;
    emit!(RoundRecycled {
        feed_id: round.feed_id,
        t0: round.t0,
        returned_usdc
    });
    Ok(())
}

/// Claims the treasury's LP residuals of a resolved market and redeems the winning side into
/// `treasury_usdc`. Shared by hourly and level rounds.
#[allow(clippy::too_many_arguments)]
pub(crate) fn release_treasury_lp<'info>(
    pm_amm_program: &Program<'info, PmAmm>,
    config: &Account<'info, Config>,
    treasury: &SystemAccount<'info>,
    pm_market: &UncheckedAccount<'info>,
    collateral_mint: &Account<'info, Mint>,
    yes_mint: &Account<'info, Mint>,
    no_mint: &Account<'info, Mint>,
    pm_vault: &UncheckedAccount<'info>,
    lp_position: &UncheckedAccount<'info>,
    treasury_yes: &Account<'info, TokenAccount>,
    treasury_no: &Account<'info, TokenAccount>,
    treasury_usdc: &Account<'info, TokenAccount>,
    token_program: &Program<'info, Token>,
) -> Result<()> {
    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, &[config.treasury_bump]];
    let signer = &[treasury_seeds];

    pm_amm::cpi::claim_lp_residuals(CpiContext::new_with_signer(
        pm_amm_program.key(),
        pm_amm::cpi::accounts::ClaimLpResiduals {
            signer: treasury.to_account_info(),
            market: pm_market.to_account_info(),
            yes_mint: yes_mint.to_account_info(),
            no_mint: no_mint.to_account_info(),
            lp_position: lp_position.to_account_info(),
            user_yes: treasury_yes.to_account_info(),
            user_no: treasury_no.to_account_info(),
            token_program: token_program.to_account_info(),
        },
        signer,
    ))?;

    pm_amm::cpi::claim_winnings(
        CpiContext::new_with_signer(
            pm_amm_program.key(),
            pm_amm::cpi::accounts::ClaimWinnings {
                signer: treasury.to_account_info(),
                market: pm_market.to_account_info(),
                collateral_mint: collateral_mint.to_account_info(),
                yes_mint: yes_mint.to_account_info(),
                no_mint: no_mint.to_account_info(),
                vault: pm_vault.to_account_info(),
                user_yes: treasury_yes.to_account_info(),
                user_no: treasury_no.to_account_info(),
                user_collateral: treasury_usdc.to_account_info(),
                token_program: token_program.to_account_info(),
            },
            signer,
        ),
        0,
    )
}
