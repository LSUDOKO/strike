//! LiteSVM harness shared by the integration tests.
#![allow(dead_code)]

use anchor_lang::{
    prelude::Pubkey,
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use anchor_spl::associated_token::{self, get_associated_token_address};
use litesvm::{types::TransactionResult, LiteSVM};
use litesvm_token::{CreateAssociatedTokenAccount, CreateMint, MintTo};
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

pub const PM_AMM_ID: Pubkey = strike::pm_amm::ID;
pub const METAPLEX_ID: Pubkey = anchor_lang::pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
pub const SEED_USDC: u64 = 50_000_000;
pub const ROUND_SECS: i64 = 3600;

pub struct Harness {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub usdc_mint: Pubkey,
    pub config: Pubkey,
    pub treasury: Pubkey,
    pub treasury_usdc: Pubkey,
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[strike::CONFIG_SEED], &strike::id()).0
}

pub fn treasury_pda() -> Pubkey {
    Pubkey::find_program_address(&[strike::TREASURY_SEED], &strike::id()).0
}

pub fn vault_pda() -> Pubkey {
    Pubkey::find_program_address(&[strike::VAULT_SEED], &strike::id()).0
}

pub fn share_mint_pda() -> Pubkey {
    Pubkey::find_program_address(&[strike::VAULT_SHARES_SEED], &strike::id()).0
}

pub fn asset_pda(feed_id: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[strike::ASSET_SEED, feed_id], &strike::id()).0
}

/// A fresh SVM with Strike, pm-AMM and Metaplex loaded, a 6-dp USDC mint and a funded admin.
/// Config is not initialised: call `init_config` for that.
pub fn setup() -> Harness {
    let mut svm = LiteSVM::new();
    svm.add_program(
        strike::id(),
        include_bytes!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../target/deploy/strike.so"
        )),
    )
    .unwrap();
    svm.add_program(PM_AMM_ID, include_bytes!("../fixtures/pm_amm.so"))
        .unwrap();
    svm.add_program(
        METAPLEX_ID,
        include_bytes!("../fixtures/mpl_token_metadata.so"),
    )
    .unwrap();

    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
    let usdc_mint = CreateMint::new(&mut svm, &admin)
        .decimals(6)
        .send()
        .unwrap();
    let treasury = treasury_pda();

    Harness {
        svm,
        treasury_usdc: get_associated_token_address(&treasury, &usdc_mint),
        admin,
        usdc_mint,
        config: config_pda(),
        treasury,
    }
}

