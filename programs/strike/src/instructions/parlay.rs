//! Parlays: "let it ride" across consecutive hourly rounds.
//!
//! The owner picks 2 or 3 legs (asset, side), one per hour. `create_parlay` buys the first leg in the
//! current hourly round. After each leg settles anyone may call `advance_parlay`: a lost leg ends the
//! parlay, a won leg is claimed and, if legs remain, the whole payout buys the next leg in the next
//! hour's round. The owner withdraws the USDC once the parlay has ended.
//!
//! Everything the parlay holds sits in token accounts of a per-parlay authority PDA. The rounds a
//! parlay may trade are derived from its stored legs and hours, so a caller of `advance_parlay`
//! chooses nothing but the moment, and that is bounded: the next leg is only bought in the first
//! `PARLAY_BUY_WINDOW_SECS` of its round and at no worse than `PARLAY_MAX_PRICE_BPS`.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::StrikeError;
use crate::pm_amm::{self, program::PmAmm, types::SwapDirection};
use crate::state::*;

pub const PARLAY_SEED: &[u8] = b"parlay";
pub const PARLAY_AUTH_SEED: &[u8] = b"parlay_auth";
pub const MAX_LEGS: usize = 3;
/// Pools are seeded with 50 mUSDC; a larger stake would mostly pay price impact.
pub const MAX_PARLAY_STAKE: u64 = 10_000_000;
/// The next leg is bought only this soon after its round opens.
pub const PARLAY_BUY_WINDOW_SECS: i64 = 300;
/// Worst price the parlay pays for the next leg's tokens: 85%.
pub const PARLAY_MAX_PRICE_BPS: u64 = 8_500;

pub const PARLAY_LIVE: u8 = 0;
pub const PARLAY_WON: u8 = 1;
pub const PARLAY_LOST: u8 = 2;
pub const PARLAY_CASHED_OUT: u8 = 3;

/// At `["parlay", owner, nonce_le]`.
#[account]
#[derive(InitSpace)]
pub struct Parlay {
    pub owner: Pubkey,
    pub nonce: u64,
    pub feeds: [[u8; 32]; MAX_LEGS],
    /// OUTCOME_UP or OUTCOME_DOWN per leg.
    pub sides: [u8; MAX_LEGS],
    pub legs: u8,
    /// Index of the leg now held.
    pub leg: u8,
    /// Start of the hour of the leg now held.
    pub t0: i64,
    pub stake: u64,
    pub status: u8,
    pub bump: u8,
    pub auth_bump: u8,
}

