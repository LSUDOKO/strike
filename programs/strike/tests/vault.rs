//! The house vault: deposit USDC into the treasury for shares, priced at net asset value.
mod common;
use common::*;
use solana_signer::Signer;
use strike::error::StrikeError;

const PRICE: i64 = 15_000_000_000;

fn shares_of(h: &Harness, who: &anchor_lang::prelude::Pubkey) -> u64 {
    h.token_balance(&ata(who, &share_mint_pda()))
}

#[test]
fn opening_the_vault_gives_the_admin_the_treasury_and_locks_withdraw_treasury() {
    let mut h = setup();
    h.with_sol_asset();
    let admin = h.admin.insecure_clone();
    assert_eq!(
        shares_of(&h, &admin.pubkey()),
        h.token_balance(&h.treasury_usdc)
    );
    let v = h.vault();
    assert_eq!(v.deployed, 0);
    assert_eq!(v.share_mint, share_mint_pda());

    let (_, dest) = h.new_user(0);
    let ix = h.withdraw_treasury_ix(&admin.pubkey(), &dest, 1);
    assert_err_code(h.send(&[ix], &[&admin]), code(StrikeError::VaultOpen));
    // The admin cannot open it twice.
    let ix = h.init_vault_ix(&admin.pubkey());
    assert!(h.send(&[ix], &[&admin]).is_err());
}

#[test]
fn only_the_admin_opens_the_vault() {
    let mut h = setup();
    h.init_config();
    let (stranger, _) = h.new_user(0);
    let ix = h.init_vault_ix(&stranger.pubkey());
    assert_err_code(h.send(&[ix], &[&stranger]), code(StrikeError::Unauthorized));
}

#[test]
fn deposits_and_withdrawals_are_priced_at_net_asset_value() {
    let mut h = setup();
    h.with_sol_asset();
    let nav0 = h.token_balance(&h.treasury_usdc);

    // A running round's seed still counts at cost.
    h.open_round(T0, T0 + 5, PRICE).unwrap();
    assert_eq!(h.vault().deployed, SEED_USDC);
    assert_eq!(h.token_balance(&h.treasury_usdc) + h.vault().deployed, nav0);

    let (alice, alice_usdc) = h.new_user(1_000_000_000);
    let ixs = h.vault_ixs(&alice.pubkey(), 1_000_000_000, true);
    h.send(&ixs, &[&alice]).unwrap();
    // NAV per share is exactly 1 here, so 1,000 USDC buys 1,000 shares.
    assert_eq!(shares_of(&h, &alice.pubkey()), 1_000_000_000);
    assert_eq!(h.token_balance(&alice_usdc), 0);

    // Fees from a trade raise the value of every share.
    let (bob, _) = h.new_user(100_000_000);
    h.buy(&bob, T0, true, 100_000_000).unwrap();
    h.settle_round(T0, T0 + ROUND_SECS + 3, PRICE + 1, -8)
        .unwrap();
    h.recycle_round(T0).unwrap();
    assert_eq!(h.vault().deployed, 0);

    let ixs = h.vault_ixs(&alice.pubkey(), 1_000_000_000, false);
    h.send(&ixs, &[&alice]).unwrap();
    assert_eq!(shares_of(&h, &alice.pubkey()), 0);
    let back = h.token_balance(&alice_usdc);
    let supply_after_admin = shares_of(&h, &h.admin.pubkey());
    let nav_after = h.token_balance(&h.treasury_usdc);
    // Alice and the admin hold the same value per share after she leaves, to rounding.
    let alice_per_share = back as f64 / 1e9;
    let admin_per_share = nav_after as f64 / supply_after_admin as f64;
    assert!(
        (alice_per_share - admin_per_share).abs() < 1e-6,
        "{alice_per_share} vs {admin_per_share}"
    );
}

#[test]
fn withdrawals_are_capped_by_idle_usdc() {
    let mut h = setup();
    h.with_sol_asset();
    h.open_round(T0, T0 + 5, PRICE).unwrap();
    let admin = h.admin.insecure_clone();
    h.send(
        &[create_ata_idempotent_ix(
            &admin.pubkey(),
            &admin.pubkey(),
            &h.usdc_mint,
        )],
        &[&admin],
    )
    .unwrap();
    // Every share is worth the idle USDC plus the running seed: more than the treasury holds.
    let all = shares_of(&h, &admin.pubkey());
    let ixs = h.vault_ixs(&admin.pubkey(), all, false);
    assert_err_code(h.send(&ixs, &[&admin]), code(StrikeError::VaultIlliquid));
}

#[test]
fn nobody_withdraws_shares_they_do_not_hold_and_zero_is_refused() {
    let mut h = setup();
    h.with_sol_asset();
    let (eve, _) = h.new_user(10);
    let ixs = h.vault_ixs(&eve.pubkey(), 1_000, false);
    assert!(h.send(&ixs, &[&eve]).is_err());
    let ixs = h.vault_ixs(&eve.pubkey(), 0, true);
    assert_err_code(h.send(&ixs, &[&eve]), code(StrikeError::VaultAmount));
}

#[test]
fn rounds_from_before_the_vault_are_left_out_on_both_ends() {
    let mut h = setup();
    h.init_config();
    let admin = h.admin.insecure_clone();
    let ix = h.add_asset_ix(&admin.pubkey(), SOL_FEED, "SOL");
    h.send(&[ix], &[&admin]).unwrap();
    // Open the vault after T0 but before the T0 round opens: that round is still left out.
    h.set_time(T0 + 2);
    let ix = h.init_vault_ix(&admin.pubkey());
    h.send(&[ix], &[&admin]).unwrap();
    h.open_round(T0, T0 + 5, PRICE).unwrap();
    assert_eq!(h.vault().deployed, 0);
    h.settle_round(T0, T0 + ROUND_SECS + 3, PRICE, -8).unwrap();
    h.recycle_round(T0).unwrap();
    assert_eq!(h.vault().deployed, 0);
}
