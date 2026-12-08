import { explorer, dateHourUtc, formatPct, formatPrice, sideName, timeUtc } from "@/lib/format";
import type { RoundView } from "@/lib/types";

/** Finished rounds with the two Pyth prices that decided them. */
export function RoundList({ rounds, showSymbol = false }: { rounds: RoundView[]; showSymbol?: boolean }) {
  if (rounds.length === 0) return <p className="text-muted">No round has settled yet. The first result appears here after its hour ends.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-[15px]">
        <thead className="text-sm text-muted">
          <tr className="border-b border-line">
            {showSymbol && <th className="py-2 pr-4 font-medium">Asset</th>}
            <th className="py-2 pr-4 font-medium">Hour</th>
            <th className="py-2 pr-4 font-medium">Strike</th>
            <th className="py-2 pr-4 font-medium">Close</th>
            <th className="py-2 pr-4 font-medium">Result</th>
            <th className="py-2 font-medium">On-chain</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => {
            const move = r.settle === null ? null : r.settle / r.strike - 1;
            return (
              <tr key={r.round} className="border-b border-line/70 align-top">
                {showSymbol && <td className="py-3 pr-4 font-semibold">{r.symbol}</td>}
                <td className="py-3 pr-4 whitespace-nowrap">{dateHourUtc(r.level === null ? r.t0 : r.endTs)}</td>
                <td className="py-3 pr-4">
                  <span className="font-semibold">{formatPrice(r.strike)}</span>
                  <span className="block text-xs text-muted">published {timeUtc(r.strikePublishTime)}</span>
                </td>
                <td className="py-3 pr-4">
                  {r.settle === null ? (
                    <span className="text-muted">Waiting for Pyth</span>
                  ) : (
                    <>
                      <span className="font-semibold">{formatPrice(r.settle)}</span>
                      <span className="block text-xs text-muted">published {timeUtc(r.settlePublishTime!)}</span>
                    </>
                  )}
                </td>
                <td className="py-3 pr-4">
                  {r.outcome ? (
                    <span className={`font-bold ${r.outcome === "up" ? "text-up" : "text-down"}`}>
                      {sideName(r, r.outcome === "up" ? "up" : "down")} {move !== null && <span className="font-normal">{formatPct(move, true)}</span>}
                    </span>
                  ) : (
                    <span className="text-muted">Open</span>
                  )}
                </td>
                <td className="py-3 text-sm">
                  <a className="underline decoration-line underline-offset-4 hover:decoration-ink" href={explorer(r.round)} target="_blank" rel="noreferrer">
                    Round
                  </a>{" "}
                  <a className="ml-2 underline decoration-line underline-offset-4 hover:decoration-ink" href={explorer(r.market)} target="_blank" rel="noreferrer">
                    Market
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
