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

pub fn asset_pda(feed_id: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[strike::ASSET_SEED, feed_id], &strike::id()).0
}

/// A fresh SVM with Strike, pm-AMM and Metaplex loaded, a 6-dp USDC mint and a funded admin.
/// Config is not initialised: call `init_config` for that.
pub fn setup() -> Harness {
    let mut svm = LiteSVM::new();
    svm.add_program(
        strike::id(),
        include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/strike.so")),
    )
    .unwrap();
    svm.add_program(PM_AMM_ID, include_bytes!("../fixtures/pm_amm.so")).unwrap();
    svm.add_program(METAPLEX_ID, include_bytes!("../fixtures/mpl_token_metadata.so")).unwrap();

    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
    let usdc_mint = CreateMint::new(&mut svm, &admin).decimals(6).send().unwrap();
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
        MintTo::new(&mut self.svm, &admin, &self.usdc_mint, to, amount).send().unwrap();
    }

    pub fn init_config_ix(&self, admin: &Pubkey, seed_usdc: u64, round_secs: i64) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::InitializeConfig { seed_usdc, round_secs }.data(),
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
            &strike::instruction::AddAsset { feed_id, symbol: sym }.data(),
            strike::accounts::AddAsset {
                admin: *admin,
                config: self.config,
                asset: asset_pda(&feed_id),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn set_asset_active_ix(&self, admin: &Pubkey, feed_id: [u8; 32], active: bool) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::SetAssetActive { active }.data(),
            strike::accounts::SetAssetActive { admin: *admin, config: self.config, asset: asset_pda(&feed_id) }
                .to_account_metas(None),
        )
    }

    pub fn update_config_ix(&self, admin: &Pubkey, seed_usdc: u64) -> Instruction {
        Instruction::new_with_bytes(
            strike::id(),
            &strike::instruction::UpdateConfig { seed_usdc }.data(),
            strike::accounts::UpdateConfig { admin: *admin, config: self.config }.to_account_metas(None),
        )
    }

    pub fn withdraw_treasury_ix(&self, admin: &Pubkey, destination: &Pubkey, amount: u64) -> Instruction {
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
