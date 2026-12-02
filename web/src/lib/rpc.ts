import { z } from "zod";

export type RpcResult =
  | { kind: "ok"; data: unknown }
  | { kind: "rejected"; code: string; message: string }
  | { kind: "offline"; reason: string };

export type Rpc = (fn: string, args: Record<string, unknown>, timeoutMs?: number) => Promise<RpcResult>;

const DEFAULT_TIMEOUT_MS = 8000;

const errorBody = z.object({ code: z.string(), message: z.string() });

/** Create a caller for the Supabase RPCs that never throws: failures come back as `offline` or `rejected`. */
export function createRpc({ url, key }: { url: string; key: string }): Rpc {
  return async (fn, args, timeoutMs = DEFAULT_TIMEOUT_MS) => {
    let status: number;
    let text: string;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      const response = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: { apikey: key, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(args),
        cache: "no-store",
        signal: abort.signal,
      });
      status = response.status;
      text = await response.text();
    } catch (error) {
      return { kind: "offline", reason: error instanceof Error ? error.message : String(error) };
    } finally {
      clearTimeout(timer);
    }

    const body = parseJson(text);
    if (body === undefined) {
      return { kind: "offline", reason: `HTTP ${status} sent a non-JSON body` };
    }
    if (status >= 200 && status < 300) {
      return { kind: "ok", data: body };
    }
    const failure = errorBody.safeParse(body);
    if (status >= 500 || status === 429 || !failure.success) {
      return { kind: "offline", reason: `HTTP ${status}` };
    }
    return { kind: "rejected", code: failure.data.code, message: failure.data.message };
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
