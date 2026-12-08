import "server-only";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

/** Wallets under this get SOL; enough for fees and the rent of opening a level round. */
export const SOL_FLOOR = 0.03 * LAMPORTS_PER_SOL;
export const SOL_DRIP = 0.06 * LAMPORTS_PER_SOL;
/** The faucet keeps this much for its own fees and stops paying below it. */
const FAUCET_RESERVE = 0.05 * LAMPORTS_PER_SOL;

function faucetKey(): Keypair | null {
  const raw = process.env.FAUCET_SECRET_KEY;
  if (!raw) return null;
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
}

/**
 * Sends devnet SOL to a wallet that has almost none, from the faucet key (FAUCET_SECRET_KEY, a
 * solana-keygen JSON array kept in Doppler and Vercel). Returns the signature, or why it sent nothing.
 */
// ponytail: the only limits are the wallet's own balance and the faucet's; a fresh wallet per request
// can drain it, so keep its balance small (1-2 devnet SOL) and top it up by hand.
export async function dripSol(connection: Connection, wallet: PublicKey): Promise<{ signature?: string; skipped?: string }> {
  const key = faucetKey();
  if (!key) return { skipped: "no SOL faucet is configured" };
  const [have, pool] = await Promise.all([connection.getBalance(wallet), connection.getBalance(key.publicKey)]);
  if (have >= SOL_FLOOR) return { skipped: "the wallet already has SOL for fees" };
  if (pool < SOL_DRIP + FAUCET_RESERVE) return { skipped: "the SOL faucet is empty; get devnet SOL at faucet.solana.com" };
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: key.publicKey, toPubkey: wallet, lamports: SOL_DRIP }));
  return { signature: await sendAndConfirmTransaction(connection, tx, [key], { commitment: "confirmed" }) };
}
