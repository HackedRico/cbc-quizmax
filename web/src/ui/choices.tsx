import type { ReactElement } from "react";

const SHAPES: readonly ReactElement[] = [
  <polygon key="triangle" points="12,3 22,20 2,20" />,
  <polygon key="diamond" points="12,2 22,12 12,22 2,12" />,
  <circle key="circle" cx="12" cy="12" r="9" />,
  <rect key="square" x="4" y="4" width="16" height="16" rx="1" />,
];

export const LETTERS = ["A", "B", "C", "D"] as const;

export function ChoiceMark({ index }: { index: number }): ReactElement {
  return (
    <span className="choice-mark">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {SHAPES[index]}
      </svg>
      <span>{LETTERS[index]}</span>
    </span>
  );
}

export function choiceClass(index: number): string {
  return `choice choice-${index}`;
}
