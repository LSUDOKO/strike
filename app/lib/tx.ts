"use client";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

export async function buildTx(connection: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  return { tx: new VersionedTransaction(message), blockhash, lastValidBlockHeight };
}

/** Reads a token account's amount from raw SPL data (u64 at offset 64). */
export function tokenAmount(data: Uint8Array | null | undefined): bigint {
  if (!data || data.length < 72) return 0n;
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(64, true);
}

/** Turns program errors into something a trader can act on. */
export function explainError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/User rejected|rejected the request/i.test(text)) return "You cancelled the transaction in your wallet.";
  if (/insufficient funds|"Custom":1\}|0x1$/i.test(text)) return "Not enough mUSDC in your wallet for this amount.";
  if (/SlippageExceeded|0x1777|"Custom":6007/i.test(text)) return "The price moved before your order landed. Try again.";
  if (/MarketExpired|0x1772|"Custom":6002/i.test(text)) return "This round has closed for trading.";
  if (/MarketNotResolved|0x1771|"Custom":6001/i.test(text)) return "This round has not settled yet. Claims open once it settles.";
  if (/Attempt to debit an account but found no record/i.test(text)) return "Your wallet has no devnet SOL for fees.";
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}
