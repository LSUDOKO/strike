import { sha256 } from "@noble/hashes/sha256";
import { i64le } from "./bytes.js";

const PREFIX = new TextEncoder().encode("strike");

/**
 * pm-AMM market id of a round: LE u64 of the first 8 bytes of
 * sha256("strike" || feed_id || t0 LE). Must match `oracle::market_id_for` in the program.
 */
export function marketIdFor(feedId: Uint8Array, t0: number): bigint {
  const msg = new Uint8Array(PREFIX.length + 32 + 8);
  msg.set(PREFIX, 0);
  msg.set(feedId, PREFIX.length);
  msg.set(i64le(t0), PREFIX.length + 32);
  const h = sha256(msg);
  return new DataView(h.buffer, h.byteOffset, 8).getBigUint64(0, true);
}
