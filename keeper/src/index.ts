import { loadEnv } from "./env.js";
import { createKeeper, tick } from "./tick.js";

const env = loadEnv();
const keeper = createKeeper(env);
const once = process.argv.includes("--once");
keeper.log({ event: "start", cluster: env.cluster, keeper: env.keeper.publicKey.toBase58(), intervalSecs: env.intervalSecs });

let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));

do {
  try {
    const actions = await tick(keeper);
    if (once) keeper.log({ event: "tick", actions: actions.length });
  } catch (err) {
    keeper.log({ event: "tick_failed", error: err instanceof Error ? err.message : String(err) });
  }
  if (once) break;
  await new Promise((r) => setTimeout(r, env.intervalSecs * 1000));
} while (!stopping);