impl Harness {
    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TransactionResult {
        let payer = signers[0].pubkey();
        let msg = Message::new_with_blockhash(ixs, Some(&payer), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        let res = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        res
    }

    pub fn account<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let acc = self.svm.get_account(address).expect("account exists");
        T::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    pub fn token_balance(&self, ata: &Pubkey) -> u64 {
        let acc = self.svm.get_account(ata).expect("token account exists");
        u64::from_le_bytes(acc.data[64..72].try_into().unwrap())
    }

    /// A funded user with a USDC ATA holding `usdc`.
    pub fn new_user(&mut self, usdc: u64) -> (Keypair, Pubkey) {
        let user = Keypair::new();
        self.svm.airdrop(&user.pubkey(), 10_000_000_000).unwrap();
        let ata = CreateAssociatedTokenAccount::new(&mut self.svm, &user, &self.usdc_mint)
            .owner(&user.pubkey())
            .send()
            .unwrap();
        if usdc > 0 {
            self.mint_usdc(&ata, usdc);
        }
        (user, ata)
    }

    pub fn mint_usdc(&mut self, to: &Pubkey, amount: u64) {
        let admin = self.admin.insecure_clone();
        MintTo::new(&mut self.svm, &admin, &self.usdc_mint, to, amount)
            .send()
            .unwrap();
    }

    pub fn init_config_ix(&self, admin: &Pubkey, seed_usdc: u64, round_secs: i64) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::InitializeConfig {
                seed_usdc,
                round_secs,
            }
            .data(),
            strike::accounts::InitializeConfig {
                admin: *admin,
                config: self.config,
                collateral_mint: self.usdc_mint,
                treasury: self.treasury,
                treasury_usdc: self.treasury_usdc,
                token_program: anchor_spl::token::ID,
                associated_token_program: associated_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    /// Initialises config with the default seed and round length, then funds the treasury
    /// with 10 SOL and 10,000 USDC.
    pub fn init_config(&mut self) {
        let admin = self.admin.insecure_clone();
        let ix = self.init_config_ix(&admin.pubkey(), SEED_USDC, ROUND_SECS);
        self.send(&[ix], &[&admin]).unwrap();
        self.svm.airdrop(&self.treasury, 10_000_000_000).unwrap();
        let treasury_usdc = self.treasury_usdc;
        self.mint_usdc(&treasury_usdc, 10_000_000_000);
    }

    pub fn add_asset_ix(&self, admin: &Pubkey, feed_id: [u8; 32], symbol: &str) -> Instruction {
        let mut sym = [0u8; 8];
        sym[..symbol.len()].copy_from_slice(symbol.as_bytes());
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::AddAsset {
                feed_id,
                symbol: sym,
            }
            .data(),
            strike::accounts::AddAsset {
                admin: *admin,
                config: self.config,
                asset: asset_pda(&feed_id),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn set_asset_active_ix(
        &self,
        admin: &Pubkey,
        feed_id: [u8; 32],
        active: bool,
    ) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::SetAssetActive { active }.data(),
            strike::accounts::SetAssetActive {
                admin: *admin,
                config: self.config,
                asset: asset_pda(&feed_id),
            }
            .to_account_metas(None),
        )
    }

    pub fn update_config_ix(&self, admin: &Pubkey, seed_usdc: u64) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::UpdateConfig { seed_usdc }.data(),
            strike::accounts::UpdateConfig {
                admin: *admin,
                config: self.config,
            }
            .to_account_metas(None),
        )
    }

    pub fn withdraw_treasury_ix(
        &self,
        admin: &Pubkey,
        destination: &Pubkey,
        amount: u64,
    ) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::WithdrawTreasury { amount }.data(),
            strike::accounts::WithdrawTreasury {
                admin: *admin,
                config: self.config,
                collateral_mint: self.usdc_mint,
                treasury: self.treasury,
                treasury_usdc: self.treasury_usdc,
                destination: *destination,
                token_program: anchor_spl::token::ID,
                vault: vault_pda(),
            }
            .to_account_metas(None),
        )
    }
}

/// Asserts a transaction failed with the given custom error code (StrikeError starts at 6000).
pub fn assert_err_code(res: TransactionResult, code: u32) {
    let err = res.expect_err("transaction should fail");
    let text = format!("{:?}", err.err);
    assert!(
        text.contains(&format!("Custom({code})")),
        "expected Custom({code}), got {text}\nlogs: {:#?}",
        err.meta.logs
    );
}

// ---------- rounds ----------

pub const RECEIVER_ID: Pubkey = pyth_solana_receiver_sdk::ID;
pub const SOL_FEED: [u8; 32] = [0xef; 32];
/// An hour boundary (2026-12-06 17:00 UTC).
pub const T0: i64 = 1_796_576_400;

pub fn code(e: strike::error::StrikeError) -> u32 {
    u32::from(e)
}

pub fn round_pda(feed_id: &[u8; 32], t0: i64) -> Pubkey {
    Pubkey::find_program_address(
        &[strike::ROUND_SEED, feed_id, &t0.to_le_bytes()],
        &strike::id(),
    )
    .0
}

pub struct PmAccounts {
    pub market: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    pub vault: Pubkey,
    pub yes_metadata: Pubkey,
    pub no_metadata: Pubkey,
    pub lp_position: Pubkey,
}

/// pm-AMM accounts of the round opened with salt 0, which is what `open_round` in this harness uses.
pub fn pm_accounts(feed_id: &[u8; 32], t0: i64) -> PmAccounts {
    pm_accounts_salted(feed_id, t0, 0)
}

