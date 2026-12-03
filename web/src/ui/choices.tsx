import type { ReactElement } from "react";

const SHAPES: readonly ReactElement[] = [
  <polygon key="sparkle" points="12,1 15.2,8.8 23,12 15.2,15.2 12,23 8.8,15.2 1,12 8.8,8.8" />,
  <polygon key="hexagon" points="12,1.5 21.5,7 21.5,17 12,22.5 2.5,17 2.5,7" />,
  <path key="bubble" d="M5 2.5h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-5.5 4.5v-4.5H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z" />,
  <g key="chip">
    <rect x="5.5" y="5.5" width="13" height="13" rx="2" />
    <rect x="8" y="1.5" width="2" height="3.5" rx=".6" />
    <rect x="11" y="1.5" width="2" height="3.5" rx=".6" />
    <rect x="14" y="1.5" width="2" height="3.5" rx=".6" />
    <rect x="8" y="19" width="2" height="3.5" rx=".6" />
    <rect x="11" y="19" width="2" height="3.5" rx=".6" />
    <rect x="14" y="19" width="2" height="3.5" rx=".6" />
    <rect x="1.5" y="8" width="3.5" height="2" rx=".6" />
    <rect x="1.5" y="11" width="3.5" height="2" rx=".6" />
    <rect x="1.5" y="14" width="3.5" height="2" rx=".6" />
    <rect x="19" y="8" width="3.5" height="2" rx=".6" />
    <rect x="19" y="11" width="3.5" height="2" rx=".6" />
    <rect x="19" y="14" width="3.5" height="2" rx=".6" />
  </g>,
];

export const LETTERS = ["A", "B", "C", "D"] as const;

function toneClass(index: number): string {
  return `tone-${index}`;
}

function Shape({ index, className }: { index: number; className?: string }): ReactElement {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[index]}
    </svg>
  );
}

export function ChoiceFace({ index, text }: { index: number; text: string }): ReactElement {
  return (
    <>
      <Shape index={index} className="choice-art" />
      <span className="choice-mark">
        <Shape index={index} />
        <span>{LETTERS[index]}</span>
      </span>
      <span className="choice-text">{text}</span>
    </>
  );
}

export function choiceClass(index: number): string {
  return `choice ${toneClass(index)}`;
}

export function ShapeSet({ className }: { className: string }): ReactElement {
  return (
    <span className={`shape-set ${className}`} aria-hidden="true">
      {SHAPES.map((_, index) => (
        <Shape key={index} index={index} className={toneClass(index)} />
      ))}
    </span>
  );
}

export function Brand({ title }: { title?: string }): ReactElement {
  return (
    <span className="brand">
      <ShapeSet className="inline" />
      <span>Quizmax</span>
      {title && <span className="brand-title">{title}</span>}
    </span>
  );
}

/** Show a countdown number inside the next answer shape, so each second looks different. */
export function Countdown({ seconds }: { seconds: number }): ReactElement {
  const shown = Math.max(1, seconds);
  const index = shown % SHAPES.length;
  return (
    <strong key={shown} className={`countdown ${toneClass(index)}`} role="timer">
      <Shape index={index} />
      <span>{shown}</span>
    </strong>
  );
}
