//! Parlays: let a winning leg ride into the next hour's round.
mod common;
use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::{InstructionData, ToAccountMetas};
use common::*;
use solana_keypair::Keypair;
use solana_signer::Signer;
use strike::error::StrikeError;

const UP: u8 = strike::OUTCOME_UP;
const DOWN: u8 = strike::OUTCOME_DOWN;
const STAKE: u64 = 10_000_000;
const NONCE: u64 = 1;
const STRIKE: i64 = 15_000_000_000;
const T1: i64 = T0 + ROUND_SECS;

fn parlay_pda(owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"parlay", owner.as_ref(), &NONCE.to_le_bytes()],
        &strike::id(),
    )
    .0
}
fn auth_pda(parlay: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"parlay_auth", parlay.as_ref()], &strike::id()).0
}

fn create_ix(h: &Harness, owner: &Pubkey, sides: Vec<u8>, stake: u64) -> Instruction {
    let parlay = parlay_pda(owner);
    let auth = auth_pda(&parlay);
    let pm = pm_accounts(&SOL_FEED, T0);
    Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::CreateParlay {
            nonce: NONCE,
            feeds: vec![SOL_FEED; sides.len()],
            sides,
            t0: T0,
            stake,
            min_out: 1,
        }
        .data(),
        strike::accounts::CreateParlay {
            owner: *owner,
            config: h.config,
            parlay,
            auth,
            round: round_pda(&SOL_FEED, T0),
            owner_usdc: ata(owner, &h.usdc_mint),
            auth_usdc: ata(&auth, &h.usdc_mint),
            auth_yes: ata(&auth, &pm.yes_mint),
            auth_no: ata(&auth, &pm.no_mint),
            pm_market: pm.market,
            collateral_mint: h.usdc_mint,
            yes_mint: pm.yes_mint,
            no_mint: pm.no_mint,
            pm_vault: pm.vault,
            dao_usdc: ata(&PROTOCOL_DAO, &h.usdc_mint),
            treasury_usdc: h.treasury_usdc,
            treasury: h.treasury,
            pm_amm_program: PM_AMM_ID,
            token_program: anchor_spl::token::ID,
            associated_token_program: anchor_spl::associated_token::ID,
            system_program: anchor_lang::solana_program::system_program::ID,
        }
        .to_account_metas(None),
    )
}

/// Opens the first round and creates a parlay for a new user. Returns the owner.
fn start(h: &mut Harness, sides: Vec<u8>) -> Keypair {
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    let (owner, _) = h.new_user(100_000_000);
    let dao = create_ata_idempotent_ix(&owner.pubkey(), &PROTOCOL_DAO, &h.usdc_mint);
    let ix = create_ix(h, &owner.pubkey(), sides, STAKE);
    h.send(&[compute_budget_ix(400_000), dao, ix], &[&owner])
        .unwrap();
    owner
}

/// Advances the parlay of `owner`, which holds the leg of the hour `t0`; `next_t0` is the next hour.
fn advance(h: &mut Harness, owner: &Pubkey, t0: i64) -> litesvm::types::TransactionResult {
    advance_to(h, owner, t0, None)
}

