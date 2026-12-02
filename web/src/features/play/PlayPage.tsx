import { type ReactElement, useEffect } from "react";
import { rpc } from "../../lib/api.ts";
import { navigate } from "../../lib/navigate.ts";
import { clearPlayerSession, type PlayerSession, readPlayerSession } from "../../lib/session.ts";
import { Brand, ChoiceMark, Countdown, ShapeSet, choiceClass } from "../../ui/choices.tsx";
import { ordinal } from "../../ui/ordinal.ts";
import { useNow } from "../../ui/useNow.ts";
import { deriveScreen, type Screen } from "./screen.ts";
import { usePlayerGame } from "./usePlayerGame.ts";

export function PlayPage(): ReactElement {
  const session = readPlayerSession();
  useEffect(() => {
    if (!session) navigate("/");
  }, [session]);
  return session ? <PlayerGameView session={session} /> : <></>;
}

function PlayerGameView({ session }: { session: PlayerSession }): ReactElement {
  const game = usePlayerGame(session.token, rpc);
  const now = useNow(game.clock);
  const screen = game.state ? deriveScreen(game.state, now, game.pending) : null;
  const progress = screen && "position" in screen ? `${screen.position + 1} of ${screen.questionCount}` : null;

  return (
    <main className="phone">
      <header className="phone-bar">
        <Brand />
        <span className="muted">{progress ?? session.nickname}</span>
      </header>
      {game.offline && (
        <p className="banner" role="status">
          Reconnecting. Your answers are saved.
        </p>
      )}
      <section className="phone-body" aria-live="polite">
        {screen ? <PhoneScreen screen={screen} onPick={game.submit} /> : <p className="lede">Connecting to the game…</p>}
      </section>
    </main>
  );
}

function PhoneScreen({ screen, onPick }: { screen: Screen; onPick: (choice: number) => void }): ReactElement {
  switch (screen.kind) {
    case "lobby":
      return (
        <div className="stack center">
          <div className="check-badge" aria-hidden="true">
            ✓
          </div>
          <h1>You're in, {screen.nickname}</h1>
          <p className="lede">Watch the big screen. The quiz starts when the host is ready.</p>
          <div className="card">
            <strong className="big-number">{screen.playerCount}</strong>
            <span className="lede">players in game {screen.code}</span>
          </div>
        </div>
      );
    case "getReady":
      return (
        <div className="stack center">
          <p className="eyebrow">Question {screen.position + 1}</p>
          <h1>Get ready</h1>
          <Countdown seconds={screen.secondsLeft} />
        </div>
      );
    case "question":
      return (
        <div className="stack fill">
          <div className="row">
            <p className="eyebrow">Question {screen.position + 1}</p>
            <span className="pill">{screen.secondsLeft}s left</span>
          </div>
          <h1 className="prompt">{screen.prompt}</h1>
          <div className={`choice-grid count-${screen.choices.length}`}>
            {screen.choices.map((text, index) => (
              <button key={index} type="button" className={choiceClass(index)} onClick={() => onPick(index)}>
                <ChoiceMark index={index} />
                <span className="choice-text">{text}</span>
              </button>
            ))}
          </div>
        </div>
      );
    case "sent":
      return (
        <div className="stack center">
          <p className="eyebrow">Question {screen.position + 1}</p>
          <h1>{screen.confirmed ? "Answer locked in" : "Sending your answer…"}</h1>
          <div className={`${choiceClass(screen.choice)} picked`}>
            <ChoiceMark index={screen.choice} />
            <span className="choice-text">{screen.choiceText}</span>
          </div>
          <p className="lede">Eyes on the big screen for the answer.</p>
        </div>
      );
    case "timeUp":
      return (
        <div className="stack center">
          <h1>{screen.tooLate ? "Too late" : "Time's up"}</h1>
          <p className="lede">{screen.tooLate ? "Your answer arrived after time ran out." : "No answer this round."}</p>
        </div>
      );
    case "result": {
      const correct = screen.choice === screen.answer;
      return (
        <div className="stack center">
          <div className={correct ? "result-badge good" : "result-badge"}>{correct ? "Correct" : screen.choice === null ? "No answer" : "Not quite"}</div>
          <h1>{correct ? `+${screen.points} points` : "0 points"}</h1>
          {!correct && (
            <>
              <p className="lede">The answer was</p>
              <div className={`${choiceClass(screen.answer)} answer-tile`}>
                <ChoiceMark index={screen.answer} />
                <span className="choice-text">{screen.answerText}</span>
              </div>
            </>
          )}
          <div className="card row">
            <div>
              <strong className="big-number">{ordinal(screen.rank)}</strong>
              <span className="lede">place</span>
            </div>
            <div>
              <strong className="big-number">{screen.total}</strong>
              <span className="lede">points</span>
            </div>
          </div>
        </div>
      );
    }
    case "final":
      return (
        <div className="stack center">
          <ShapeSet className="hero" />
          <p className="eyebrow">Final results</p>
          <h1>You finished {ordinal(screen.rank)}</h1>
          <strong className="big-number">{screen.total} points</strong>
          <p className="lede">Thanks for playing, {screen.nickname}.</p>
        </div>
      );
    case "gone":
      return <LeaveScreen title="This game has ended" body="The host closed the game and deleted its data." />;
    case "kicked":
      return <LeaveScreen title="You were removed" body="The host removed you from this game." />;
    default: {
      const exhaustive: never = screen;
      return exhaustive;
    }
  }
}

function LeaveScreen({ title, body }: { title: string; body: string }): ReactElement {
  const leave = () => {
    clearPlayerSession();
    navigate("/");
  };
  return (
    <div className="stack center">
      <h1>{title}</h1>
      <p className="lede">{body}</p>
      <button type="button" className="button primary" onClick={leave}>
        Join another game
      </button>
    </div>
  );
}
