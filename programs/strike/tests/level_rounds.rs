//! Level rounds: anyone opens a market on "close above spot * (1 + offset)" at an hour boundary up to
//! a day ahead; the program alone settles it from Pyth.
mod common;
use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::{instruction::Instruction, system_program};
use anchor_lang::{InstructionData, ToAccountMetas};
use common::*;
use solana_signer::Signer;
use strike::error::StrikeError;

const SPOT: i64 = 15_000_000_000; // 150.00000000
const END: i64 = T0 + ROUND_SECS; // 18:00
const SALT: u64 = 3;

fn level_pda(end_ts: i64, offset: i16) -> Pubkey {
    Pubkey::find_program_address(
        &[
            strike::LEVEL_SEED,
            &SOL_FEED,
            &end_ts.to_le_bytes(),
            &offset.to_le_bytes(),
        ],
        &strike::id(),
    )
    .0
}

fn level_pm(end_ts: i64, offset: i16) -> PmAccounts {
    let id = strike::oracle::level_market_id_for(&SOL_FEED, end_ts, offset, SALT);
    let pda = |seeds: &[&[u8]], program: &Pubkey| Pubkey::find_program_address(seeds, program).0;
    let market = pda(&[b"market", &id.to_le_bytes()], &PM_AMM_ID);
    let yes_mint = pda(&[b"yes_mint", market.as_ref()], &PM_AMM_ID);
    let no_mint = pda(&[b"no_mint", market.as_ref()], &PM_AMM_ID);
    PmAccounts {
        market,
        yes_mint,
        no_mint,
        vault: pda(&[b"vault", market.as_ref()], &PM_AMM_ID),
        yes_metadata: pda(
            &[b"metadata", METAPLEX_ID.as_ref(), yes_mint.as_ref()],
            &METAPLEX_ID,
        ),
        no_metadata: pda(
            &[b"metadata", METAPLEX_ID.as_ref(), no_mint.as_ref()],
            &METAPLEX_ID,
        ),
        lp_position: pda(
            &[b"lp", market.as_ref(), treasury_pda().as_ref()],
            &PM_AMM_ID,
        ),
    }
}

fn open_ix(h: &Harness, payer: &Pubkey, spot: Pubkey, end_ts: i64, offset: i16) -> Instruction {
    let pm = level_pm(end_ts, offset);
    Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::OpenLevelRound {
            end_ts,
            offset_bps: offset,
            salt: SALT,
        }
        .data(),
        strike::accounts::OpenLevelRound {
            payer: *payer,
            config: h.config,
            asset: asset_pda(&SOL_FEED),
            level_round: level_pda(end_ts, offset),
            spot_update: spot,
            treasury: h.treasury,
            treasury_usdc: h.treasury_usdc,
            collateral_mint: h.usdc_mint,
            pm_market: pm.market,
            yes_mint: pm.yes_mint,
            no_mint: pm.no_mint,
            pm_vault: pm.vault,
            yes_metadata: pm.yes_metadata,
            no_metadata: pm.no_metadata,
            lp_position: pm.lp_position,
            pm_amm_program: PM_AMM_ID,
            token_metadata_program: METAPLEX_ID,
            token_program: anchor_spl::token::ID,
            system_program: system_program::ID,
            rent: anchor_lang::pubkey!("SysvarRent111111111111111111111111111111111"),
            vault: vault_pda(),
        }
        .to_account_metas(None),
    )
}

/// Opens the SOL level round ending at `end_ts` at time `now`, with a spot price published at `now - 2`.
fn open(
    h: &mut Harness,
    now: i64,
    end_ts: i64,
    offset: i16,
) -> (litesvm::types::TransactionResult, solana_keypair::Keypair) {
    h.set_time(now);
    let spot = h.write_price_update(SOL_FEED, SPOT, -8, now - 2, now - 3, true);
    let (opener, _) = h.new_user(0);
    let ix = open_ix(h, &opener.pubkey(), spot, end_ts, offset);
    let res = h.send(&[compute_budget_ix(1_400_000), ix], &[&opener]);
    (res, opener)
}

