const SUFFIXES = new Intl.PluralRules("en-US", { type: "ordinal" });
const ENDINGS: Record<Intl.LDMLPluralRule, string> = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" };

export function ordinal(n: number): string {
  return `${n}${ENDINGS[SUFFIXES.select(n)]}`;
}
