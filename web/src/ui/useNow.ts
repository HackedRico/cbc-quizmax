import { useEffect, useState } from "react";
import type { ServerClock } from "../lib/clock.ts";

const TICK_MS = 250;

/** Re-render on a short tick and return the server-adjusted time. */
export function useNow(clock: ServerClock): number {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    const id = setInterval(() => setNow(clock.now()), TICK_MS);
    return () => clearInterval(id);
  }, [clock]);
  return now;
}
