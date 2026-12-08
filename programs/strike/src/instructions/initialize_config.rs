use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::Config;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,

    pub collateral_mint: Account<'info, Mint>,

    /// System-owned PDA with no data: pays pm-AMM rent and signs every pm-AMM CPI.
    #[account(seeds = [TREASURY_SEED], bump)]
    pub treasury: SystemAccount<'info>,

    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = collateral_mint,
        associated_token::authority = treasury,
    )]
    pub treasury_usdc: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_config(
    ctx: Context<InitializeConfig>,
    seed_usdc: u64,
    round_secs: i64,
) -> Result<()> {
    require!(
        round_secs >= MIN_ROUND_SECS && round_secs != SHORT_ROUND_SECS,
        StrikeError::InvalidRoundSecs
    );
    require!(seed_usdc > 0, StrikeError::InvalidSeed);

    ctx.accounts.config.set_inner(Config {
        admin: ctx.accounts.admin.key(),
        collateral_mint: ctx.accounts.collateral_mint.key(),
        seed_usdc,
        round_secs,
        bump: ctx.bumps.config,
        treasury_bump: ctx.bumps.treasury,
    });
    Ok(())
}
