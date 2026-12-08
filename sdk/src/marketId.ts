import { sha256 } from "@noble/hashes/sha256";
import { i64le } from "./bytes.js";

/** A random salt for `open_round`. Any value works; a fresh one avoids a market id someone has taken. */
export function randomSalt(): bigint {
  return crypto.getRandomValues(new BigUint64Array(1))[0];
}

const PREFIX = new TextEncoder().encode("strike");
const LEVEL_PREFIX = new TextEncoder().encode("strike-level");

/** pm-AMM market id of a level round. Must match `oracle::level_market_id_for` in the program. */
export function levelMarketIdFor(feedId: Uint8Array, endTs: number, offsetBps: number, salt = 0n): bigint {
  const n = LEVEL_PREFIX.length;
  const msg = new Uint8Array(n + 32 + 8 + 2 + 8);
  msg.set(LEVEL_PREFIX, 0);
  msg.set(feedId, n);
  msg.set(i64le(endTs), n + 32);
  const v = new DataView(msg.buffer);
  v.setInt16(n + 40, offsetBps, true);
  v.setBigUint64(n + 42, salt, true);
  const h = sha256(msg);
  return new DataView(h.buffer, h.byteOffset, 8).getBigUint64(0, true);
}

/**
 * pm-AMM market id of a round: LE u64 of the first 8 bytes of
 * sha256("strike" || feed_id || t0 LE || salt LE). Must match `oracle::market_id_for` in the program.
 *
 * Use it to build `open_round`. For a round that exists, read `market_id` from the Round account:
 * rounds opened before the salt was added used a different hash.
 */
export function marketIdFor(feedId: Uint8Array, t0: number, salt = 0n): bigint {
  const msg = new Uint8Array(PREFIX.length + 32 + 8 + 8);
  msg.set(PREFIX, 0);
  msg.set(feedId, PREFIX.length);
  msg.set(i64le(t0), PREFIX.length + 32);
  new DataView(msg.buffer).setBigUint64(PREFIX.length + 40, salt, true);
  const h = sha256(msg);
  return new DataView(h.buffer, h.byteOffset, 8).getBigUint64(0, true);
}