fn direction(side: u8) -> SwapDirection {
    if side == OUTCOME_UP {
        SwapDirection::UsdcToYes
    } else {
        SwapDirection::UsdcToNo
    }
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct CreateParlay<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(init, payer = owner, space = 8 + Parlay::INIT_SPACE, seeds = [PARLAY_SEED, owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub parlay: Box<Account<'info, Parlay>>,

    /// CHECK: signs for the parlay's token accounts; holds no data.
    #[account(mut, seeds = [PARLAY_AUTH_SEED, parlay.key().as_ref()], bump)]
    pub auth: UncheckedAccount<'info>,

    /// The first leg's round: checked in the handler to be the hourly directional round of the first
    /// asset at `t0`.
    #[account(has_one = pm_market @ StrikeError::WrongMarket)]
    pub round: Box<Account<'info, Round>>,

    #[account(mut, token::mint = collateral_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = owner, associated_token::mint = collateral_mint, associated_token::authority = auth)]
    pub auth_usdc: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = owner, associated_token::mint = yes_mint, associated_token::authority = auth)]
    pub auth_yes: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = owner, associated_token::mint = no_mint, associated_token::authority = auth)]
    pub auth_no: Box<Account<'info, TokenAccount>>,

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
    /// CHECK: the protocol DAO's USDC account; checked by pm-AMM.
    #[account(mut)]
    pub dao_usdc: UncheckedAccount<'info>,
    /// The market creator's fee account: the treasury's.
    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,
    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_parlay(
    ctx: Context<CreateParlay>,
    nonce: u64,
    feeds: Vec<[u8; 32]>,
    sides: Vec<u8>,
    t0: i64,
    stake: u64,
    min_out: u64,
) -> Result<()> {
    let legs = feeds.len();
    require!(
        (2..=MAX_LEGS).contains(&legs) && sides.len() == legs,
        StrikeError::ParlayLegs
    );
    require!(
        sides.iter().all(|&s| s == OUTCOME_UP || s == OUTCOME_DOWN),
        StrikeError::ParlayLegs
    );
    require!(
        stake > 0 && stake <= MAX_PARLAY_STAKE,
        StrikeError::ParlayStake
    );
    let round = &ctx.accounts.round;
    let hourly = Pubkey::create_program_address(
        &[
            ROUND_SEED,
            feeds[0].as_ref(),
            &t0.to_le_bytes(),
            &[round.bump],
        ],
        &crate::ID,
    )
    .map_err(|_| StrikeError::WrongMarket)?;
    require_keys_eq!(round.key(), hourly, StrikeError::WrongMarket);
    require!(round.status == STATUS_OPEN, StrikeError::AlreadySettled);
    require!(
        Clock::get()?.unix_timestamp < round.end_ts - MIN_TRADING_SECS,
        StrikeError::RoundTooLate
    );

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.owner_usdc.to_account_info(),
                to: ctx.accounts.auth_usdc.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        stake,
    )?;

    let parlay_key = ctx.accounts.parlay.key();
    let auth_bump = ctx.bumps.auth;
    let a = &ctx.accounts;
    swap(
        &a.pm_amm_program,
        &a.auth,
        &[PARLAY_AUTH_SEED, parlay_key.as_ref(), &[auth_bump]],
        Legs {
            market: a.pm_market.to_account_info(),
            collateral_mint: a.collateral_mint.to_account_info(),
            yes_mint: a.yes_mint.to_account_info(),
            no_mint: a.no_mint.to_account_info(),
            vault: a.pm_vault.to_account_info(),
            yes: a.auth_yes.to_account_info(),
            no: a.auth_no.to_account_info(),
        },
        a.auth_usdc.to_account_info(),
        a.dao_usdc.to_account_info(),
        a.treasury_usdc.to_account_info(),
        a.token_program.to_account_info(),
        direction(sides[0]),
        stake,
        min_out,
    )?;

    let mut f = [[0u8; 32]; MAX_LEGS];
    let mut s = [0u8; MAX_LEGS];
    f[..legs].copy_from_slice(&feeds);
    s[..legs].copy_from_slice(&sides);
    ctx.accounts.parlay.set_inner(Parlay {
        owner: ctx.accounts.owner.key(),
        nonce,
        feeds: f,
        sides: s,
        legs: legs as u8,
        leg: 0,
        t0,
        stake,
        status: PARLAY_LIVE,
        bump: ctx.bumps.parlay,
        auth_bump,
    });
    Ok(())
}

/// Permissionless. `next_*` accounts are only read when the held leg won and another leg follows;
/// otherwise pass any account (the program id).
#[derive(Accounts)]
pub struct AdvanceParlay<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [PARLAY_SEED, parlay.owner.as_ref(), &parlay.nonce.to_le_bytes()], bump = parlay.bump)]
    pub parlay: Box<Account<'info, Parlay>>,

    /// CHECK: the parlay's signer.
    #[account(mut, seeds = [PARLAY_AUTH_SEED, parlay.key().as_ref()], bump = parlay.auth_bump)]
    pub auth: UncheckedAccount<'info>,

    /// The round of the leg now held, derived from the parlay.
    #[account(
        seeds = [ROUND_SEED, parlay.feeds[parlay.leg as usize].as_ref(), &parlay.t0.to_le_bytes()],
        bump = round.bump,
        has_one = pm_market @ StrikeError::WrongMarket,
    )]
    pub round: Box<Account<'info, Round>>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = auth)]
    pub auth_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, associated_token::mint = yes_mint, associated_token::authority = auth)]
    pub auth_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, associated_token::mint = no_mint, associated_token::authority = auth)]
    pub auth_no: Box<Account<'info, TokenAccount>>,

    /// CHECK: bound to the round by has_one.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: checked by pm-AMM.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,

    /// CHECK: must be the next leg's round address, checked in the handler; may not exist yet.
    pub next_round: UncheckedAccount<'info>,
    /// CHECK: must be the next round's market, checked in the handler; pm-AMM checks the rest.
    #[account(mut)]
    pub next_market: UncheckedAccount<'info>,
    /// CHECK: checked by pm-AMM against the next market.
    #[account(mut)]
    pub next_yes_mint: UncheckedAccount<'info>,
    /// CHECK: checked by pm-AMM against the next market.
    #[account(mut)]
    pub next_no_mint: UncheckedAccount<'info>,
    /// CHECK: checked by pm-AMM against the next market.
    #[account(mut)]
    pub next_vault: UncheckedAccount<'info>,
    /// CHECK: the auth's ATAs for the next mints, created by the caller; pm-AMM checks owner and mint.
    #[account(mut)]
    pub next_auth_yes: UncheckedAccount<'info>,
    /// CHECK: as above.
    #[account(mut)]
    pub next_auth_no: UncheckedAccount<'info>,
    /// CHECK: the protocol DAO's USDC account; checked by pm-AMM.
    #[account(mut)]
    pub dao_usdc: UncheckedAccount<'info>,
    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = treasury)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,
    #[account(seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct ParlayAdvanced {
    pub parlay: Pubkey,
    pub leg: u8,
    pub status: u8,
    pub usdc: u64,
}