/** `thief`: send the next leg's tokens to this wallet's accounts instead of the parlay's. */
fn advance_to(
    h: &mut Harness,
    owner: &Pubkey,
    t0: i64,
    thief: Option<&Keypair>,
) -> litesvm::types::TransactionResult {
    let parlay = parlay_pda(owner);
    let auth = auth_pda(&parlay);
    let pm = pm_accounts(&SOL_FEED, t0);
    let next = pm_accounts(&SOL_FEED, t0 + ROUND_SECS);
    let (caller, _) = h.new_user(0);
    let ix = Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::AdvanceParlay {}.data(),
        strike::accounts::AdvanceParlay {
            config: h.config,
            parlay,
            auth,
            round: round_pda(&SOL_FEED, t0),
            auth_usdc: ata(&auth, &h.usdc_mint),
            auth_yes: ata(&auth, &pm.yes_mint),
            auth_no: ata(&auth, &pm.no_mint),
            pm_market: pm.market,
            collateral_mint: h.usdc_mint,
            yes_mint: pm.yes_mint,
            no_mint: pm.no_mint,
            pm_vault: pm.vault,
            next_round: round_pda(&SOL_FEED, t0 + ROUND_SECS),
            next_market: next.market,
            next_yes_mint: next.yes_mint,
            next_no_mint: next.no_mint,
            next_vault: next.vault,
            next_auth_yes: ata(&thief.map_or(auth, |t| t.pubkey()), &next.yes_mint),
            next_auth_no: ata(&thief.map_or(auth, |t| t.pubkey()), &next.no_mint),
            dao_usdc: ata(&PROTOCOL_DAO, &h.usdc_mint),
            treasury_usdc: h.treasury_usdc,
            treasury: h.treasury,
            pm_amm_program: PM_AMM_ID,
            token_program: anchor_spl::token::ID,
        }
        .to_account_metas(None),
    );
    // The caller creates the auth's accounts for the next mints, as the keeper does. They only make
    // sense once the next market exists.
    let mut ixs = vec![compute_budget_ix(600_000)];
    if h.svm.get_account(&next.market).is_some() {
        let to = thief.map_or(auth, |t| t.pubkey());
        ixs.push(create_ata_idempotent_ix(
            &caller.pubkey(),
            &to,
            &next.yes_mint,
        ));
        ixs.push(create_ata_idempotent_ix(
            &caller.pubkey(),
            &to,
            &next.no_mint,
        ));
    }
    ixs.push(ix);
    h.send(&ixs, &[&caller])
}

fn withdraw(
    h: &mut Harness,
    owner: &Keypair,
    signer: &Keypair,
) -> litesvm::types::TransactionResult {
    let parlay = parlay_pda(&owner.pubkey());
    let auth = auth_pda(&parlay);
    let ix = Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::WithdrawParlay {}.data(),
        strike::accounts::WithdrawParlay {
            owner: signer.pubkey(),
            config: h.config,
            parlay,
            auth,
            auth_usdc: ata(&auth, &h.usdc_mint),
            owner_usdc: ata(&signer.pubkey(), &h.usdc_mint),
            collateral_mint: h.usdc_mint,
            token_program: anchor_spl::token::ID,
        }
        .to_account_metas(None),
    );
    h.send(&[ix], &[signer])
}

fn status(h: &Harness, owner: &Pubkey) -> u8 {
    h.account::<strike::Parlay>(&parlay_pda(owner)).status
}

#[test]
fn two_winning_legs_pay_the_compounded_stake() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP]);
    let before = h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint));

    // Hour two opens, hour one settles Up, the parlay rides into hour two.
    h.open_round(T1, T1 + 5, 15_100_000_000).unwrap();
    h.settle_round(T0, T1 + 6, 15_100_000_000, -8).unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    let p: strike::Parlay = h.account(&parlay_pda(&owner.pubkey()));
    assert_eq!((p.leg, p.t0, p.status), (1, T1, strike::PARLAY_LIVE));

    h.settle_round(T1, T1 + ROUND_SECS + 6, 15_200_000_000, -8)
        .unwrap();
    advance(&mut h, &owner.pubkey(), T1).unwrap();
    assert_eq!(status(&h, &owner.pubkey()), strike::PARLAY_WON);

    withdraw(&mut h, &owner, &owner).unwrap();
    let won = h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint)) - before;
    // Bought near 50% twice, less fees and impact: well over twice the stake, under four times.
    assert!(won > 2 * STAKE && won < 4 * STAKE, "won {won}");
    assert!(h
        .svm
        .get_account(&parlay_pda(&owner.pubkey()))
        .map_or(true, |a| a.lamports == 0));
}

