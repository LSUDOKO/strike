use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::{Asset, Config};

#[derive(Accounts)]
pub struct SetAssetActive<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [ASSET_SEED, asset.feed_id.as_ref()], bump = asset.bump)]
    pub asset: Account<'info, Asset>,
}

/// Pausing stops new rounds for the asset. Open rounds still trade and settle.
pub fn handle_set_asset_active(ctx: Context<SetAssetActive>, active: bool) -> Result<()> {
    ctx.accounts.asset.active = active;
    Ok(())
}
