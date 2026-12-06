use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::{Asset, Config};

#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct AddAsset<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(init, payer = admin, space = 8 + Asset::INIT_SPACE, seeds = [ASSET_SEED, feed_id.as_ref()], bump)]
    pub asset: Account<'info, Asset>,

    pub system_program: Program<'info, System>,
}

pub fn handle_add_asset(ctx: Context<AddAsset>, feed_id: [u8; 32], symbol: [u8; 8]) -> Result<()> {
    ctx.accounts.asset.set_inner(Asset {
        feed_id,
        symbol,
        active: true,
        bump: ctx.bumps.asset,
    });
    Ok(())
}
