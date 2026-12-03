import QRCode from "qrcode";
import { type ReactElement, useEffect, useState } from "react";
import { rpc } from "../../lib/api.ts";
import { clearHostToken, saveHostToken, takeHostToken } from "../../lib/session.ts";
import { Brand, ChoiceFace, Countdown, choiceClass } from "../../ui/choices.tsx";
import { ordinal } from "../../ui/ordinal.ts";
import { useNow } from "../../ui/useNow.ts";
import type { HostedGame, Leader } from "../../lib/contract.ts";
import { askPlayAgain, confirmEndGame, HostMenu, type MenuView } from "./HostMenu.tsx";
import { StartGame } from "./StartGame.tsx";
import { type HostGame, useHostGame } from "./useHostGame.ts";

const REPLACE_TOKEN_PROMPT =
  "This link opens a different game than the one this screen runs now. Switch this screen to the game in the link?";

export function HostPage(): ReactElement {
  const [token, setToken] = useState(() => takeHostToken(() => confirm(REPLACE_TOKEN_PROMPT)));
  if (!token) {
    return (
      <StartGame
        onStarted={(hostToken) => {
          saveHostToken(hostToken);
          setToken(hostToken);
        }}
      />
    );
  }
  return (
    <HostView
      key={token}
      token={token}
      onStartNew={() => {
        clearHostToken();
        setToken(null);
      }}
    />
  );
}

function HostView({ token, onStartNew }: { token: string; onStartNew: () => void }): ReactElement {
  const game = useHostGame(token, rpc);
  const now = useNow(game.clock);
  const state = game.state;
  const [menu, setMenu] = useState<MenuView | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (menu || event.repeat) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu("actions");
        return;
      }
      if (event.target instanceof HTMLButtonElement) return;
      if (event.key === " " || event.key === "ArrowRight" || event.key === "Enter") {
        event.preventDefault();
        game.advance();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [game.advance, menu]);

  if (!state) {
    return <main className="projector message">Connecting…</main>;
  }
  if (state.status === "gone") {
    return (
      <main className="projector message">
        <h1>This game is over</h1>
        <p className="lede">Its data is deleted.</p>
        <div className="start-actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              clearHostToken();
              location.assign("/");
            }}
          >
            Close
          </button>
          <button type="button" className="button primary" onClick={onStartNew}>
            Start a new game
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="projector">
      <header className="projector-bar">
        <Brand title={state.title} />
        <span className="bar-end">
          {game.actionError && (
            <span className="error" role="alert">
              {game.actionError}
            </span>
          )}
          {game.offline ? (
            <span className="muted">Reconnecting…</span>
          ) : (
            <span className="muted">
              Join at {location.host} with code <span className="code-chip">{formatCode(state.code)}</span>
            </span>
          )}
          <button type="button" className="menu-button" aria-haspopup="dialog" onClick={() => setMenu("actions")}>
            Host menu
          </button>
        </span>
      </header>
      <PhaseView game={game} state={state} now={now} onSwitchPack={() => setMenu("packs")} />
      <HostMenu game={game} state={state} view={menu} onView={setMenu} onClose={() => setMenu(null)} />
    </main>
  );
}

function PhaseView({
  game,
  state,
  now,
  onSwitchPack,
}: {
  game: HostGame;
  state: HostedGame;
  now: number;
  onSwitchPack: () => void;
}): ReactElement {
  switch (state.phase) {
    case "lobby":
      return <Lobby game={game} state={state} />;
    case "question":
      return <Question game={game} state={state} now={now} />;
    case "reveal":
      return <Reveal game={game} state={state} />;
    case "final":
      return <Podium game={game} leaders={state.leaders ?? []} onSwitchPack={onSwitchPack} />;
    default: {
      const exhaustive: never = state.phase;
      return exhaustive;
    }
  }
}

function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

function NextButton({ game, label }: { game: HostGame; label: string }): ReactElement {
  return (
    <button type="button" className="button primary next" disabled={game.busy} onClick={game.advance}>
      {label}
    </button>
  );
}

const BULK_REMOVE_SECONDS = 30;

function Lobby({ game, state }: { game: HostGame; state: HostedGame }): ReactElement {
  const joinUrl = `${location.origin}/?code=${state.code}`;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    void QRCode.toString(joinUrl, { type: "svg", margin: 1 }).then((svg) => setQr(`data:image/svg+xml,${encodeURIComponent(svg)}`));
  }, [joinUrl]);

  return (
    <section className="lobby">
      <div className="lobby-join">
        <p className="eyebrow">Join at {location.host}</p>
        <p className="code">{formatCode(state.code)}</p>
        {qr && <img className="qr" src={qr} alt={`QR code for ${joinUrl}`} />}
      </div>
      <div className="lobby-players">
        <h1>
          {state.player_count} {state.player_count === 1 ? "player" : "players"}
        </h1>
        <p className="hint">
          Click a name to remove it.{" "}
          <button
            type="button"
            className="link-button"
            disabled={game.busy}
            onClick={() => {
              if (confirm(`Remove every player who joined in the last ${BULK_REMOVE_SECONDS} seconds?`)) game.kickRecent(BULK_REMOVE_SECONDS);
            }}
          >
            Remove everyone from the last {BULK_REMOVE_SECONDS} seconds
          </button>
        </p>
        <ul className="names">
          {(state.lobby ?? []).map((player) => (
            <li key={player.id}>
              <button
                type="button"
                className="name"
                onClick={() => {
                  if (confirm(`Remove ${player.nickname}?`)) game.kick(player.id);
                }}
              >
                {player.nickname}
              </button>
            </li>
          ))}
        </ul>
        <div className="controls">
          <label className="toggle">
            <input type="checkbox" role="switch" checked={state.join_locked} onChange={(event) => game.setJoinLocked(event.target.checked)} />
            Close joining
          </label>
          <NextButton game={game} label="Start quiz" />
        </div>
      </div>
    </section>
  );
}

