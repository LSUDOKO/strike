//! The Pyth price rule. One update, and only one, is valid for any timestamp.

use core::cmp::Ordering;

use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};

use crate::error::StrikeError;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct OraclePrice {
    pub price: i64,
    pub expo: i32,
    pub publish_time: i64,
}

/// Returns the price from `update` if it is the first fully verified update of `feed_id`
/// published at or after `ts`, i.e. `prev_publish_time < ts <= publish_time`.
pub fn first_price_at_or_after(update: &PriceUpdateV2, feed_id: &[u8; 32], ts: i64) -> Result<OraclePrice> {
    require!(update.verification_level == VerificationLevel::Full, StrikeError::NotFullyVerified);
    let msg = &update.price_message;
    require!(&msg.feed_id == feed_id, StrikeError::WrongFeed);
    require!(msg.publish_time >= ts, StrikeError::PriceTooEarly);
    require!(msg.prev_publish_time < ts, StrikeError::PriceNotFirst);
    Ok(OraclePrice { price: msg.price, expo: msg.exponent, publish_time: msg.publish_time })
}

/// pm-AMM market id for a round: LE u64 of the first 8 bytes of
/// `sha256("strike" || feed_id || t0.to_le_bytes() || salt.to_le_bytes())`.
///
/// pm-AMM derives a market's address from its id alone, so an id anyone can predict can be taken
/// before the round opens. The opener picks `salt`; it changes the address and nothing else.
pub fn market_id_for(feed_id: &[u8; 32], t0: i64, salt: u64) -> u64 {
    let h = hashv(&[b"strike".as_ref(), feed_id.as_ref(), &t0.to_le_bytes(), &salt.to_le_bytes()]);
    u64::from_le_bytes(h.to_bytes()[..8].try_into().unwrap())
}

/// Compares `a * 10^a_expo` with `b * 10^b_expo` exactly.
pub fn compare_prices(a: i64, a_expo: i32, b: i64, b_expo: i32) -> Result<Ordering> {
    let scale = |v: i64, by: i32| -> Option<i128> { 10i128.checked_pow(by as u32)?.checked_mul(v as i128) };
    let lo = a_expo.min(b_expo);
    let a = scale(a, a_expo - lo).ok_or(StrikeError::PriceOverflow)?;
    let b = scale(b, b_expo - lo).ok_or(StrikeError::PriceOverflow)?;
    Ok(a.cmp(&b))
}

#[cfg(test)]
mod tests {
    use super::*;
    use pyth_solana_receiver_sdk::price_update::PriceFeedMessage;

    const FEED: [u8; 32] = [7; 32];

    fn update(publish_time: i64, prev_publish_time: i64, level: VerificationLevel) -> PriceUpdateV2 {
        PriceUpdateV2 {
            write_authority: Pubkey::default(),
            verification_level: level,
            price_message: PriceFeedMessage {
                feed_id: FEED,
                price: 15_000_000_000,
                conf: 1,
                exponent: -8,
                publish_time,
                prev_publish_time,
                ema_price: 0,
                ema_conf: 0,
            },
            posted_slot: 0,
        }
    }

    fn err(r: Result<OraclePrice>, e: StrikeError) {
        assert_eq!(r.unwrap_err(), e.into());
    }

    #[test]
    fn accepts_first_update_after_ts() {
        let p = first_price_at_or_after(&update(1001, 999, VerificationLevel::Full), &FEED, 1000).unwrap();
        assert_eq!(p, OraclePrice { price: 15_000_000_000, expo: -8, publish_time: 1001 });
    }

    #[test]
    fn accepts_exact_ts() {
        assert!(first_price_at_or_after(&update(1000, 999, VerificationLevel::Full), &FEED, 1000).is_ok());
    }

    #[test]
    fn rejects_update_before_ts() {
        err(first_price_at_or_after(&update(999, 998, VerificationLevel::Full), &FEED, 1000), StrikeError::PriceTooEarly);
    }

    #[test]
    fn rejects_not_first_update() {
        err(first_price_at_or_after(&update(1005, 1000, VerificationLevel::Full), &FEED, 1000), StrikeError::PriceNotFirst);
    }

    #[test]
    fn rejects_wrong_feed() {
        err(first_price_at_or_after(&update(1000, 999, VerificationLevel::Full), &[8; 32], 1000), StrikeError::WrongFeed);
    }

    #[test]
    fn rejects_partial_verification() {
        let u = update(1000, 999, VerificationLevel::Partial { num_signatures: 5 });
        err(first_price_at_or_after(&u, &FEED, 1000), StrikeError::NotFullyVerified);
    }

    #[test]
    fn market_id_vector() {
        let sol = hex32("ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d");
        assert_eq!(market_id_for(&sol, 1_796_576_400, 0), MARKET_ID_VECTOR);
        assert_ne!(market_id_for(&sol, 1_796_576_400, 0), market_id_for(&sol, 1_796_580_000, 0));
        assert_ne!(market_id_for(&sol, 1_796_576_400, 0), market_id_for(&sol, 1_796_576_400, 1));
    }

    #[test]
    fn compare_normalises_exponents() {
        assert_eq!(compare_prices(12345, -2, 123450, -3).unwrap(), Ordering::Equal);
        assert_eq!(compare_prices(12346, -2, 123450, -3).unwrap(), Ordering::Greater);
        assert_eq!(compare_prices(-5, 0, 1, -8).unwrap(), Ordering::Less);
    }

    // sha256("strike" || SOL feed || 1796576400 LE || 0u64 LE)[..8] as LE u64; shared with sdk/test/marketId.test.ts.
    const MARKET_ID_VECTOR: u64 = 14_271_921_044_816_522_471;

    fn hex32(s: &str) -> [u8; 32] {
        let mut out = [0u8; 32];
        for i in 0..32 {
            out[i] = u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap();
        }
        out
    }
}
