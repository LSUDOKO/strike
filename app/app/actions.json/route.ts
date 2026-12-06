// Tells Solana Actions clients (wallets, Blinks) which paths on this site are actions.
const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS" };

export function GET() {
  return Response.json({ rules: [{ pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }] }, { headers: HEADERS });
}

export const OPTIONS = () => new Response(null, { headers: HEADERS });
