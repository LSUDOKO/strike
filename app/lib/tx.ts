"use client";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { ata, swapIxs, type Direction, type MarketKeys } from "@strike/sdk/browser";
import type { RoundView } from "./types";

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

export function marketKeys(round: RoundView, collateralMint: string): MarketKeys {
  return {
    market: new PublicKey(round.market),
    yesMint: new PublicKey(round.yesMint),
    noMint: new PublicKey(round.noMint),
    vault: new PublicKey(round.vault),
    collateralMint: new PublicKey(collateralMint),
  };
}

const OUT_MINT: Record<Direction, keyof MarketKeys> = { UsdcToYes: "yesMint", UsdcToNo: "noMint", YesToUsdc: "collateralMint", NoToUsdc: "collateralMint" };

/** Exact quote: simulates the swap and returns what it would add to the user's output token account. */
export async function quoteSwap(connection: Connection, user: PublicKey, keys: MarketKeys, direction: Direction, amountIn: bigint): Promise<bigint> {
  const out = ata(user, keys[OUT_MINT[direction]]);
  const { tx } = await buildTx(connection, user, swapIxs(user, keys, direction, amountIn, 1n));
  const [before, sim] = await Promise.all([
    connection.getAccountInfo(out),
    connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [out.toBase58()] } }),
  ]);
  if (sim.value.err) throw new Error(JSON.stringify(sim.value.err));
  const after = sim.value.accounts?.[0]?.data?.[0];
  return after ? tokenAmount(Buffer.from(after, "base64")) - tokenAmount(before?.data) : 0n;
}

/** Turns program errors into something a trader can act on. */
export function explainError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/User rejected|rejected the request/i.test(text)) return "You cancelled the transaction in your wallet.";
  if (/insufficient funds|"Custom":1\}|0x1$/i.test(text)) return "Not enough mUSDC in your wallet for this amount.";
  if (/SlippageExceeded|0x1777|"Custom":6007/i.test(text)) return "The price moved before your order landed. Try again.";
  if (/MarketExpired|0x1772|"Custom":6002/i.test(text)) return "This round has closed for trading.";
  if (/MarketNotResolved|0x1771|"Custom":6001/i.test(text)) return "This round has not settled yet. Claims open once it settles.";
  if (/Attempt to debit an account but found no record/i.test(text)) return "Your wallet has no devnet SOL for fees. Use Get test USDC and SOL below.";
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}
