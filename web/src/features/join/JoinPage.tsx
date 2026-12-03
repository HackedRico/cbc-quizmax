import { type FormEvent, type ReactElement, useEffect, useState } from "react";
import { z } from "zod";
import { rpc } from "../../lib/api.ts";
import { navigate } from "../../lib/navigate.ts";
import { readPlayerSession, savePlayerSession } from "../../lib/session.ts";
import { ShapeSet } from "../../ui/choices.tsx";

const joinReply = z.object({ token: z.string(), nickname: z.string(), code: z.string() });

const OFFLINE_MESSAGE = "Can't reach the game right now. Check your Wi-Fi and try again.";

export function JoinPage(): ReactElement {
  const codeFromLink = new URLSearchParams(location.search).get("code") ?? "";
  const [code, setCode] = useState(codeFromLink);
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const session = readPlayerSession();
    if (session && (codeFromLink === "" || codeFromLink === session.code)) navigate("/play");
  }, [codeFromLink]);

  async function join(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await rpc("join_game", { p_code: code.replace(/\D/g, ""), p_nickname: nickname });
    setBusy(false);
    if (result.kind === "offline") {
      setError(OFFLINE_MESSAGE);
      return;
    }
    if (result.kind === "rejected") {
      setError(result.message);
      return;
    }
    const reply = joinReply.safeParse(result.data);
    if (!reply.success) {
      setError(OFFLINE_MESSAGE);
      return;
    }
    savePlayerSession(reply.data);
    navigate("/play");
  }

  return (
    <main className="phone join">
      <form className="stack fill" onSubmit={(event) => void join(event)}>
        <ShapeSet className="hero" />
        <p className="eyebrow">Claude Builder Club at UMD</p>
        <h1>Join the quiz</h1>
        <p className="lede">Enter the game code from the big screen and pick a nickname.</p>
        <label htmlFor="game-code">Game code</label>
        <input
          id="game-code"
          className="input code-input"
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          required
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <label htmlFor="nickname">Nickname</label>
        <input
          id="nickname"
          className="input"
          autoComplete="nickname"
          maxLength={20}
          required
          placeholder="e.g. TerpTerminal"
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
        />
        <p className="hint">Shown on the big screen. No account, no email.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary push-down" disabled={busy}>
          {busy ? "Joining…" : "Join game"}
        </button>
      </form>
      {codeFromLink === "" && (
        <div className="host-entry">
          <p className="hint">Running an event?</p>
          <a className="button" href="/host">
            Create a game
          </a>
        </div>
      )}
    </main>
  );
}
