import { type FormEvent, type ReactElement, useRef, useState } from "react";
import { rpc } from "../../lib/api.ts";
import { createdGameSchema, ORGANIZER_PASSCODE_MIN_LENGTH, type Pack, packListSchema } from "../../lib/contract.ts";
import type { RpcResult } from "../../lib/rpc.ts";

const OFFLINE_MESSAGE = "Can't reach the game server. Check the Wi-Fi and try again.";
const UNREAD_GAME_MESSAGE =
  "The game may have started, but this screen could not read the reply. Reload the page. If the code is then in use, end that game with npm run game:delete.";
const SHORT_PASSCODE_MESSAGE = `The organizer passcode has at least ${ORGANIZER_PASSCODE_MIN_LENGTH} characters. Check that you copied all of it.`;

type Step = { kind: "passcode" } | { kind: "pack"; passcode: string; packs: Pack[] };

/** Ask for the organizer passcode, then create a game from a loaded pack and hand its host token to `onStarted`. */
export function StartGame({ onStarted }: { onStarted: (hostToken: string) => void }): ReactElement {
  const [step, setStep] = useState<Step>({ kind: "passcode" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function call(fn: string, args: Record<string, unknown>): Promise<unknown> {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const result = await rpc(fn, args);
    inFlight.current = false;
    setBusy(false);
    if (result.kind !== "ok") {
      setError(failureMessage(result));
      return undefined;
    }
    return result.data;
  }

  async function unlock(passcode: string): Promise<void> {
    if (passcode.length < ORGANIZER_PASSCODE_MIN_LENGTH) {
      setError(SHORT_PASSCODE_MESSAGE);
      return;
    }
    const data = await call("organizer_packs", { p_passcode: passcode });
    if (data === undefined) return;
    const packs = packListSchema.safeParse(data);
    if (!packs.success) {
      setError(OFFLINE_MESSAGE);
      return;
    }
    setStep({ kind: "pack", passcode, packs: packs.data });
  }

  async function start(passcode: string, packId: string, code: string): Promise<void> {
    const data = await call("create_game", { p_passcode: passcode, p_pack_id: packId, p_code: code === "" ? null : code });
    if (data === undefined) return;
    const created = createdGameSchema.safeParse(data);
    if (!created.success) {
      setError(UNREAD_GAME_MESSAGE);
      return;
    }
    setStep({ kind: "passcode" });
    onStarted(created.data.host_token);
  }

  return (
    <main className="phone join start-game">
      {step.kind === "passcode" ? (
        <PasscodeForm busy={busy} error={error} onSubmit={(passcode) => void unlock(passcode)} />
      ) : (
        <PackForm
          packs={step.packs}
          busy={busy}
          error={error}
          onBack={() => {
            setError(null);
            setStep({ kind: "passcode" });
          }}
          onSubmit={(packId, code) => void start(step.passcode, packId, code)}
        />
      )}
    </main>
  );
}

function PasscodeForm({
  busy,
  error,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  onSubmit: (passcode: string) => void;
}): ReactElement {
  const [passcode, setPasscode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit(passcode.trim());
  };

  return (
    <form className="stack fill" onSubmit={submit}>
      <h1>Start a game</h1>
      <p className="lede">Type the organizer passcode to pick a pack and open the projector screen. Do it before you connect the projector.</p>
      <label htmlFor="organizer-passcode">Organizer passcode</label>
      <input
        id="organizer-passcode"
        className="input"
        type="password"
        autoComplete="off"
        spellCheck={false}
        required
        value={passcode}
        onChange={(event) => setPasscode(event.target.value)}
      />
      <p className="hint">This screen never saves the passcode. On a laptop that isn't yours, don't let the browser save it either.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button primary push-down" disabled={busy}>
        {busy ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}

function PackForm({
  packs,
  busy,
  error,
  onBack,
  onSubmit,
}: {
  packs: Pack[];
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onSubmit: (packId: string, code: string) => void;
}): ReactElement {
  const [packId, setPackId] = useState(packs[0]?.id ?? "");
  const [code, setCode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && packId !== "") onSubmit(packId, code.replace(/\D/g, ""));
  };

  if (packs.length === 0) {
    return (
      <div className="stack fill">
        <h1>No packs yet</h1>
        <p className="lede">
          Load a pack with <code>npm run packs:load</code>, then come back to this screen.
        </p>
        <button type="button" className="button push-down" onClick={onBack}>
          Back
        </button>
      </div>
    );
  }

  return (
    <form className="stack fill" onSubmit={submit}>
      <h1>Pick a pack</h1>
      <fieldset className="pack-choices">
        <legend>Pack</legend>
        {packs.map((pack) => (
          <label key={pack.id} className="pack-choice">
            <input type="radio" name="pack" value={pack.id} checked={packId === pack.id} onChange={() => setPackId(pack.id)} />
            <strong>{pack.title}</strong>
            <span>
              {pack.question_count} {pack.question_count === 1 ? "question" : "questions"}
            </span>
          </label>
        ))}
      </fieldset>
      <label htmlFor="reserved-code">Game code, optional</label>
      <input
        id="reserved-code"
        className="input code-input"
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      <p className="hint">Leave it empty for a random code. Type your reserved code to keep the QR code on your slides working.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="push-down start-actions">
        <button type="button" className="button" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? "Starting…" : "Start game"}
        </button>
      </div>
    </form>
  );
}

function failureMessage(result: Exclude<RpcResult, { kind: "ok" }>): string {
  return result.kind === "rejected" ? result.message : OFFLINE_MESSAGE;
}
