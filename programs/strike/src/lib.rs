//! Strike: hourly Up/Down markets on the pm-AMM, opened and settled from Pyth.

use anchor_lang::prelude::*;

declare_id!("7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d");

// CPI bindings generated from the vendored pm-AMM IDL (idls/pm_amm.json).
declare_program!(pm_amm);

#[program]
pub mod strike {}
