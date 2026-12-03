import type { ReactElement } from "react";

const SHAPES: readonly ReactElement[] = [
  <polygon key="triangle" points="12,3 22,20 2,20" />,
  <polygon key="diamond" points="12,2 22,12 12,22 2,12" />,
  <circle key="circle" cx="12" cy="12" r="9" />,
  <rect key="square" x="4" y="4" width="16" height="16" rx="1" />,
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
