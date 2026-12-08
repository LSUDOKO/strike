import { explorer, dateHourUtc, formatPrice, timeUtc } from "@/lib/format";
import type { RoundView } from "@/lib/types";
import { Coin, ResultPill, card } from "./ui";

const link = "inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[13px] font-medium hover:border-ink";

/** Finished rounds with the two Pyth prices that decided them. */
export function RoundList({ rounds }: { rounds: RoundView[] }) {
  if (rounds.length === 0) return <p className={`${card} px-5 py-10 text-center text-muted`}>No settled round matches. Results appear here after each round ends.</p>;
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full min-w-[820px] text-left text-[14px]">
        <thead className="bg-card/60 text-[13px] text-muted">
          <tr>
            <th className="px-5 py-2.5 font-medium">Asset</th>
            <th className="py-2.5 pr-4 font-medium">Hour</th>
            <th className="py-2.5 pr-4 font-medium">Strike price</th>
            <th className="py-2.5 pr-4 font-medium">Close price</th>
            <th className="py-2.5 pr-4 font-medium">Result</th>
            <th className="py-2.5 pr-5 text-right font-medium">On-chain settlement</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r.round} className="border-t border-line/70">
              <td className="px-5 py-3">
                <span className="flex items-center gap-2 font-semibold">
                  <Coin symbol={r.symbol} className="h-6 w-6 text-[11px]" /> {r.symbol}
                </span>
              </td>
              <td className="py-3 pr-4 whitespace-nowrap">{dateHourUtc(r.level === null ? r.t0 : r.endTs)}</td>
              <td className="py-3 pr-4">
                <span className="font-semibold tabular-nums">{formatPrice(r.strike)}</span>
                <span className="block text-xs text-muted">published {timeUtc(r.strikePublishTime)}</span>
              </td>
              <td className="py-3 pr-4">
                {r.settle === null ? (
                  <span className="text-muted">Waiting for Pyth</span>
                ) : (
                  <>
                    <span className="font-semibold tabular-nums">{formatPrice(r.settle)}</span>
                    <span className="block text-xs text-muted">published {timeUtc(r.settlePublishTime!)}</span>
                  </>
                )}
              </td>
              <td className="py-3 pr-4 text-[13px]">
                <ResultPill round={r} />
              </td>
              <td className="py-3 pr-5 text-right whitespace-nowrap">
                <a className={link} href={explorer(r.round)} target="_blank" rel="noreferrer">
                  Round ↗
                </a>
                <a className={`${link} ml-2`} href={explorer(r.market)} target="_blank" rel="noreferrer">
                  Market ↗
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
