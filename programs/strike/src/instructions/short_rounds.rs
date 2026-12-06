use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::{Asset, Config, ShortSeries};

#[derive(Accounts)]
pub struct EnableShortRounds<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(seeds = [ASSET_SEED, asset.feed_id.as_ref()], bump = asset.bump)]
    pub asset: Account<'info, Asset>,

    #[account(init, payer = admin, space = 8 + ShortSeries::INIT_SPACE, seeds = [SHORT_SEED, asset.feed_id.as_ref()], bump)]
    pub short_series: Account<'info, ShortSeries>,

    pub system_program: Program<'info, System>,
}

/// Lets anyone open 15-minute rounds for the asset, beside its regular ones.
pub fn handle_enable_short_rounds(ctx: Context<EnableShortRounds>) -> Result<()> {
    ctx.accounts.short_series.set_inner(ShortSeries { feed_id: ctx.accounts.asset.feed_id, bump: ctx.bumps.short_series });
    Ok(())
}

#[derive(Accounts)]
pub struct DisableShortRounds<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(mut, close = admin, seeds = [SHORT_SEED, short_series.feed_id.as_ref()], bump = short_series.bump)]
    pub short_series: Account<'info, ShortSeries>,
}

/// Stops new 15-minute rounds for the asset. Rounds already open still settle and recycle.
pub fn handle_disable_short_rounds(_ctx: Context<DisableShortRounds>) -> Result<()> {
    Ok(())
}
