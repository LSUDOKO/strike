use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::Config;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized)]
    pub config: Account<'info, Config>,
}

/// Changes the liquidity seeded into future rounds. Rounds already open are unaffected.
pub fn handle_update_config(ctx: Context<UpdateConfig>, seed_usdc: u64) -> Result<()> {
    require!(seed_usdc > 0, StrikeError::InvalidSeed);
    ctx.accounts.config.seed_usdc = seed_usdc;
    Ok(())
}
