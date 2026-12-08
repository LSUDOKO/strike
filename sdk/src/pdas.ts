import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEFAULT_ROUND_SECS, KIND, METAPLEX_PROGRAM_ID, SHORT_ROUND_SECS, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID } from "./constants.js";
import { i64le } from "./bytes.js";

const enc = (s: string) => new TextEncoder().encode(s);
const find = (seeds: Uint8Array[], programId = STRIKE_PROGRAM_ID) =>
  PublicKey.findProgramAddressSync(seeds, programId)[0];

export const configPda = (programId = STRIKE_PROGRAM_ID) => find([enc("config")], programId);
export const treasuryPda = (programId = STRIKE_PROGRAM_ID) => find([enc("treasury")], programId);
export const assetPda = (feedId: Uint8Array, programId = STRIKE_PROGRAM_ID) =>
  find([enc("asset"), feedId], programId);
/** Regular rounds keep the original seeds; short rounds add their length as a seed (as the program does). */
/** Volatility rounds add one more seed, the kind byte. */
export const roundPda = (feedId: Uint8Array, t0: number, programId = STRIKE_PROGRAM_ID, roundSecs = DEFAULT_ROUND_SECS, kind = 0) =>
  find(
    [
      enc("round"),
      feedId,
      i64le(t0),
      ...(roundSecs === SHORT_ROUND_SECS ? [i64le(roundSecs)] : []),
      ...(kind === KIND.volatility ? [Uint8Array.of(kind)] : []),
    ],
    programId,
  );
/** A Round account does not store its kind; its address does. */
export const roundKind = (address: PublicKey, feedId: Uint8Array, t0: number, roundSecs: number, programId = STRIKE_PROGRAM_ID) =>
  roundPda(feedId, t0, programId, roundSecs, KIND.volatility).equals(address) ? KIND.volatility : KIND.direction;
export const parlayPda = (owner: PublicKey, nonce: bigint, programId = STRIKE_PROGRAM_ID) => {
  const n = new Uint8Array(8);
  new DataView(n.buffer).setBigUint64(0, nonce, true);
  return find([enc("parlay"), owner.toBytes(), n], programId);
};
export const parlayAuthPda = (parlay: PublicKey, programId = STRIKE_PROGRAM_ID) =>
  find([enc("parlay_auth"), parlay.toBytes()], programId);
/** A level round: ["level", feed_id, end_ts LE, offset_bps LE i16]. */
export const levelRoundPda = (feedId: Uint8Array, endTs: number, offsetBps: number, programId = STRIKE_PROGRAM_ID) => {
  const off = new Uint8Array(2);
  new DataView(off.buffer).setInt16(0, offsetBps, true);
  return find([enc("level"), feedId, i64le(endTs), off], programId);
};
export const vaultPda = (programId = STRIKE_PROGRAM_ID) => find([enc("vault")], programId);
export const shareMintPda = (programId = STRIKE_PROGRAM_ID) => find([enc("vault_shares")], programId);
export const volSeriesPda = (feedId: Uint8Array, programId = STRIKE_PROGRAM_ID) => find([enc("vol"), feedId], programId);
export const shortSeriesPda = (feedId: Uint8Array, programId = STRIKE_PROGRAM_ID) =>
  find([enc("short"), feedId], programId);

export interface PmAccounts {
  marketId: bigint;
  market: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  vault: PublicKey;
  yesMetadata: PublicKey;
  noMetadata: PublicKey;
  lpPosition: PublicKey;
}

const metadataPda = (mint: PublicKey) =>
  find([enc("metadata"), METAPLEX_PROGRAM_ID.toBytes(), mint.toBytes()], METAPLEX_PROGRAM_ID);

/** The pm-AMM accounts of the market with this id, as stored in a Round (seeds from the pm-AMM IDL). */
export function pmAccounts(marketId: bigint, programId = STRIKE_PROGRAM_ID): PmAccounts {
  const id = new Uint8Array(8);
  new DataView(id.buffer).setBigUint64(0, marketId, true);
  const market = find([enc("market"), id], PM_AMM_PROGRAM_ID);
  const m = market.toBytes();
  const yesMint = find([enc("yes_mint"), m], PM_AMM_PROGRAM_ID);
  const noMint = find([enc("no_mint"), m], PM_AMM_PROGRAM_ID);
  return {
    marketId,
    market,
    yesMint,
    noMint,
    vault: find([enc("vault"), m], PM_AMM_PROGRAM_ID),
    yesMetadata: metadataPda(yesMint),
    noMetadata: metadataPda(noMint),
    lpPosition: find([enc("lp"), m, treasuryPda(programId).toBytes()], PM_AMM_PROGRAM_ID),
  };
}

export const ata = (owner: PublicKey, mint: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