fn settle(
    h: &mut Harness,
    end_ts: i64,
    offset: i16,
    close: i64,
) -> litesvm::types::TransactionResult {
    h.set_time(end_ts + 3);
    let update = h.write_price_update(SOL_FEED, close, -8, end_ts, end_ts - 1, true);
    let (keeper, _) = h.new_user(0);
    let ix = Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::SettleLevelRound {}.data(),
        strike::accounts::SettleLevelRound {
            config: h.config,
            level_round: level_pda(end_ts, offset),
            price_update: update,
            treasury: h.treasury,
            pm_market: level_pm(end_ts, offset).market,
            pm_amm_program: PM_AMM_ID,
        }
        .to_account_metas(None),
    );
    h.send(&[compute_budget_ix(400_000), ix], &[&keeper])
}

fn recycle(h: &mut Harness, end_ts: i64, offset: i16) -> litesvm::types::TransactionResult {
    let (keeper, _) = h.new_user(0);
    let payer = keeper.pubkey();
    let pm = level_pm(end_ts, offset);
    let ixs = vec![
        compute_budget_ix(400_000),
        create_ata_idempotent_ix(&payer, &h.treasury, &pm.yes_mint),
        create_ata_idempotent_ix(&payer, &h.treasury, &pm.no_mint),
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::RecycleLevelRound {}.data(),
            strike::accounts::RecycleLevelRound {
                config: h.config,
                level_round: level_pda(end_ts, offset),
                treasury: h.treasury,
                treasury_usdc: h.treasury_usdc,
                treasury_yes: ata(&h.treasury, &pm.yes_mint),
                treasury_no: ata(&h.treasury, &pm.no_mint),
                pm_market: pm.market,
                collateral_mint: h.usdc_mint,
                yes_mint: pm.yes_mint,
                no_mint: pm.no_mint,
                pm_vault: pm.vault,
                lp_position: pm.lp_position,
                pm_amm_program: PM_AMM_ID,
                token_program: anchor_spl::token::ID,
                vault: vault_pda(),
            }
            .to_account_metas(None),
        ),
    ];
    h.send(&ixs, &[&keeper])
}

#[test]
fn anyone_opens_a_level_round_at_its_fair_price_and_repays_the_rent() {
    let mut h = setup();
    h.with_sol_asset();
    let treasury_sol = h.svm.get_balance(&h.treasury).unwrap();
    let (res, opener) = open(&mut h, T0 + 600, END, -50);
    res.unwrap();

    let r: strike::LevelRound = h.account(&level_pda(END, -50));
    assert_eq!(r.strike_price, 14_925_000_000);
    assert_eq!(r.strike_expo, -8);
    assert_eq!(r.offset_bps, -50);
    assert_eq!(r.end_ts, END);
    assert_eq!(r.opener, opener.pubkey());
    assert_eq!(r.status, strike::STATUS_OPEN);
    // The treasury paid pm-AMM's rent and got exactly that back.
    assert_eq!(h.svm.get_balance(&h.treasury).unwrap(), treasury_sol);
}

#[test]
fn level_rounds_reject_bad_levels_and_ends() {
    let mut h = setup();
    h.with_sol_asset();
    let now = T0 + 600;
    assert_err_code(open(&mut h, now, END, 0).0, code(StrikeError::InvalidLevel));
    assert_err_code(
        open(&mut h, now, END, -30).0,
        code(StrikeError::InvalidLevel),
    );
    assert_err_code(
        open(&mut h, now, END, -2_025).0,
        code(StrikeError::InvalidLevel),
    );
    // Not on an hour boundary, too soon, too far.
    assert_err_code(
        open(&mut h, now, END + 900, -50).0,
        code(StrikeError::InvalidLevelEnd),
    );
    assert_err_code(
        open(&mut h, END - 200, END, -50).0,
        code(StrikeError::InvalidLevelEnd),
    );
    assert_err_code(
        open(&mut h, now, T0 + 86_400 + 3_600, -50).0,
        code(StrikeError::InvalidLevelEnd),
    );
    // 2% away within 50 minutes is far outside the band the pool can open at.
    assert_err_code(
        open(&mut h, now, END, -200).0,
        code(StrikeError::LevelOutOfBand),
    );
    // The same level a day out is fine.
    open(&mut h, now, T0 + 86_400, -200).0.unwrap();
}

