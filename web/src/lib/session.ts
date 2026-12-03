import { z } from "zod";

const PLAYER_KEY = "quizmax:player";
const HOST_KEY = "quizmax:host";

const playerSession = z.object({ code: z.string(), token: z.string(), nickname: z.string() });
export type PlayerSession = z.infer<typeof playerSession>;

export function readPlayerSession(): PlayerSession | null {
  const parsed = playerSession.safeParse(readJson(PLAYER_KEY));
  return parsed.success ? parsed.data : null;
}

export function savePlayerSession(session: PlayerSession): void {
  localStorage.setItem(PLAYER_KEY, JSON.stringify(session));
}

export function clearPlayerSession(): void {
  localStorage.removeItem(PLAYER_KEY);
}

/** Move a host token from the URL fragment into storage, asking before it replaces a different stored token. */
export function takeHostToken(confirmReplace: () => boolean): string | null {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("token");
  if (fromHash) {
    const stored = localStorage.getItem(HOST_KEY);
    if (stored === null || stored === fromHash || confirmReplace()) localStorage.setItem(HOST_KEY, fromHash);
    history.replaceState(null, "", location.pathname);
  }
  return localStorage.getItem(HOST_KEY);
}

export function saveHostToken(token: string): void {
  localStorage.setItem(HOST_KEY, token);
}

export function clearHostToken(): void {
  localStorage.removeItem(HOST_KEY);
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