#[test]
fn a_losing_leg_ends_the_parlay_with_nothing() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, DOWN]);
    h.settle_round(T0, T1 + 6, 14_900_000_000, -8).unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    assert_eq!(status(&h, &owner.pubkey()), strike::PARLAY_LOST);
    let before = h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint));
    withdraw(&mut h, &owner, &owner).unwrap();
    assert_eq!(h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint)), before);
}

#[test]
fn a_missing_next_round_cashes_out() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP, UP]);
    // Nobody opens hour two.
    h.settle_round(T0, T1 + 6, 15_100_000_000, -8).unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    assert_eq!(status(&h, &owner.pubkey()), strike::PARLAY_CASHED_OUT);
    let before = h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint));
    withdraw(&mut h, &owner, &owner).unwrap();
    assert!(h.token_balance(&ata(&owner.pubkey(), &h.usdc_mint)) - before > STAKE);
}

#[test]
fn a_late_advance_cashes_out_instead_of_buying() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP]);
    h.open_round(T1, T1 + 5, 15_100_000_000).unwrap();
    // Settled and advanced after the next round's buy window.
    h.settle_round(
        T0,
        T1 + strike::PARLAY_BUY_WINDOW_SECS + 1,
        15_100_000_000,
        -8,
    )
    .unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    assert_eq!(status(&h, &owner.pubkey()), strike::PARLAY_CASHED_OUT);
}

#[test]
fn advance_waits_for_settlement_and_only_the_owner_withdraws() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP]);
    h.set_time(T0 + 600);
    assert_err_code(
        advance(&mut h, &owner.pubkey(), T0),
        code(StrikeError::RoundNotEnded),
    );
    assert_err_code(
        withdraw(&mut h, &owner, &owner),
        code(StrikeError::ParlayNotFinished),
    );

    h.settle_round(T0, T1 + 6, 14_900_000_000, -8).unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    let (mallory, _) = h.new_user(0);
    assert!(withdraw(&mut h, &owner, &mallory).is_err());
    assert_err_code(
        advance(&mut h, &owner.pubkey(), T0),
        code(StrikeError::ParlayNotLive),
    );
}

#[test]
fn create_rejects_bad_legs_and_stakes() {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    let (owner, _) = h.new_user(100_000_000);
    for (sides, stake, err) in [
        (vec![UP], STAKE, StrikeError::ParlayLegs),
        (vec![UP, 0], STAKE, StrikeError::ParlayLegs),
        (vec![UP, UP], STAKE + 1, StrikeError::ParlayStake),
    ] {
        let ix = create_ix(&h, &owner.pubkey(), sides, stake);
        assert_err_code(
            h.send(&[compute_budget_ix(400_000), ix], &[&owner]),
            code(err),
        );
    }
}

#[test]
fn advance_cannot_send_the_next_leg_to_another_wallet() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP]);
    h.open_round(T1, T1 + 5, 15_100_000_000).unwrap();
    h.settle_round(T0, T1 + 6, 15_100_000_000, -8).unwrap();
    let (thief, _) = h.new_user(0);
    assert_err_code(
        advance_to(&mut h, &owner.pubkey(), T0, Some(&thief)),
        code(StrikeError::WrongMarket),
    );
    advance(&mut h, &owner.pubkey(), T0).unwrap();
}

#[test]
fn a_parlay_still_advances_after_its_round_is_recycled() {
    let mut h = setup();
    let owner = start(&mut h, vec![UP, UP]);
    h.open_round(T1, T1 + 5, 15_100_000_000).unwrap();
    h.settle_round(T0, T1 + 6, 15_100_000_000, -8).unwrap();
    // The keeper recycles before a failed advance is retried.
    h.recycle_round(T0).unwrap();
    advance(&mut h, &owner.pubkey(), T0).unwrap();
    let p: strike::Parlay = h.account(&parlay_pda(&owner.pubkey()));
    assert_eq!((p.leg, p.status), (1, strike::PARLAY_LIVE));
}
