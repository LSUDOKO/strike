import { FEEDS, HERMES_URL } from "@strike/sdk";

// The Hermes key stays on the server; the browser only sees prices.
export async function GET() {
  const key = process.env.PYTH_API_KEY;
  if (!key) return Response.json({ error: "PYTH_API_KEY is not set on the server" }, { status: 500 });
  const ids = Object.values(FEEDS).map((f) => `ids[]=${f}`).join("&");
  const res = await fetch(`${HERMES_URL}/v2/updates/price/latest?${ids}&parsed=true`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok) return Response.json({ error: `Pyth Hermes returned ${res.status}` }, { status: 502 });
  const body = (await res.json()) as { parsed: { id: string; price: { price: string; expo: number; publish_time: number } }[] };
  const bySymbol = Object.fromEntries(Object.entries(FEEDS).map(([s, f]) => [f, s]));
  const prices = Object.fromEntries(
    body.parsed.map((p) => [bySymbol[p.id], { price: Number(p.price.price) * 10 ** p.price.expo, publishTime: p.price.publish_time }]),
  );
  return Response.json(prices, { headers: { "cache-control": "no-store" } });
}