pub fn handle_advance_parlay(ctx: Context<AdvanceParlay>) -> Result<()> {
    let parlay = &ctx.accounts.parlay;
    require!(parlay.status == PARLAY_LIVE, StrikeError::ParlayNotLive);
    let round = &ctx.accounts.round;
    require!(round.status != STATUS_OPEN, StrikeError::RoundNotEnded);
    let leg = parlay.leg as usize;
    let parlay_key = parlay.key();
    let auth_seeds: &[&[u8]] = &[PARLAY_AUTH_SEED, parlay_key.as_ref(), &[parlay.auth_bump]];

    if round.outcome != parlay.sides[leg] {
        ctx.accounts.parlay.status = PARLAY_LOST;
        emit!(ParlayAdvanced {
            parlay: parlay_key,
            leg: leg as u8,
            status: PARLAY_LOST,
            usdc: 0
        });
        return Ok(());
    }

    let a = &ctx.accounts;
    pm_amm::cpi::claim_winnings(
        CpiContext::new_with_signer(
            a.pm_amm_program.key(),
            pm_amm::cpi::accounts::ClaimWinnings {
                signer: a.auth.to_account_info(),
                market: a.pm_market.to_account_info(),
                collateral_mint: a.collateral_mint.to_account_info(),
                yes_mint: a.yes_mint.to_account_info(),
                no_mint: a.no_mint.to_account_info(),
                vault: a.pm_vault.to_account_info(),
                user_yes: a.auth_yes.to_account_info(),
                user_no: a.auth_no.to_account_info(),
                user_collateral: a.auth_usdc.to_account_info(),
                token_program: a.token_program.to_account_info(),
            },
            &[auth_seeds],
        ),
        0,
    )?;
    ctx.accounts.auth_usdc.reload()?;
    let usdc = ctx.accounts.auth_usdc.amount;

    let next_leg = leg + 1;
    if next_leg == ctx.accounts.parlay.legs as usize {
        ctx.accounts.parlay.status = PARLAY_WON;
        emit!(ParlayAdvanced {
            parlay: parlay_key,
            leg: leg as u8,
            status: PARLAY_WON,
            usdc
        });
        return Ok(());
    }

    // The next leg's round: same rules as the first, one hour later.
    let next_t0 = ctx.accounts.parlay.t0 + ctx.accounts.config.round_secs;
    let next_feed = ctx.accounts.parlay.feeds[next_leg];
    let next = &ctx.accounts.next_round;
    let now = Clock::get()?.unix_timestamp;
    let seeds: &[&[u8]] = &[ROUND_SEED, next_feed.as_ref(), &next_t0.to_le_bytes()];
    let buyable = if next.owner == &crate::ID && !next.data_is_empty() {
        // An existing round proves its address with its stored bump, which costs far less than a
        // bump search; the swap after this needs the compute.
        let r = Round::try_deserialize(&mut &next.try_borrow_data()?[..])?;
        let address =
            Pubkey::create_program_address(&[seeds, &[&[r.bump][..]]].concat(), &crate::ID)
                .map_err(|_| StrikeError::WrongMarket)?;
        require_keys_eq!(next.key(), address, StrikeError::WrongMarket);
        require_keys_eq!(
            r.pm_market,
            ctx.accounts.next_market.key(),
            StrikeError::WrongMarket
        );
        r.status == STATUS_OPEN && now <= r.t0 + PARLAY_BUY_WINDOW_SECS
    } else {
        // A missing round must still be the right address, or any empty account would force a cash-out.
        let (expected, _) = Pubkey::find_program_address(seeds, &crate::ID);
        require_keys_eq!(next.key(), expected, StrikeError::WrongMarket);
        false
    };
    if !buyable {
        // The next round never opened, or the window passed: the parlay keeps the USDC.
        ctx.accounts.parlay.status = PARLAY_CASHED_OUT;
        emit!(ParlayAdvanced {
            parlay: parlay_key,
            leg: leg as u8,
            status: PARLAY_CASHED_OUT,
            usdc
        });
        return Ok(());
    }

    // pm-AMM checks the mints and vault against the market but its IDL does not show that it checks
    // who owns the token accounts, so the tokens must land in the parlay's own accounts.
    let auth_key = ctx.accounts.auth.key();
    token_account_of(
        &ctx.accounts.next_auth_yes,
        &ctx.accounts.next_yes_mint.key(),
        &auth_key,
    )?;
    token_account_of(
        &ctx.accounts.next_auth_no,
        &ctx.accounts.next_no_mint.key(),
        &auth_key,
    )?;
    let side = ctx.accounts.parlay.sides[next_leg];
    let a = &ctx.accounts;
    swap(
        &a.pm_amm_program,
        &a.auth,
        auth_seeds,
        Legs {
            market: a.next_market.to_account_info(),
            collateral_mint: a.collateral_mint.to_account_info(),
            yes_mint: a.next_yes_mint.to_account_info(),
            no_mint: a.next_no_mint.to_account_info(),
            vault: a.next_vault.to_account_info(),
            yes: a.next_auth_yes.to_account_info(),
            no: a.next_auth_no.to_account_info(),
        },
        a.auth_usdc.to_account_info(),
        a.dao_usdc.to_account_info(),
        a.treasury_usdc.to_account_info(),
        a.token_program.to_account_info(),
        direction(side),
        usdc,
        usdc * 10_000 / PARLAY_MAX_PRICE_BPS,
    )?;
    let p = &mut ctx.accounts.parlay;
    p.leg = next_leg as u8;
    p.t0 = next_t0;
    emit!(ParlayAdvanced {
        parlay: parlay_key,
        leg: next_leg as u8,
        status: PARLAY_LIVE,
        usdc
    });
    Ok(())
}

