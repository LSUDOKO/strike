mod common;

use common::*;
use solana_signer::Signer;
use strike::error::StrikeError;
use strike::pm_amm::accounts::Market;
use strike::Round;

const STRIKE: i64 = 15_000_000_000; // $150.00000000
const END: i64 = T0 + ROUND_SECS;

fn opened() -> Harness {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, STRIKE).unwrap();
    h
}

fn settled_side(h: &Harness) -> (u8, u8) {
    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    let market: Market = h.account(&pm_accounts(&SOL_FEED, T0).market);
    assert!(market.resolved);
    assert_eq!(round.status, strike::STATUS_SETTLED);
    (round.outcome, market.winning_side)
}

#[test]
fn settle_up_when_price_rises() {
    let mut h = opened();
    h.settle_round(T0, END + 3, STRIKE + 1, -8)
        .unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));
    assert_eq!(settled_side(&h), (strike::OUTCOME_UP, 1));
}

#[test]
fn settle_down_when_price_falls() {
    let mut h = opened();
    h.settle_round(T0, END + 3, STRIKE - 1, -8).unwrap();
    assert_eq!(settled_side(&h), (strike::OUTCOME_DOWN, 2));
}

#[test]
fn tie_settles_down() {
    let mut h = opened();
    h.settle_round(T0, END + 3, STRIKE, -8).unwrap();
    assert_eq!(settled_side(&h), (strike::OUTCOME_DOWN, 2));
}

#[test]
fn settle_normalises_exponents() {
    let mut h = opened();
    // 1500000000001 * 10^-10 = 150.00000000010 > 150.00000000
    h.settle_round(T0, END + 3, STRIKE * 100 + 1, -10).unwrap();
    assert_eq!(settled_side(&h).0, strike::OUTCOME_UP);
    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(
        (
            round.settle_price,
            round.settle_expo,
            round.settle_publish_time
        ),
        (STRIKE * 100 + 1, -10, END)
    );
}

#[test]
fn settle_before_end_fails() {
    let mut h = opened();
    assert_err_code(
        h.settle_round(T0, END - 1, STRIKE + 1, -8),
        code(StrikeError::RoundNotEnded),
    );
}

#[test]
fn settle_with_not_first_update_fails() {
    let mut h = opened();
    h.set_time(END + 30);
    let update = h.write_price_update(SOL_FEED, STRIKE + 1, -8, END + 10, END + 2, true);
    let (keeper, _) = h.new_user(0);
    let ix = h.settle_round_ix(SOL_FEED, T0, update);
    assert_err_code(h.send(&[ix], &[&keeper]), code(StrikeError::PriceNotFirst));
}

#[test]
fn settle_with_wrong_feed_fails() {
    let mut h = opened();
    h.set_time(END + 3);
    let update = h.write_price_update([1; 32], STRIKE + 1, -8, END, END - 1, true);
    let (keeper, _) = h.new_user(0);
    let ix = h.settle_round_ix(SOL_FEED, T0, update);
    assert_err_code(h.send(&[ix], &[&keeper]), code(StrikeError::WrongFeed));
}

#[test]
fn settle_twice_fails() {
    let mut h = opened();
    h.settle_round(T0, END + 3, STRIKE + 1, -8).unwrap();
    assert_err_code(
        h.settle_round(T0, END + 4, STRIKE - 1, -8),
        code(StrikeError::AlreadySettled),
    );
}

#[test]
fn anyone_can_settle_but_not_resolve_directly() {
    // A random wallet cannot resolve the pm-AMM market itself: only the treasury PDA can.
    let mut h = opened();
    h.set_time(END + 3);
    let (mallory, _) = h.new_user(0);
    let ix = anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        PM_AMM_ID,
        &anchor_lang::InstructionData::data(&strike::pm_amm::client::args::ResolveMarket {
            winning_side: strike::pm_amm::types::Side::Yes,
        }),
        anchor_lang::ToAccountMetas::to_account_metas(
            &strike::pm_amm::client::accounts::ResolveMarket {
                signer: mallory.pubkey(),
                market: pm_accounts(&SOL_FEED, T0).market,
            },
            None,
        ),
    );
    assert!(h.send(&[ix], &[&mallory]).is_err());
    let market: Market = h.account(&pm_accounts(&SOL_FEED, T0).market);
    assert!(!market.resolved);
}

#[test]
fn settle_rejects_a_price_update_not_owned_by_pyth() {
    // Anyone can write an account that looks like a PriceUpdateV2. Only the Pyth receiver's count.
    let mut h = opened();
    h.set_time(END + 3);
    let forged = h.write_price_update(SOL_FEED, STRIKE * 2, -8, END, END - 1, true);
    let mut account = h.svm.get_account(&forged).unwrap();
    account.owner = anchor_lang::prelude::Pubkey::new_unique();
    h.svm.set_account(forged, account).unwrap();
    let (mallory, _) = h.new_user(0);
    let ix = h.settle_round_ix(SOL_FEED, T0, forged);
    // 3007 is Anchor's AccountOwnedByWrongProgram.
    assert_err_code(h.send(&[ix], &[&mallory]), 3007);
    let round: strike::Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(round.status, strike::STATUS_OPEN);
}
