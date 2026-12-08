//! Strike: hourly Up/Down markets on the pm-AMM, opened and settled from Pyth.

use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod instructions;
pub mod oracle;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d");

// Read by Solana Explorer and security tooling from the deployed program.
#[cfg(not(feature = "no-entrypoint"))]
solana_security_txt::security_txt! {
    name: "Strike",
    project_url: "https://strike-phi-sooty.vercel.app",
    contacts: "link:https://github.com/LSUDOKO/strike/security/advisories/new",
    policy: "https://github.com/LSUDOKO/strike/blob/main/SECURITY.md",
    preferred_languages: "en",
    source_code: "https://github.com/LSUDOKO/strike",
    auditors: "None: internal review only, see SECURITY.md",
    acknowledgements: "Devnet test deployment with test USDC only"
}

// CPI bindings generated from the vendored pm-AMM IDL (idls/pm_amm.json).
declare_program!(pm_amm);

#[program]
pub mod strike {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        seed_usdc: u64,
        round_secs: i64,
    ) -> Result<()> {
        instructions::initialize_config::handle_initialize_config(ctx, seed_usdc, round_secs)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, seed_usdc: u64) -> Result<()> {
        instructions::update_config::handle_update_config(ctx, seed_usdc)
    }

    pub fn add_asset(ctx: Context<AddAsset>, feed_id: [u8; 32], symbol: [u8; 8]) -> Result<()> {
        instructions::add_asset::handle_add_asset(ctx, feed_id, symbol)
    }

    pub fn set_asset_active(ctx: Context<SetAssetActive>, active: bool) -> Result<()> {
        instructions::set_asset_active::handle_set_asset_active(ctx, active)
    }

    pub fn open_round(
        ctx: Context<OpenRound>,
        t0: i64,
        salt: u64,
        round_secs: i64,
        kind: u8,
    ) -> Result<()> {
        instructions::open_round::handle_open_round(ctx, t0, salt, round_secs, kind)
    }

    pub fn enable_short_rounds(ctx: Context<EnableShortRounds>) -> Result<()> {
        instructions::short_rounds::handle_enable_short_rounds(ctx)
    }

    pub fn disable_short_rounds(ctx: Context<DisableShortRounds>) -> Result<()> {
        instructions::short_rounds::handle_disable_short_rounds(ctx)
    }

    pub fn enable_vol_rounds(ctx: Context<EnableVolRounds>) -> Result<()> {
        instructions::short_rounds::handle_enable_vol_rounds(ctx)
    }

    pub fn disable_vol_rounds(ctx: Context<DisableVolRounds>) -> Result<()> {
        instructions::short_rounds::handle_disable_vol_rounds(ctx)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_parlay(
        ctx: Context<CreateParlay>,
        nonce: u64,
        feeds: Vec<[u8; 32]>,
        sides: Vec<u8>,
        t0: i64,
        stake: u64,
        min_out: u64,
    ) -> Result<()> {
        instructions::parlay::handle_create_parlay(ctx, nonce, feeds, sides, t0, stake, min_out)
    }

    pub fn advance_parlay(ctx: Context<AdvanceParlay>) -> Result<()> {
        instructions::parlay::handle_advance_parlay(ctx)
    }

    pub fn withdraw_parlay(ctx: Context<WithdrawParlay>) -> Result<()> {
        instructions::parlay::handle_withdraw_parlay(ctx)
    }

    pub fn settle_round(ctx: Context<SettleRound>, kind: u8) -> Result<()> {
        instructions::settle_round::handle_settle_round(ctx, kind)
    }

    pub fn recycle_round(ctx: Context<RecycleRound>, kind: u8) -> Result<()> {
        instructions::recycle_round::handle_recycle_round(ctx, kind)
    }

    pub fn open_level_round(
        ctx: Context<OpenLevelRound>,
        end_ts: i64,
        offset_bps: i16,
        salt: u64,
    ) -> Result<()> {
        instructions::level_round::handle_open_level_round(ctx, end_ts, offset_bps, salt)
    }

    pub fn settle_level_round(ctx: Context<SettleLevelRound>) -> Result<()> {
        instructions::level_round::handle_settle_level_round(ctx)
    }

    pub fn recycle_level_round(ctx: Context<RecycleLevelRound>) -> Result<()> {
        instructions::level_round::handle_recycle_level_round(ctx)
    }

    pub fn init_vault(ctx: Context<InitVault>) -> Result<()> {
        instructions::vault::handle_init_vault(ctx)
    }

    pub fn vault_deposit(ctx: Context<VaultFlow>, amount: u64) -> Result<()> {
        instructions::vault::handle_vault_deposit(ctx, amount)
    }

    pub fn vault_withdraw(ctx: Context<VaultFlow>, shares: u64) -> Result<()> {
        instructions::vault::handle_vault_withdraw(ctx, shares)
    }

    pub fn withdraw_treasury(ctx: Context<WithdrawTreasury>, amount: u64) -> Result<()> {
        instructions::withdraw_treasury::handle_withdraw_treasury(ctx, amount)
    }
}
