//! Hourly volatility rounds: YES pays if the close is more than 0.40% from the strike, either way.
mod common;
use anchor_lang::prelude::Pubkey;
use anchor_lang::{InstructionData, ToAccountMetas};
use common::*;
use solana_signer::Signer;
use strike::error::StrikeError;

const SALT: u64 = 7;
const STRIKE: i64 = 15_000_000_000; // 150.00000000

fn vol_series_pda() -> Pubkey {
    Pubkey::find_program_address(&[strike::VOL_SEED, &SOL_FEED], &strike::id()).0
}

fn vol_round_pda(t0: i64) -> Pubkey {
    Pubkey::find_program_address(
        &[
            strike::ROUND_SEED,
            &SOL_FEED,
            &t0.to_le_bytes(),
            &[strike::KIND_VOLATILITY],
        ],
        &strike::id(),
    )
    .0
}

fn enable(h: &mut Harness, who: &solana_keypair::Keypair) -> litesvm::types::TransactionResult {
    let ix = anchor_lang::solana_program::instruction::Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::EnableVolRounds {}.data(),
        strike::accounts::EnableVolRounds {
            admin: who.pubkey(),
            config: h.config,
            asset: asset_pda(&SOL_FEED),
            vol_series: vol_series_pda(),
            system_program: anchor_lang::solana_program::system_program::ID,
        }
        .to_account_metas(None),
    );
    h.send(&[ix], &[who])
}

/// Opens the SOL volatility round at `t0`; `with_marker` passes the VolSeries account.
fn open_vol(h: &mut Harness, t0: i64, with_marker: bool) -> litesvm::types::TransactionResult {
    h.set_time(t0 + 5);
    let update = h.write_price_update(SOL_FEED, STRIKE, -8, t0, t0 - 1, true);
    let (keeper, _) = h.new_user(0);
    let mut ix = h.open_round_ix_salted(&keeper.pubkey(), SOL_FEED, t0, update, SALT);
    ix.data = strike::instruction::OpenRound {
        t0,
        salt: SALT,
        round_secs: ROUND_SECS,
        kind: strike::KIND_VOLATILITY,
    }
    .data();
    let directional = round_pda(&SOL_FEED, t0);
    for a in ix.accounts.iter_mut() {
        if a.pubkey == directional {
            a.pubkey = vol_round_pda(t0);
        }
    }
    if with_marker {
        // vol_series is the third optional account, after short_series and spot_update.
        let slot = ix.accounts.iter().position(|a| a.pubkey == update).unwrap() + 3;
        ix.accounts[slot].pubkey = vol_series_pda();
    }
    h.send(&[compute_budget_ix(1_400_000), ix], &[&keeper])
}

/// Settles the volatility round at `t0` with close `price`, under the rule of `kind`.
fn settle_vol(h: &mut Harness, t0: i64, price: i64, kind: u8) -> litesvm::types::TransactionResult {
    let end = t0 + ROUND_SECS;
    h.set_time(end + 3);
    let update = h.write_price_update(SOL_FEED, price, -8, end, end - 1, true);
    let round: strike::Round = h.account(&vol_round_pda(t0));
    let (keeper, _) = h.new_user(0);
    let mut ix = h.settle_round_ix(SOL_FEED, t0, update);
    ix.data = strike::instruction::SettleRound { kind }.data();
    let directional = round_pda(&SOL_FEED, t0);
    let directional_market = pm_accounts(&SOL_FEED, t0).market;
    for a in ix.accounts.iter_mut() {
        if a.pubkey == directional {
            a.pubkey = vol_round_pda(t0);
        } else if a.pubkey == directional_market {
            a.pubkey = round.pm_market;
        }
    }
    h.send(&[compute_budget_ix(400_000), ix], &[&keeper])
}

#[test]
fn volatility_rounds_need_the_admins_marker() {
    let mut h = setup();
    h.with_sol_asset();
    assert_err_code(
        open_vol(&mut h, T0, false),
        code(StrikeError::KindNotAllowed),
    );
    let (mallory, _) = h.new_user(0);
    assert!(enable(&mut h, &mallory).is_err());
}

#[test]
fn a_move_past_the_band_either_way_pays_yes() {
    for (close, outcome) in [
        (15_060_000_000, strike::OUTCOME_DOWN), // +0.40% exactly: not beyond
        (15_061_000_000, strike::OUTCOME_UP),   // +0.4067%
        (14_930_000_000, strike::OUTCOME_UP),   // -0.4667%
        (14_990_000_000, strike::OUTCOME_DOWN), // -0.0667%
    ] {
        let mut h = setup();
        h.with_sol_asset();
        let admin = h.admin.insecure_clone();
        enable(&mut h, &admin).unwrap();
        h.open_round(T0, T0 + 4, STRIKE).unwrap();
        open_vol(&mut h, T0, true).unwrap();

        let vol: strike::Round = h.account(&vol_round_pda(T0));
        let directional: strike::Round = h.account(&round_pda(&SOL_FEED, T0));
        assert_ne!(vol.pm_market, directional.pm_market);

        settle_vol(&mut h, T0, close, strike::KIND_VOLATILITY).unwrap();
        let vol: strike::Round = h.account(&vol_round_pda(T0));
        assert_eq!(vol.outcome, outcome, "close {close}");
    }
}

#[test]
fn a_volatility_round_cannot_be_settled_as_directional() {
    let mut h = setup();
    h.with_sol_asset();
    let admin = h.admin.insecure_clone();
    enable(&mut h, &admin).unwrap();
    open_vol(&mut h, T0, true).unwrap();
    // +0.1%: directional would say UP, the band says NO. The kind is part of the address.
    let res = settle_vol(&mut h, T0, 15_015_000_000, strike::KIND_DIRECTION);
    assert_err_code(res, anchor_lang::error::ErrorCode::ConstraintSeeds as u32);
    settle_vol(&mut h, T0, 15_015_000_000, strike::KIND_VOLATILITY).unwrap();
    let vol: strike::Round = h.account(&vol_round_pda(T0));
    assert_eq!(vol.outcome, strike::OUTCOME_DOWN);
}
