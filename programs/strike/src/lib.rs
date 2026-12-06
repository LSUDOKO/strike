//! Strike: hourly Up/Down markets on the pm-AMM, opened and settled from Pyth.

use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d");

// CPI bindings generated from the vendored pm-AMM IDL (idls/pm_amm.json).
declare_program!(pm_amm);

#[program]
pub mod strike {
    use super::*;

    pub fn initialize_config(ctx: Context<InitializeConfig>, seed_usdc: u64, round_secs: i64) -> Result<()> {
        instructions::initialize_config::handle_initialize_config(ctx, seed_usdc, round_secs)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, seed_usdc: u64) -> Result<()> {
        instructions::update_config::handle_update_config(ctx, seed_usdc)
    }
}