#[derive(Accounts)]
pub struct WithdrawParlay<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        close = owner,
        has_one = owner @ StrikeError::Unauthorized,
        seeds = [PARLAY_SEED, owner.key().as_ref(), &parlay.nonce.to_le_bytes()],
        bump = parlay.bump,
    )]
    pub parlay: Box<Account<'info, Parlay>>,

    /// CHECK: the parlay's signer.
    #[account(seeds = [PARLAY_AUTH_SEED, parlay.key().as_ref()], bump = parlay.auth_bump)]
    pub auth: UncheckedAccount<'info>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = auth)]
    pub auth_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = collateral_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
}

/// Owner only, once the parlay has ended: pays out its USDC and closes it.
pub fn handle_withdraw_parlay(ctx: Context<WithdrawParlay>) -> Result<()> {
    require!(
        ctx.accounts.parlay.status != PARLAY_LIVE,
        StrikeError::ParlayNotFinished
    );
    let parlay_key = ctx.accounts.parlay.key();
    let amount = ctx.accounts.auth_usdc.amount;
    if amount > 0 {
        let seeds: &[&[u8]] = &[
            PARLAY_AUTH_SEED,
            parlay_key.as_ref(),
            &[ctx.accounts.parlay.auth_bump],
        ];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.auth_usdc.to_account_info(),
                    to: ctx.accounts.owner_usdc.to_account_info(),
                    authority: ctx.accounts.auth.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
    }
    Ok(())
}

struct Legs<'info> {
    market: AccountInfo<'info>,
    collateral_mint: AccountInfo<'info>,
    yes_mint: AccountInfo<'info>,
    no_mint: AccountInfo<'info>,
    vault: AccountInfo<'info>,
    yes: AccountInfo<'info>,
    no: AccountInfo<'info>,
}

#[allow(clippy::too_many_arguments)]
fn swap<'info>(
    pm_amm_program: &Program<'info, PmAmm>,
    auth: &UncheckedAccount<'info>,
    auth_seeds: &[&[u8]],
    m: Legs<'info>,
    usdc: AccountInfo<'info>,
    dao_usdc: AccountInfo<'info>,
    creator_usdc: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    direction: SwapDirection,
    amount_in: u64,
    min_output: u64,
) -> Result<()> {
    pm_amm::cpi::swap(
        CpiContext::new_with_signer(
            pm_amm_program.key(),
            pm_amm::cpi::accounts::Swap {
                signer: auth.to_account_info(),
                market: m.market,
                collateral_mint: m.collateral_mint,
                yes_mint: m.yes_mint,
                no_mint: m.no_mint,
                vault: m.vault,
                user_collateral: usdc,
                user_yes: m.yes,
                user_no: m.no,
                dao_usdc,
                creator_usdc: Some(creator_usdc),
                token_program,
            },
            &[auth_seeds],
        ),
        direction,
        amount_in,
        min_output,
    )
}

/// An SPL token account of `mint` owned by `owner`: read from its bytes (mint at 0, owner at 32),
/// cheaper than deriving the associated address.
fn token_account_of(account: &AccountInfo, mint: &Pubkey, owner: &Pubkey) -> Result<()> {
    require_keys_eq!(
        *account.owner,
        anchor_spl::token::ID,
        StrikeError::WrongMarket
    );
    let data = account.try_borrow_data()?;
    require!(
        data.len() >= 64 && &data[..32] == mint.as_ref() && &data[32..64] == owner.as_ref(),
        StrikeError::WrongMarket
    );
    Ok(())
}