function Question({ game, state, now }: { game: HostGame; state: HostedGame; now: number }): ReactElement {
  const opensAt = state.opens_at ?? now;
  const closesAt = state.closes_at ?? now;
  const heading = `Question ${state.position + 1} of ${state.question_count}`;

  if (now < opensAt) {
    return (
      <section className="get-ready">
        <h1 className="eyebrow">{heading}</h1>
        <Countdown seconds={Math.ceil((opensAt - now) / 1000)} />
        <p className="lede">Get your phones ready</p>
      </section>
    );
  }

  const secondsLeft = Math.max(0, Math.ceil((closesAt - now) / 1000));
  const answered = state.answered ?? 0;
  const done = secondsLeft === 0 || (state.player_count > 0 && answered >= state.player_count);
  const remaining = done ? 0 : Math.min(1, (closesAt - now) / Math.max(1, closesAt - opensAt));
  return (
    <section className="question">
      <div className="row">
        <p className="eyebrow">{heading}</p>
        <span className={done ? "timer done" : "timer"}>{done ? "Time's up" : secondsLeft}</span>
      </div>
      <div className="fuse" aria-hidden="true">
        <span style={{ width: `${remaining * 100}%` }} />
      </div>
      <h1 className="prompt">{state.prompt}</h1>
      <ChoiceBoard choices={state.choices ?? []} answer={null} distribution={null} />
      <div className="controls">
        <span className="muted">
          {answered} of {state.player_count} answered
        </span>
        <NextButton game={game} label="Show answer" />
      </div>
    </section>
  );
}

function Reveal({ game, state }: { game: HostGame; state: HostedGame }): ReactElement {
  const last = state.position + 1 >= state.question_count;
  return (
    <section className="reveal">
      <div className="reveal-main">
        <p className="eyebrow">
          Question {state.position + 1} of {state.question_count}
        </p>
        <h1 className="prompt small">{state.prompt}</h1>
        <ChoiceBoard choices={state.choices ?? []} answer={state.answer} distribution={state.distribution} />
      </div>
      <aside className="leaders">
        <h2>Leaderboard</h2>
        <ol>
          {(state.leaders ?? []).map((leader, index) => (
            <li key={`${leader.nickname}-${index}`}>
              <span className="rank">{index + 1}</span>
              <span className="leader-name">{leader.nickname}</span>
              <strong>{formatPoints(leader.total)}</strong>
            </li>
          ))}
        </ol>
        <NextButton game={game} label={last ? "Final results" : "Next question"} />
      </aside>
    </section>
  );
}

function ChoiceBoard({
  choices,
  answer,
  distribution,
}: {
  choices: string[];
  answer: number | null;
  distribution: number[] | null;
}): ReactElement {
  const most = Math.max(1, ...(distribution ?? []));
  return (
    <div className={`choice-board count-${choices.length}`}>
      {choices.map((text, index) => {
        const dimmed = answer !== null && index !== answer;
        const votes = distribution?.[index];
        return (
          <div key={index} className={`${choiceClass(index)}${dimmed ? " dimmed" : ""}${index === answer ? " correct" : ""}`}>
            <ChoiceFace index={index} text={text} />
            {votes !== undefined && (
              <span className="votes">
                <span className="bar" style={{ width: `${(votes / most) * 100}%` }} />
                <strong>{votes}</strong>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}

function Podium({ game, leaders, onSwitchPack }: { game: HostGame; leaders: Leader[]; onSwitchPack: () => void }): ReactElement {
  const [first, second, third, ...runnersUp] = leaders;
  const [error, setError] = useState<string | null>(null);
  const playAgain = async () => {
    if (askPlayAgain()) setError(await game.restart(null));
  };
  return (
    <section className="podium">
      <h1>Final results</h1>
      <div className="steps">
        <Step leader={second} place={2} />
        <Step leader={first} place={1} />
        <Step leader={third} place={3} />
      </div>
      {runnersUp.length > 0 && (
        <ol className="runners-up" start={4}>
          {runnersUp.map((leader, index) => (
            <li key={`${leader.nickname}-${index}`}>
              <span className="rank">{ordinal(index + 4)}</span>
              <span className="leader-name">{leader.nickname}</span>
              <span className="leader-points">{formatPoints(leader.total)} pts</span>
            </li>
          ))}
        </ol>
      )}
      <div className="controls">
        {error ? (
          <span className="error" role="alert">
            {error}
          </span>
        ) : (
          <span className="muted">Everyone sees their own place on their phone.</span>
        )}
        <span className="podium-actions">
          <button type="button" className="button danger" disabled={game.busy} onClick={() => void confirmEndGame(game)}>
            End game and delete data
          </button>
          <button type="button" className="button" onClick={onSwitchPack}>
            Switch pack
          </button>
          <button type="button" className="button primary" disabled={game.busy} onClick={() => void playAgain()}>
            Play again
          </button>
        </span>
      </div>
    </section>
  );
}

function Step({ leader, place }: { leader: Leader | undefined; place: number }): ReactElement {
  return (
    <div className={`step place-${place}`}>
      <span className="step-name">{leader?.nickname ?? ""}</span>
      <span className="step-points">{leader ? `${formatPoints(leader.total)} pts` : ""}</span>
      <span className="step-block">{place}</span>
    </div>
  );
}
