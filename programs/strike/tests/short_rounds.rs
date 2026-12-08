//! 15-minute rounds: enabled per asset by the admin, and independent of the hourly round.
mod common;
use anchor_lang::{InstructionData, ToAccountMetas};
use common::*;
use solana_signer::Signer;
use strike::error::StrikeError;

const T0: i64 = 1_796_576_400; // on an hour, so also on a quarter
const SHORT: i64 = strike::SHORT_ROUND_SECS;
const SALT: u64 = 99;

fn short_pda() -> anchor_lang::prelude::Pubkey {
    anchor_lang::prelude::Pubkey::find_program_address(
        &[strike::SHORT_SEED, &SOL_FEED],
        &strike::id(),
    )
    .0
}

fn short_round_pda(t0: i64) -> anchor_lang::prelude::Pubkey {
    anchor_lang::prelude::Pubkey::find_program_address(
        &[
            strike::ROUND_SEED,
            &SOL_FEED,
            &t0.to_le_bytes(),
            &SHORT.to_le_bytes(),
        ],
        &strike::id(),
    )
    .0
}

fn enable(h: &mut Harness, who: &solana_keypair::Keypair) -> litesvm::types::TransactionResult {
    let ix = anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::EnableShortRounds {}.data(),
        strike::accounts::EnableShortRounds {
            admin: who.pubkey(),
            config: h.config,
            asset: asset_pda(&SOL_FEED),
            short_series: short_pda(),
            system_program: anchor_lang::solana_program::system_program::ID,
        }
        .to_account_metas(None),
    );
    h.send(&[ix], &[who])
}

/// Opens the 15-minute SOL round at `t0`; `with_marker` passes the ShortSeries account.
fn open_short(
    h: &mut Harness,
    t0: i64,
    now: i64,
    with_marker: bool,
) -> litesvm::types::TransactionResult {
    h.set_time(now);
    let update = h.write_price_update(SOL_FEED, 15_000_000_000, -8, t0, t0 - 1, true);
    let (keeper, _) = h.new_user(0);
    let mut ix = h.open_round_ix_salted(&keeper.pubkey(), SOL_FEED, t0, update, SALT);
    ix.data = strike::instruction::OpenRound {
        t0,
        salt: SALT,
        round_secs: SHORT,
        kind: strike::KIND_DIRECTION,
    }
    .data();
    let hourly = round_pda(&SOL_FEED, t0);
    for a in ix.accounts.iter_mut() {
        if a.pubkey == hourly {
            a.pubkey = short_round_pda(t0);
        }
    }
    if with_marker {
        let slot = ix.accounts.iter().position(|a| a.pubkey == update).unwrap() + 1;
        ix.accounts[slot].pubkey = short_pda();
    }
    h.send(&[compute_budget_ix(1_400_000), ix], &[&keeper])
}

#[test]
fn short_rounds_need_the_admins_marker() {
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        open_short(&mut h, T0, T0 + 5, false),
        code(StrikeError::RoundLengthNotAllowed),
    );
    let (mallory, _) = h.new_user(0);
    assert!(enable(&mut h, &mallory).is_err());
}

#[test]
fn a_short_round_runs_beside_the_hourly_one_and_settles() {
    let mut h = setup();
    h.with_sol_asset();
    let admin = h.admin.insecure_clone();
    enable(&mut h, &admin).unwrap();

    h.open_round(T0, T0 + 5, 15_000_000_000).unwrap();
    open_short(&mut h, T0, T0 + 6, true).unwrap();
    // The next quarter is a short round's t0 but not an hourly one's.
    open_short(&mut h, T0 + SHORT, T0 + SHORT + 5, true).unwrap();

    let short: strike::Round = h.account(&short_round_pda(T0));
    assert_eq!(short.end_ts - short.t0, SHORT);
    let hourly: strike::Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(hourly.end_ts - hourly.t0, ROUND_SECS);
    assert_ne!(short.pm_market, hourly.pm_market);

    // Settle the first short round at its own end, 15 minutes in.
    let end = T0 + SHORT;
    h.set_time(end + 3);
    let update = h.write_price_update(SOL_FEED, 15_100_000_000, -8, end, end - 1, true);
    let (keeper, _) = h.new_user(0);
    let mut ix = h.settle_round_ix(SOL_FEED, T0, update);
    let hourly_pda = round_pda(&SOL_FEED, T0);
    for a in ix.accounts.iter_mut() {
        if a.pubkey == hourly_pda {
            a.pubkey = short_round_pda(T0);
        } else if a.pubkey == hourly.pm_market {
            a.pubkey = short.pm_market;
        }
    }
    h.send(&[compute_budget_ix(400_000), ix], &[&keeper])
        .unwrap();
    let short: strike::Round = h.account(&short_round_pda(T0));
    assert_eq!(short.outcome, strike::OUTCOME_UP);
    let hourly: strike::Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(hourly.status, strike::STATUS_OPEN);
}