#[test]
fn level_rounds_need_a_fresh_full_spot() {
    let mut h = setup();
    h.with_sol_asset();
    let now = T0 + 600;
    h.set_time(now);
    let stale = h.write_price_update(SOL_FEED, SPOT, -8, now - 60, now - 61, true);
    let (opener, _) = h.new_user(0);
    let ix = open_ix(&h, &opener.pubkey(), stale, END, -50);
    assert_err_code(
        h.send(&[compute_budget_ix(1_400_000), ix], &[&opener]),
        code(StrikeError::SpotTooOld),
    );
    let partial = h.write_price_update(SOL_FEED, SPOT, -8, now - 1, now - 2, false);
    let ix = open_ix(&h, &opener.pubkey(), partial, END, -50);
    assert_err_code(
        h.send(&[compute_budget_ix(1_400_000), ix], &[&opener]),
        code(StrikeError::NotFullyVerified),
    );
}

#[test]
fn level_rounds_leave_the_treasury_a_reserve() {
    let mut h = setup();
    h.with_sol_asset();
    // The admin, who holds every share, withdraws down to just under the reserve.
    let admin = h.admin.insecure_clone();
    let ixs = vec![create_ata_idempotent_ix(
        &admin.pubkey(),
        &admin.pubkey(),
        &h.usdc_mint,
    )];
    h.send(&ixs, &[&admin]).unwrap();
    let keep = SEED_USDC * (strike::LEVEL_RESERVE_SEEDS + 1) - 1;
    let amount = h.token_balance(&h.treasury_usdc) - keep;
    let ixs = h.vault_ixs(&admin.pubkey(), amount, false);
    h.send(&ixs, &[&admin]).unwrap();
    assert_err_code(
        open(&mut h, T0 + 600, END, -50).0,
        code(StrikeError::TreasuryReserve),
    );
}

#[test]
fn a_level_round_settles_on_the_level_and_recycles() {
    let mut h = setup();
    h.with_sol_asset();
    open(&mut h, T0 + 600, END, -50).0.unwrap();
    // Too early to settle.
    h.set_time(END - 10);
    let early = h.write_price_update(SOL_FEED, SPOT, -8, END - 10, END - 11, true);
    let (keeper, _) = h.new_user(0);
    let ix = Instruction::new_with_bytes(
        strike::id(),
        &strike::instruction::SettleLevelRound {}.data(),
        strike::accounts::SettleLevelRound {
            config: h.config,
            level_round: level_pda(END, -50),
            price_update: early,
            treasury: h.treasury,
            pm_market: level_pm(END, -50).market,
            pm_amm_program: PM_AMM_ID,
        }
        .to_account_metas(None),
    );
    assert_err_code(h.send(&[ix], &[&keeper]), code(StrikeError::RoundNotEnded));
    assert_err_code(recycle(&mut h, END, -50), code(StrikeError::NotSettled));

    // Exactly on the level pays NO (Down).
    settle(&mut h, END, -50, 14_925_000_000).unwrap();
    let r: strike::LevelRound = h.account(&level_pda(END, -50));
    assert_eq!(r.outcome, strike::OUTCOME_DOWN);
    assert_eq!(r.status, strike::STATUS_SETTLED);
    assert_err_code(
        settle(&mut h, END, -50, SPOT),
        code(StrikeError::AlreadySettled),
    );

    let before = h.token_balance(&h.treasury_usdc);
    recycle(&mut h, END, -50).unwrap();
    assert!(h.token_balance(&h.treasury_usdc) > before);
    let r: strike::LevelRound = h.account(&level_pda(END, -50));
    assert_eq!(r.status, strike::STATUS_RECYCLED);
    assert_err_code(
        recycle(&mut h, END, -50),
        code(StrikeError::AlreadyRecycled),
    );
}

#[test]
fn a_close_above_the_level_pays_yes() {
    let mut h = setup();
    h.with_sol_asset();
    open(&mut h, T0 + 600, END, 25).0.unwrap();
    settle(&mut h, END, 25, 15_037_500_001).unwrap();
    let r: strike::LevelRound = h.account(&level_pda(END, 25));
    assert_eq!(r.outcome, strike::OUTCOME_UP);
}
