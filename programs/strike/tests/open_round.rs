mod common;

use common::*;
use strike::pm_amm::accounts::Market;
use strike::Round;
use strike::{constants::MAX_OPEN_DELAY_SECS, error::StrikeError};

#[test]
fn open_round_creates_market_owned_by_treasury() {
    let mut h = setup();
    h.with_sol_asset();
    let treasury_before = h.token_balance(&h.treasury_usdc);
    let res = h.open_round(T0, T0 + 5, 15_000_000_000);
    let meta = res.unwrap_or_else(|e| panic!("{:#?}", e.meta.logs));
    println!("open_round CU: {}", meta.compute_units_consumed);

    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    let pm = pm_accounts(&SOL_FEED, T0);
    assert_eq!(round.strike_price, 15_000_000_000);
    assert_eq!(round.strike_expo, -8);
    assert_eq!(round.strike_publish_time, T0);
    assert_eq!(round.end_ts, T0 + ROUND_SECS);
    assert_eq!(round.pm_market, pm.market);
    assert_eq!(round.status, strike::STATUS_OPEN);

    let market: Market = h.account(&pm.market);
    assert_eq!(market.authority, h.treasury);
    assert_eq!(market.end_ts, T0 + ROUND_SECS);
    assert!(market.l_zero > 0);
    assert_eq!(
        h.token_balance(&h.treasury_usdc),
        treasury_before - SEED_USDC
    );
}

#[test]
fn open_round_accepts_strike_published_after_t0() {
    let mut h = setup();
    h.with_sol_asset();
    h.set_time(T0 + 30);
    let update = h.write_price_update(SOL_FEED, 15_000_000_000, -8, T0 + 2, T0 - 1, true);
    let (keeper, _) = h.new_user(0);
    let ix = h.open_round_ix(
        &solana_signer::Signer::pubkey(&keeper),
        SOL_FEED,
        T0,
        update,
    );
    h.send(&[compute_budget_ix(1_400_000), ix], &[&keeper])
        .unwrap();
    let round: Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(round.strike_publish_time, T0 + 2);
}

#[test]
fn open_round_rejects_unaligned_t0() {
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        h.open_round(T0 + 60, T0 + 120, 1),
        code(StrikeError::UnalignedT0),
    );
}

#[test]
fn open_round_rejects_future_t0() {
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        h.open_round(T0, T0 - 1, 1),
        code(StrikeError::RoundNotStarted),
    );
}

#[test]
fn open_round_accepts_open_at_delay_cap() {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + MAX_OPEN_DELAY_SECS, 1).unwrap();
}

#[test]
fn open_round_rejects_open_after_delay_cap() {
    // A late open would seed a 50% market after the price has already moved away from the strike.
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        h.open_round(T0, T0 + MAX_OPEN_DELAY_SECS + 1, 1),
        code(StrikeError::OpenWindowClosed),
    );
    assert_err_code(
        h.open_round(T0, T0 + ROUND_SECS - 299, 1),
        code(StrikeError::OpenWindowClosed),
    );
}

#[test]
fn open_round_rejects_paused_asset() {
    let mut h = setup();
    h.with_sol_asset();
    let admin = h.admin.insecure_clone();
    let ix = h.set_asset_active_ix(&solana_signer::Signer::pubkey(&admin), SOL_FEED, false);
    h.send(&[ix], &[&admin]).unwrap();
    assert_err_code(h.open_round(T0, T0 + 5, 1), code(StrikeError::AssetPaused));
}

#[test]
fn open_round_rejects_stale_strike() {
    let mut h = setup();
    h.with_sol_asset();
    h.set_time(T0 + 30);
    // Published after t0 but not the first update after t0.
    let update = h.write_price_update(SOL_FEED, 1, -8, T0 + 10, T0 + 5, true);
    let (keeper, _) = h.new_user(0);
    let ix = h.open_round_ix(
        &solana_signer::Signer::pubkey(&keeper),
        SOL_FEED,
        T0,
        update,
    );
    assert_err_code(
        h.send(&[compute_budget_ix(1_400_000), ix], &[&keeper]),
        code(StrikeError::PriceNotFirst),
    );
}

#[test]
fn open_round_twice_fails() {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, 1).unwrap();
    assert!(h.open_round(T0, T0 + 6, 1).is_err());
}

