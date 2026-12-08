"use client";
import { useEffect, useState } from "react";
import type { Board, Prices } from "./types";

function usePoll<T>(url: string, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const body = await res.json();
        if (!live) return;
        if (!res.ok) setError(body.error ?? `Request failed (${res.status})`);
        else {
          setData(body as T);
          setError(null);
        }
      } catch {
        if (live) setError("Network error. Retrying.");
      }
    };
    load();
    const id = setInterval(load, everyMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [url, everyMs]);
  return { data, error };
}

export const useBoard = () => usePoll<Board>("/api/board", 8000);
export const usePrices = () => usePoll<Prices>("/api/prices", 3000);
export const useHistory = () => usePoll<Record<string, [number, number][]>>("/api/history", 30_000);
export const useVols = () => usePoll<Record<string, number | null>>("/api/vol", 600_000);

/** Unix seconds, ticking once a second; 0 until mounted, so prerendering never reads the clock. */
export function useNow(): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}
