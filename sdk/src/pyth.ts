import { HERMES_URL } from "./constants.js";

export interface HermesUpdate {
  /** Base64 accumulator update, ready for PythSolanaReceiver.addPostPriceUpdates. */
  data: string;
  price: bigint;
  expo: number;
  publishTime: number;
  prevPublishTime: number;
}

/**
 * The first Pyth update of `feedIdHex` published at or after `ts` (Hermes needs an API key).
 * Hermes returns the update with prev_publish_time < ts <= publish_time, which is what Strike accepts.
 */
export async function fetchUpdateAt(
  feedIdHex: string,
  ts: number | "latest",
  apiKey: string,
  hermesUrl = HERMES_URL,
  fetchFn: typeof fetch = fetch,
): Promise<HermesUpdate> {
  const id = feedIdHex.startsWith("0x") ? feedIdHex : `0x${feedIdHex}`;
  const res = await fetchFn(`${hermesUrl}/v2/updates/price/${ts === "latest" ? "latest" : ts}?ids[]=${id}&encoding=base64&parsed=true`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Hermes ${res.status} for ${feedIdHex} at ${ts}`);
  const body = (await res.json()) as {
    binary: { data: string[] };
    parsed: { price: { price: string; expo: number; publish_time: number }; metadata: { prev_publish_time: number } }[];
  };
  const p = body.parsed[0];
  return {
    data: body.binary.data[0],
    price: BigInt(p.price.price),
    expo: p.price.expo,
    publishTime: p.price.publish_time,
    prevPublishTime: p.metadata.prev_publish_time,
  };
}

/** Latest price for display, as a float. */
export async function fetchLatestPrice(feedIdHex: string, apiKey: string, hermesUrl = HERMES_URL) {
  const res = await fetch(`${hermesUrl}/v2/updates/price/latest?ids[]=${feedIdHex}&parsed=true`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Hermes ${res.status}`);
  const body = (await res.json()) as { parsed: { price: { price: string; expo: number; publish_time: number } }[] };
  const p = body.parsed[0].price;
  return { price: Number(p.price) * 10 ** p.expo, publishTime: p.publish_time };
}
