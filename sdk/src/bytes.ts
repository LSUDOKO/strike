export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (h.length % 2 !== 0 || /[^0-9a-f]/i.test(h)) throw new Error(`bad hex: ${hex}`);
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function bytesToHex(bytes: Uint8Array | number[]): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function i64le(n: number | bigint): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigInt64(0, BigInt(n), true);
  return out;
}

/** "SOL" -> 8 zero-padded ASCII bytes, as stored on-chain. */
export function encodeSymbol(symbol: string): number[] {
  if (symbol.length > 8) throw new Error("symbol longer than 8 bytes");
  const out = new Array<number>(8).fill(0);
  for (let i = 0; i < symbol.length; i++) out[i] = symbol.charCodeAt(i);
  return out;
}

export function decodeSymbol(bytes: number[] | Uint8Array): string {
  return String.fromCharCode(...Array.from(bytes).filter((b) => b !== 0));
}
