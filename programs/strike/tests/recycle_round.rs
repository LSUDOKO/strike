mod common;

use common::*;
use strike::error::StrikeError;
use strike::Round;

const STRIKE: i64 = 15_000_000_000;
const END: i64 = T0 + ROUND_SECS;

/// Opens the round, has a user buy 5 USDC of UP at minute 10, and settles with `up_wins`.
fn traded_and_settled(up_wins: bool) -> (Harness, solana_keypair::Keypair, u64) {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    h.set_time(T0 + 600);
    let (user, user_usdc) = h.new_user(5_000_000);
    h.buy(&user, T0, true, 5_000_000)
        .unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));
    assert_eq!(h.token_balance(&user_usdc), 0);
    let fees = h.token_balance(&h.treasury_usdc);
    h.settle_round(
        T0,
        END + 3,
        if up_wins { STRIKE + 1 } else { STRIKE - 1 },
        -8,
    )
    .unwrap();
    (h, user, fees)
}

#[test]
fn recycle_returns_collateral_to_treasury() {
    let (mut h, _user, before) = traded_and_settled(true);
    let meta = h
        .recycle_round(T0)
        .unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));
    println!("recycle CU: {}", meta.compute_units_consumed);

    let after = h.token_balance(&h.treasury_usdc);
    println!(
        "treasury got back {} of {} seeded",
        after - before,
        SEED_USDC
    );
    assert!(after > before);
    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(round.status, strike::STATUS_RECYCLED);
    let pm = pm_accounts(&SOL_FEED, T0);
    // pm-AMM closes the emptied YES/NO accounts back to the treasury.
    assert!(h
        .svm
        .get_account(&ata(&h.treasury, &pm.yes_mint))
        .map_or(true, |a| a.lamports == 0));
    assert!(h
        .svm
        .get_account(&ata(&h.treasury, &pm.no_mint))
        .map_or(true, |a| a.lamports == 0));
}

#[test]
fn winner_can_claim_after_recycle() {
    let (mut h, user, _) = traded_and_settled(true);
    h.recycle_round(T0).unwrap();
    h.claim(&user, T0)
        .unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));
    let paid = h.token_balance(&ata(&solana_signer::Signer::pubkey(&user), &h.usdc_mint));
    println!("winner paid {paid} for a 5 USDC stake");
    assert!(paid > 5_000_000);
}

#[test]
fn loser_round_still_recycles() {
    let (mut h, _user, before) = traded_and_settled(false);
    h.recycle_round(T0).unwrap();
    assert!(h.token_balance(&h.treasury_usdc) > before);
}

#[test]
fn recycle_before_settle_fails() {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    assert_err_code(h.recycle_round(T0), code(StrikeError::NotSettled));
}

#[test]
fn recycle_twice_fails() {
    let (mut h, _user, _) = traded_and_settled(true);
    h.recycle_round(T0).unwrap();
    assert_err_code(h.recycle_round(T0), code(StrikeError::AlreadyRecycled));
}

#[test]
fn untraded_round_settles_and_recycles() {
    let mut h = setup();
    h.with_sol_asset();
    let lamports_before = h.svm.get_balance(&h.treasury).unwrap();
    let usdc_before = h.token_balance(&h.treasury_usdc);
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    h.settle_round(T0, END + 3, STRIKE + 1, -8).unwrap();
    h.recycle_round(T0)
        .unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));

    let sol_cost = lamports_before - h.svm.get_balance(&h.treasury).unwrap();
    let usdc_cost = usdc_before - h.token_balance(&h.treasury_usdc);
    println!("untraded round cost the treasury {sol_cost} lamports and {usdc_cost} raw USDC");
    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(round.status, strike::STATUS_RECYCLED);
    assert!(
        usdc_cost <= 1,
        "no trades: the treasury should get its seed back, lost {usdc_cost}"
    );
}
