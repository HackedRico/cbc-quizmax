import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { ServerClock } from "../lib/clock.ts";
import type { RpcResult } from "../lib/rpc.ts";
import { retryDelay } from "../lib/timing.ts";

const OFFLINE_AFTER_FAILURES = 2;

export type PolledState<T> = {
  state: T | null;
  latest: RefObject<T | null>;
  offline: boolean;
  clock: ServerClock;
  pollNow: () => void;
  pollWithin: (ms: number) => void;
};

/** Poll `load` while the page is visible, back off after failures, and stop once `nextDelayMs` returns null. */
export function usePolledState<T extends { server_now: string }>(
  load: () => Promise<RpcResult>,
  schema: z.ZodType<T>,
  nextDelayMs: (state: T, clock: ServerClock) => number | null,
): PolledState<T> {
  const [clock] = useState(() => new ServerClock());
  const [state, setState] = useState<T | null>(null);
  const [failures, setFailures] = useState(0);
  const latest = useRef<T | null>(null);
  const pollRef = useRef<() => void>(() => {});
  const pollWithinRef = useRef<(ms: number) => void>(() => {});

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    let pollAgain = false;
    let failureCount = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dueAt = Infinity;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      dueAt = Infinity;
      if (document.hidden) return;
      dueAt = Date.now() + ms;
      timer = setTimeout(poll, ms);
    };

    async function poll(): Promise<void> {
      if (stopped) return;
      if (inFlight) {
        pollAgain = true;
        return;
      }
      inFlight = true;
      clearTimeout(timer);
      const sentAt = Date.now();
      const result = await load();
      inFlight = false;
      if (stopped) return;
      const parsed = result.kind === "ok" ? schema.safeParse(result.data) : null;
      if (!parsed?.success) {
        failureCount += 1;
        setFailures(failureCount);
        schedule(retryDelay(failureCount));
        return;
      }
      failureCount = 0;
      setFailures(0);
      clock.observe(parsed.data.server_now, sentAt, Date.now());
      latest.current = parsed.data;
      setState(parsed.data);
      const delay = nextDelayMs(parsed.data, clock);
      if (delay !== null) schedule(pollAgain ? 0 : delay);
      pollAgain = false;
    }

    const onVisibility = () => {
      if (!document.hidden) void poll();
    };
    pollRef.current = () => void poll();
    pollWithinRef.current = (ms) => {
      if (!inFlight && Date.now() + ms < dueAt) schedule(ms);
    };
    document.addEventListener("visibilitychange", onVisibility);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load, schema, nextDelayMs, clock]);

  const pollNow = useCallback(() => pollRef.current(), []);
  const pollWithin = useCallback((ms: number) => pollWithinRef.current(ms), []);
  return { state, latest, offline: failures >= OFFLINE_AFTER_FAILURES, clock, pollNow, pollWithin };
}