pub fn pm_accounts_salted(feed_id: &[u8; 32], t0: i64, salt: u64) -> PmAccounts {
    let market_id = strike::oracle::market_id_for(feed_id, t0, salt);
    let pda = |seeds: &[&[u8]], program: &Pubkey| Pubkey::find_program_address(seeds, program).0;
    let market = pda(&[b"market", &market_id.to_le_bytes()], &PM_AMM_ID);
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

pub fn compute_budget_ix(units: u32) -> Instruction {
    let mut data = vec![2u8];
    data.extend_from_slice(&units.to_le_bytes());
    Instruction::new_with_bytes(
        anchor_lang::pubkey!("ComputeBudget111111111111111111111111111111"),
        &data,
        vec![],
    )
}

impl Harness {
    pub fn set_time(&mut self, ts: i64) {
        let mut clock: anchor_lang::prelude::Clock = self.svm.get_sysvar();
        clock.unix_timestamp = ts;
        self.svm.set_sysvar(&clock);
    }

    /// Writes a PriceUpdateV2 owned by the Pyth receiver at a fresh address.
    pub fn write_price_update(
        &mut self,
        feed_id: [u8; 32],
        price: i64,
        expo: i32,
        publish_time: i64,
        prev_publish_time: i64,
        full: bool,
    ) -> Pubkey {
        use pyth_solana_receiver_sdk::price_update::{
            PriceFeedMessage, PriceUpdateV2, VerificationLevel,
        };
        let update = PriceUpdateV2 {
            write_authority: Pubkey::new_unique(),
            verification_level: if full {
                VerificationLevel::Full
            } else {
                VerificationLevel::Partial { num_signatures: 5 }
            },
            price_message: PriceFeedMessage {
                feed_id,
                price,
                conf: 1,
                exponent: expo,
                publish_time,
                prev_publish_time,
                ema_price: price,
                ema_conf: 1,
            },
            posted_slot: 1,
        };
        let mut data = Vec::new();
        anchor_lang::AccountSerialize::try_serialize(&update, &mut data).unwrap();
        let address = Pubkey::new_unique();
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm
            .set_account(
                address,
                solana_account::Account {
                    lamports,
                    data,
                    owner: RECEIVER_ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
        address
    }

    /// Config initialised, the vault opened and SOL added as an active asset.
    pub fn with_sol_asset(&mut self) {
        self.init_config();
        let admin = self.admin.insecure_clone();
        let ix = self.add_asset_ix(&admin.pubkey(), SOL_FEED, "SOL");
        self.send(&[ix], &[&admin]).unwrap();
        let ix = self.init_vault_ix(&admin.pubkey());
        self.send(&[ix], &[&admin]).unwrap();
    }

    pub fn init_vault_ix(&self, admin: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::InitVault {}.data(),
            strike::accounts::InitVault {
                admin: *admin,
                config: self.config,
                vault: vault_pda(),
                share_mint: share_mint_pda(),
                treasury: self.treasury,
                treasury_usdc: self.treasury_usdc,
                collateral_mint: self.usdc_mint,
                admin_shares: get_associated_token_address(admin, &share_mint_pda()),
                token_program: anchor_spl::token::ID,
                associated_token_program: associated_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    /// `vault_deposit` (deposit = true, `amount` USDC) or `vault_withdraw` (`amount` shares) by `user`,
    /// creating their share account first.
    pub fn vault_ixs(&self, user: &Pubkey, amount: u64, deposit: bool) -> Vec<Instruction> {
        let accounts = strike::accounts::VaultFlow {
            user: *user,
            config: self.config,
            vault: vault_pda(),
            share_mint: share_mint_pda(),
            treasury: self.treasury,
            treasury_usdc: self.treasury_usdc,
            collateral_mint: self.usdc_mint,
            user_usdc: get_associated_token_address(user, &self.usdc_mint),
            user_shares: get_associated_token_address(user, &share_mint_pda()),
            token_program: anchor_spl::token::ID,
        }
        .to_account_metas(None);
        let data = if deposit {
            strike::instruction::VaultDeposit { amount }.data()
        } else {
            strike::instruction::VaultWithdraw { shares: amount }.data()
        };
        vec![
            create_ata_idempotent_ix(user, user, &share_mint_pda()),
            Instruction::new_with_bytes(strike::id(), &data, accounts),
        ]
    }

    pub fn vault(&self) -> strike::Vault {
        self.account(&vault_pda())
    }

    pub fn open_round_ix(
        &self,
        payer: &Pubkey,
        feed_id: [u8; 32],
        t0: i64,
        price_update: Pubkey,
    ) -> Instruction {
        self.open_round_ix_salted(payer, feed_id, t0, price_update, 0)
    }

    pub fn open_round_ix_salted(
        &self,
        payer: &Pubkey,
        feed_id: [u8; 32],
        t0: i64,
        price_update: Pubkey,
        salt: u64,
    ) -> Instruction {
        let pm = pm_accounts_salted(&feed_id, t0, salt);
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::OpenRound {
                t0,
                salt,
                round_secs: ROUND_SECS,
                kind: strike::KIND_DIRECTION,
            }
            .data(),
            strike::accounts::OpenRound {
                payer: *payer,
                config: self.config,
                asset: asset_pda(&feed_id),
                round: round_pda(&feed_id, t0),
                price_update,
                short_series: None,
                spot_update: None,
                vol_series: None,
                treasury: self.treasury,
                treasury_usdc: self.treasury_usdc,
                collateral_mint: self.usdc_mint,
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

    /// Opens the SOL round at `t0` with strike `price` (expo -8) at `now`.
    pub fn open_round(&mut self, t0: i64, now: i64, price: i64) -> TransactionResult {
        self.set_time(now);
        let update = self.write_price_update(SOL_FEED, price, -8, t0, t0 - 1, true);
        let (keeper, _) = self.new_user(0);
        let ix = self.open_round_ix(&keeper.pubkey(), SOL_FEED, t0, update);
        self.send(&[compute_budget_ix(1_400_000), ix], &[&keeper])
    }
}

impl Harness {
    pub fn settle_round_ix(&self, feed_id: [u8; 32], t0: i64, price_update: Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::SettleRound {
                kind: strike::KIND_DIRECTION,
            }
            .data(),
            strike::accounts::SettleRound {
                config: self.config,
                round: round_pda(&feed_id, t0),
                price_update,
                treasury: self.treasury,
                pm_market: pm_accounts(&feed_id, t0).market,
                pm_amm_program: PM_AMM_ID,
            }
            .to_account_metas(None),
        )
    }

    /// Settles the SOL round at `t0` at time `now` with the first update after end_ts at `price`/`expo`.
    pub fn settle_round(&mut self, t0: i64, now: i64, price: i64, expo: i32) -> TransactionResult {
        self.set_time(now);
        let end_ts = t0 + ROUND_SECS;
        let update = self.write_price_update(SOL_FEED, price, expo, end_ts, end_ts - 1, true);
        let (keeper, _) = self.new_user(0);
        let ix = self.settle_round_ix(SOL_FEED, t0, update);
        self.send(&[compute_budget_ix(400_000), ix], &[&keeper])
    }
}

// ---------- trading and recycling ----------

pub const PROTOCOL_DAO: Pubkey =
    anchor_lang::pubkey!("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");

pub fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    get_associated_token_address(owner, mint)
}

/// Associated Token Account `CreateIdempotent`.
pub fn create_ata_idempotent_ix(payer: &Pubkey, owner: &Pubkey, mint: &Pubkey) -> Instruction {
    use anchor_lang::solana_program::instruction::AccountMeta;
    Instruction {
        program_id: associated_token::ID,
        accounts: vec![
            AccountMeta::new(*payer, true),
            AccountMeta::new(ata(owner, mint), false),
            AccountMeta::new_readonly(*owner, false),
            AccountMeta::new_readonly(*mint, false),
            AccountMeta::new_readonly(system_program::ID, false),
            AccountMeta::new_readonly(anchor_spl::token::ID, false),
        ],
        data: vec![1],
    }
}

impl Harness {
    /// User buys UP (`up = true`) or DOWN on the SOL round at `t0` with `usdc` raw units.
    pub fn buy(&mut self, user: &Keypair, t0: i64, up: bool, usdc: u64) -> TransactionResult {
        use strike::pm_amm::types::SwapDirection;
        let pm = pm_accounts(&SOL_FEED, t0);
        let payer = user.pubkey();
        let dao_usdc = ata(&PROTOCOL_DAO, &self.usdc_mint);
        let ixs = vec![
            create_ata_idempotent_ix(&payer, &payer, &pm.yes_mint),
            create_ata_idempotent_ix(&payer, &payer, &pm.no_mint),
            create_ata_idempotent_ix(&payer, &PROTOCOL_DAO, &self.usdc_mint),
            Instruction::new_with_bytes(
                PM_AMM_ID,
                &strike::pm_amm::client::args::Swap {
                    direction: if up {
                        SwapDirection::UsdcToYes
                    } else {
                        SwapDirection::UsdcToNo
                    },
                    amount_in: usdc,
                    min_output: 1,
                }
                .data(),
                strike::pm_amm::client::accounts::Swap {
                    signer: payer,
                    market: pm.market,
                    collateral_mint: self.usdc_mint,
                    yes_mint: pm.yes_mint,
                    no_mint: pm.no_mint,
                    vault: pm.vault,
                    user_collateral: ata(&payer, &self.usdc_mint),
                    user_yes: ata(&payer, &pm.yes_mint),
                    user_no: ata(&payer, &pm.no_mint),
                    dao_usdc,
                    creator_usdc: Some(self.treasury_usdc),
                    token_program: anchor_spl::token::ID,
                }
                .to_account_metas(None),
            ),
        ];
        self.send(&ixs, &[user])
    }

    /// User redeems their winning tokens for USDC.
    pub fn claim(&mut self, user: &Keypair, t0: i64) -> TransactionResult {
        let pm = pm_accounts(&SOL_FEED, t0);
        let payer = user.pubkey();
        let ix = Instruction::new_with_bytes(
            PM_AMM_ID,
            &strike::pm_amm::client::args::ClaimWinnings { amount: 0 }.data(),
            strike::pm_amm::client::accounts::ClaimWinnings {
                signer: payer,
                market: pm.market,
                collateral_mint: self.usdc_mint,
                yes_mint: pm.yes_mint,
                no_mint: pm.no_mint,
                vault: pm.vault,
                user_yes: ata(&payer, &pm.yes_mint),
                user_no: ata(&payer, &pm.no_mint),
                user_collateral: ata(&payer, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[user])
    }

    pub fn recycle_round_ixs(
        &self,
        payer: &Pubkey,
        feed_id: [u8; 32],
        t0: i64,
    ) -> Vec<Instruction> {
        let pm = pm_accounts(&feed_id, t0);
        vec![
            compute_budget_ix(400_000),
            create_ata_idempotent_ix(payer, &self.treasury, &pm.yes_mint),
            create_ata_idempotent_ix(payer, &self.treasury, &pm.no_mint),
            Instruction::new_with_bytes(
                strike::id(),
                &strike::instruction::RecycleRound {
                    kind: strike::KIND_DIRECTION,
                }
                .data(),
                strike::accounts::RecycleRound {
                    config: self.config,
                    round: round_pda(&feed_id, t0),
                    treasury: self.treasury,
                    treasury_usdc: self.treasury_usdc,
                    treasury_yes: ata(&self.treasury, &pm.yes_mint),
                    treasury_no: ata(&self.treasury, &pm.no_mint),
                    pm_market: pm.market,
                    collateral_mint: self.usdc_mint,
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
        ]
    }

    pub fn recycle_round(&mut self, t0: i64) -> TransactionResult {
        let (keeper, _) = self.new_user(0);
        let ixs = self.recycle_round_ixs(&keeper.pubkey(), SOL_FEED, t0);
        self.send(&ixs, &[&keeper])
    }
}
