import { type ReactElement, useEffect, useRef, useState } from "react";
import { clearHostToken } from "../../lib/session.ts";
import type { HostedGame, Pack } from "../../lib/contract.ts";
import type { HostGame } from "./useHostGame.ts";

export type MenuView = "actions" | "packs";

const RESET_NOTE = "Scores reset to zero. Players stay in the game, and the code stays the same.";

/** Ask before ending the game, then delete it and forget the host token. */
export async function confirmEndGame(game: HostGame): Promise<void> {
  if (!confirm("End the game and delete every player and answer? This cannot be undone.")) return;
  if (await game.end()) clearHostToken();
}

/** Ask the host to confirm a restart with the same questions. */
export function askPlayAgain(): boolean {
  return confirm(`Play again from question 1 with the same questions? ${RESET_NOTE}`);
}

export function HostMenu({
  game,
  state,
  view,
  onView,
  onClose,
}: {
  game: HostGame;
  state: HostedGame;
  view: MenuView | null;
  onView: (view: MenuView) => void;
  onClose: () => void;
}): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (view && !element.open) element.showModal();
    if (!view && element.open) element.close();
    setError(null);
  }, [view]);

  const closed = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };

  const finish = (failure: string | null) => {
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <dialog ref={dialog} className="host-menu" aria-labelledby="host-menu-title" onClose={closed}>
      {view === "packs" ? (
        <PackPicker game={game} onBack={() => onView("actions")} onDone={finish} />
      ) : (
        <div className="menu-body">
          <h2 id="host-menu-title">Host menu</h2>
          <p className="muted">
            {state.title}, code {state.code}
          </p>
          <ul className="menu-actions">
            {state.phase !== "lobby" && (
              <MenuAction
                label="Restart this quiz"
                detail="Back to the lobby with the same questions."
                disabled={game.busy}
                onClick={async () => {
                  if (askPlayAgain()) finish(await game.restart(null));
                }}
              />
            )}
            <MenuAction label="Switch pack" detail="Pick other questions and go back to the lobby." onClick={() => onView("packs")} />
            <MenuAction
              label="End game and delete data"
              detail="Phones show that the game has ended."
              danger
              disabled={game.busy}
              onClick={() => void confirmEndGame(game)}
            />
          </ul>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </dialog>
  );
}

function MenuAction({
  label,
  detail,
  danger = false,
  disabled = false,
  onClick,
}: {
  label: string;
  detail: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => unknown;
}): ReactElement {
  return (
    <li>
      <button type="button" className={danger ? "menu-action danger" : "menu-action"} disabled={disabled} onClick={onClick}>
        <strong>{label}</strong>
        <span>{detail}</span>
      </button>
    </li>
  );
}

function PackPicker({
  game,
  onBack,
  onDone,
}: {
  game: HostGame;
  onBack: () => void;
  onDone: (failure: string | null) => void;
}): ReactElement {
  const [packs, setPacks] = useState<Pack[] | string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void game.listPacks().then((result) => {
      if (current) setPacks(result);
    });
    return () => {
      current = false;
    };
  }, [game.listPacks]);

  const pick = async (pack: Pack) => {
    if (!confirm(`Switch to ${pack.title} with ${pack.question_count} questions? ${RESET_NOTE}`)) return;
    const failure = await game.restart(pack.id);
    if (failure) setError(failure);
    else onDone(null);
  };

  return (
    <div className="menu-body">
      <h2 id="host-menu-title">Switch pack</h2>
      <p className="muted">The game goes back to the lobby with the pack you pick.</p>
      {packs === null && <p className="muted">Loading packs…</p>}
      {typeof packs === "string" && (
        <p className="error" role="alert">
          {packs}
        </p>
      )}
      {Array.isArray(packs) && packs.length === 0 && (
        <p className="muted">No packs are loaded. Load one with `npm run packs:load`.</p>
      )}
      {Array.isArray(packs) && packs.length > 0 && (
        <ul className="menu-actions">
          {packs.map((pack) => (
            <MenuAction
              key={pack.id}
              label={pack.title}
              detail={`${pack.question_count} ${pack.question_count === 1 ? "question" : "questions"}`}
              disabled={game.busy}
              onClick={() => void pick(pack)}
            />
          ))}
        </ul>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button" onClick={onBack}>
        Back
      </button>
    </div>
  );
}