#[test]
fn open_round_survives_a_squatted_market_id() {
    // pm-AMM market addresses depend only on the market id, so anyone can create the market a
    // round would use before the round opens. The opener's salt moves the round to a fresh id.
    let mut h = setup();
    h.with_sol_asset();
    h.set_time(T0 + 5);
    let (mallory, _) = h.new_user(0);
    let squatted = pm_accounts_salted(&SOL_FEED, T0, 7);
    let ix = anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        PM_AMM_ID,
        &anchor_lang::InstructionData::data(&strike::pm_amm::client::args::InitializeMarket {
            market_id: strike::oracle::market_id_for(&SOL_FEED, T0, 7),
            end_ts: T0 + ROUND_SECS,
            name: "squat".to_string(),
            initial_price_bps: 5000,
        }),
        anchor_lang::ToAccountMetas::to_account_metas(
            &strike::pm_amm::client::accounts::InitializeMarket {
                authority: solana_signer::Signer::pubkey(&mallory),
                market: squatted.market,
                collateral_mint: h.usdc_mint,
                yes_mint: squatted.yes_mint,
                no_mint: squatted.no_mint,
                vault: squatted.vault,
                yes_metadata: squatted.yes_metadata,
                no_metadata: squatted.no_metadata,
                token_metadata_program: METAPLEX_ID,
                system_program: anchor_lang::solana_program::system_program::ID,
                token_program: anchor_spl::token::ID,
                rent: anchor_lang::pubkey!("SysvarRent111111111111111111111111111111111"),
            },
            None,
        ),
    );
    h.send(&[compute_budget_ix(1_400_000), ix], &[&mallory])
        .unwrap();

    let (keeper, _) = h.new_user(0);
    let update = h.write_price_update(SOL_FEED, 15_000_000_000, -8, T0, T0 - 1, true);
    let payer = solana_signer::Signer::pubkey(&keeper);
    let blocked = h.open_round_ix_salted(&payer, SOL_FEED, T0, update, 7);
    assert!(h
        .send(&[compute_budget_ix(1_400_000), blocked], &[&keeper])
        .is_err());

    let fresh = h.open_round_ix_salted(&payer, SOL_FEED, T0, update, 8);
    h.send(&[compute_budget_ix(1_400_000), fresh], &[&keeper])
        .unwrap();
    let round: strike::Round = h.account(&round_pda(&SOL_FEED, T0));
    assert_eq!(round.pm_market, pm_accounts_salted(&SOL_FEED, T0, 8).market);
    assert_eq!(
        round.market_id,
        strike::oracle::market_id_for(&SOL_FEED, T0, 8)
    );
}

fn open_with_spot(
    h: &mut Harness,
    spot: i64,
    spot_publish: i64,
    now: i64,
) -> litesvm::types::TransactionResult {
    h.set_time(now);
    let strike = h.write_price_update(SOL_FEED, 15_000_000_000, -8, T0, T0 - 1, true);
    let spot = h.write_price_update(SOL_FEED, spot, -8, spot_publish, spot_publish - 1, true);
    let (keeper, _) = h.new_user(0);
    let mut ix = h.open_round_ix(
        &solana_signer::Signer::pubkey(&keeper),
        SOL_FEED,
        T0,
        strike,
    );
    // spot_update follows price_update and short_series; None is encoded as the program id.
    let slot = ix.accounts.iter().position(|a| a.pubkey == strike).unwrap() + 2;
    assert_eq!(ix.accounts[slot].pubkey, strike::id());
    ix.accounts[slot].pubkey = spot;
    h.send(&[compute_budget_ix(1_400_000), ix], &[&keeper])
}

#[test]
fn open_round_prices_the_pool_from_a_fresh_spot() {
    // Price is 0.2% above the strike 60 s into the hour: Up opens well above 50%.
    let mut h = setup();
    h.with_sol_asset();
    let res = open_with_spot(&mut h, 15_030_000_000, T0 + 55, T0 + 60);
    let meta = res.unwrap();
    println!(
        "open_round at fair price CU: {}",
        meta.compute_units_consumed
    );
    let market: Market = h.account(&pm_accounts(&SOL_FEED, T0).market);
    // More NO than YES in the pool means YES (Up) is the dearer side.
    assert!(
        market.reserve_no > market.reserve_yes,
        "yes {} no {}",
        market.reserve_yes,
        market.reserve_no
    );
}

#[test]
fn open_round_rejects_a_stale_spot() {
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        open_with_spot(&mut h, 15_030_000_000, T0 + 10, T0 + 60),
        code(StrikeError::SpotTooOld),
    );
}
