mod common;

use common::*;
use solana_signer::Signer;
use strike::{Asset, Config};

const SOL_FEED: [u8; 32] = [0xef; 32];
const UNAUTHORIZED: u32 = 6000;
const INVALID_ROUND_SECS: u32 = 6001;

#[test]
fn init_config_sets_admin_and_values() {
    let mut h = setup();
    h.init_config();
    let config: Config = h.account(&h.config);
    assert_eq!(config.admin, h.admin.pubkey());
    assert_eq!(config.collateral_mint, h.usdc_mint);
    assert_eq!(config.seed_usdc, 50_000_000);
    assert_eq!(config.round_secs, 3600);
}

#[test]
fn init_config_rejects_short_rounds() {
    let mut h = setup();
    let admin = h.admin.insecure_clone();
    let ix = h.init_config_ix(&admin.pubkey(), SEED_USDC, 599);
    assert_err_code(h.send(&[ix], &[&admin]), INVALID_ROUND_SECS);
}

#[test]
fn non_admin_cannot_update_config() {
    let mut h = setup();
    h.init_config();
    let (mallory, _) = h.new_user(0);
    let ix = h.update_config_ix(&mallory.pubkey(), 1);
    assert_err_code(h.send(&[ix], &[&mallory]), UNAUTHORIZED);
}

#[test]
fn admin_updates_seed() {
    let mut h = setup();
    h.init_config();
    let admin = h.admin.insecure_clone();
    let ix = h.update_config_ix(&admin.pubkey(), 25_000_000);
    h.send(&[ix], &[&admin]).unwrap();
    let config: Config = h.account(&h.config);
    assert_eq!(config.seed_usdc, 25_000_000);
}

#[test]
fn add_asset_then_pause() {
    let mut h = setup();
    h.init_config();
    let admin = h.admin.insecure_clone();
    let ix = h.add_asset_ix(&admin.pubkey(), SOL_FEED, "SOL");
    h.send(&[ix], &[&admin]).unwrap();
    let asset: Asset = h.account(&asset_pda(&SOL_FEED));
    assert!(asset.active);
    assert_eq!(&asset.symbol[..3], b"SOL");

    let ix = h.set_asset_active_ix(&admin.pubkey(), SOL_FEED, false);
    h.send(&[ix], &[&admin]).unwrap();
    let asset: Asset = h.account(&asset_pda(&SOL_FEED));
    assert!(!asset.active);
}

#[test]
fn non_admin_cannot_add_asset() {
    let mut h = setup();
    h.init_config();
    let (mallory, _) = h.new_user(0);
    let ix = h.add_asset_ix(&mallory.pubkey(), SOL_FEED, "SOL");
    assert_err_code(h.send(&[ix], &[&mallory]), UNAUTHORIZED);
}

#[test]
fn withdraw_treasury_moves_usdc() {
    let mut h = setup();
    h.init_config();
    let admin = h.admin.insecure_clone();
    let (_, admin_usdc) = h.new_user(0);
    let before = h.token_balance(&h.treasury_usdc);
    let ix = h.withdraw_treasury_ix(&admin.pubkey(), &admin_usdc, 10_000_000);
    h.send(&[ix], &[&admin]).unwrap();
    assert_eq!(h.token_balance(&admin_usdc), 10_000_000);
    assert_eq!(h.token_balance(&h.treasury_usdc), before - 10_000_000);
}

#[test]
fn non_admin_cannot_withdraw_treasury() {
    let mut h = setup();
    h.init_config();
    let (mallory, mallory_usdc) = h.new_user(0);
    let ix = h.withdraw_treasury_ix(&mallory.pubkey(), &mallory_usdc, 1);
    assert_err_code(h.send(&[ix], &[&mallory]), UNAUTHORIZED);
}
