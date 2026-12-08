//! The house vault: deposit USDC into the treasury for shares, withdraw USDC for shares.
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, TransferChecked};

use crate::constants::*;
use crate::error::StrikeError;
use crate::state::{Config, Vault};

/// Net asset value: idle treasury USDC plus seed deployed in running rounds, at cost.
pub fn nav(treasury_usdc: u64, deployed: u64) -> u128 {
    treasury_usdc as u128 + deployed as u128
}

/// Shares for a deposit of `amount` USDC. The first deposit (no shares yet) gets one share per raw unit.
pub fn shares_for_deposit(amount: u64, supply: u64, nav: u128) -> Option<u64> {
    if supply == 0 || nav == 0 {
        return Some(amount);
    }
    u64::try_from(amount as u128 * supply as u128 / nav).ok()
}

/// USDC for burning `shares`, rounded down so the vault never pays more than a share is worth.
pub fn usdc_for_shares(shares: u64, supply: u64, nav: u128) -> Option<u64> {
    if supply == 0 {
        return None;
    }
    u64::try_from(shares as u128 * nav / supply as u128).ok()
}

#[derive(Accounts)]
pub struct InitVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ StrikeError::Unauthorized, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(init, payer = admin, space = 8 + Vault::INIT_SPACE, seeds = [VAULT_SEED], bump)]
    pub vault: Box<Account<'info, Vault>>,

    #[account(
        init,
        payer = admin,
        seeds = [VAULT_SHARES_SEED],
        bump,
        mint::decimals = 6,
        mint::authority = treasury,
    )]
    pub share_mint: Box<Account<'info, Mint>>,

    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    #[account(associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,

    pub collateral_mint: Box<Account<'info, Mint>>,

    #[account(init, payer = admin, associated_token::mint = share_mint, associated_token::authority = admin)]
    pub admin_shares: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Opens the vault. The admin gets one share per raw USDC the treasury holds, so the treasury's
/// current owner keeps it; from now on every deposit and withdrawal is priced at net asset value.
pub fn handle_init_vault(ctx: Context<InitVault>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    ctx.accounts.vault.set_inner(Vault {
        share_mint: ctx.accounts.share_mint.key(),
        deployed: 0,
        start_ts: now,
        bump: ctx.bumps.vault,
        mint_bump: ctx.bumps.share_mint,
    });
    let amount = ctx.accounts.treasury_usdc.amount;
    if amount > 0 {
        let seeds: &[&[u8]] = &[TREASURY_SEED, &[ctx.accounts.config.treasury_bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.admin_shares.to_account_info(),
                    authority: ctx.accounts.treasury.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
    }
    Ok(())
}

#[derive(Accounts)]
pub struct VaultFlow<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(seeds = [VAULT_SEED], bump = vault.bump, has_one = share_mint)]
    pub vault: Box<Account<'info, Vault>>,

    #[account(mut)]
    pub share_mint: Box<Account<'info, Mint>>,

    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,

    pub collateral_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = collateral_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_shares: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

#[event]
pub struct VaultDeposited {
    pub user: Pubkey,
    pub usdc: u64,
    pub shares: u64,
    pub nav: u64,
}

#[event]
pub struct VaultWithdrawn {
    pub user: Pubkey,
    pub usdc: u64,
    pub shares: u64,
    pub nav: u64,
}

pub fn handle_vault_deposit(ctx: Context<VaultFlow>, amount: u64) -> Result<()> {
    let a = &ctx.accounts;
    let value = nav(a.treasury_usdc.amount, a.vault.deployed);
    let shares =
        shares_for_deposit(amount, a.share_mint.supply, value).ok_or(StrikeError::VaultAmount)?;
    require!(amount > 0 && shares > 0, StrikeError::VaultAmount);

    token::transfer_checked(
        CpiContext::new(
            a.token_program.key(),
            TransferChecked {
                from: a.user_usdc.to_account_info(),
                mint: a.collateral_mint.to_account_info(),
                to: a.treasury_usdc.to_account_info(),
                authority: a.user.to_account_info(),
            },
        ),
        amount,
        a.collateral_mint.decimals,
    )?;
    let seeds: &[&[u8]] = &[TREASURY_SEED, &[a.config.treasury_bump]];
    token::mint_to(
        CpiContext::new_with_signer(
            a.token_program.key(),
            MintTo {
                mint: a.share_mint.to_account_info(),
                to: a.user_shares.to_account_info(),
                authority: a.treasury.to_account_info(),
            },
            &[seeds],
        ),
        shares,
    )?;
    emit!(VaultDeposited {
        user: a.user.key(),
        usdc: amount,
        shares,
        nav: value as u64
    });
    Ok(())
}

/// ponytail: withdrawals are priced at cost and capped by idle USDC, so a holder who sees a round go
/// badly can leave before it is recycled; the loss that dodges is at most the seeds of running rounds.
/// Mark open rounds to their pool prices, or queue withdrawals to round ends, before real money.
pub fn handle_vault_withdraw(ctx: Context<VaultFlow>, shares: u64) -> Result<()> {
    let a = &ctx.accounts;
    let value = nav(a.treasury_usdc.amount, a.vault.deployed);
    let usdc =
        usdc_for_shares(shares, a.share_mint.supply, value).ok_or(StrikeError::VaultAmount)?;
    require!(shares > 0 && usdc > 0, StrikeError::VaultAmount);
    require!(usdc <= a.treasury_usdc.amount, StrikeError::VaultIlliquid);

    token::burn(
        CpiContext::new(
            a.token_program.key(),
            Burn {
                mint: a.share_mint.to_account_info(),
                from: a.user_shares.to_account_info(),
                authority: a.user.to_account_info(),
            },
        ),
        shares,
    )?;
    let seeds: &[&[u8]] = &[TREASURY_SEED, &[a.config.treasury_bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            a.token_program.key(),
            TransferChecked {
                from: a.treasury_usdc.to_account_info(),
                mint: a.collateral_mint.to_account_info(),
                to: a.user_usdc.to_account_info(),
                authority: a.treasury.to_account_info(),
            },
            &[seeds],
        ),
        usdc,
        a.collateral_mint.decimals,
    )?;
    emit!(VaultWithdrawn {
        user: a.user.key(),
        usdc,
        shares,
        nav: value as u64
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn share_math_rounds_against_the_user() {
        assert_eq!(shares_for_deposit(100, 0, 0), Some(100));
        // NAV 1,500 over 1,000 shares: 1.5 USDC a share.
        assert_eq!(shares_for_deposit(300, 1_000, 1_500), Some(200));
        assert_eq!(shares_for_deposit(1, 1_000, 1_500), Some(0));
        assert_eq!(usdc_for_shares(200, 1_000, 1_500), Some(300));
        assert_eq!(usdc_for_shares(1, 3, 2), Some(0));
        assert_eq!(usdc_for_shares(1, 0, 2), None);
        // A deposit then an immediate withdrawal never returns more than went in.
        let (supply, value) = (777_777u64, 1_234_567u128);
        let s = shares_for_deposit(10_000, supply, value).unwrap();
        let back = usdc_for_shares(s, supply + s, value + 10_000).unwrap();
        assert!(back <= 10_000);
    }
}
