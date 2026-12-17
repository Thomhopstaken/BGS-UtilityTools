import type { TextRange } from "../../shared/design/tree";

// What to look for; className is never empty (validation.ts).
export type SearchTerm = {
  readonly className: string;
  // false: also find className as part of a longer class (lead, 2026-12-17).
  readonly wholeClass: boolean;
};

// Where the term is in a space-separated class list, such as the Class field. Case-sensitive, like CSS: "card" doesn't
// match "Card". It matches inside "card--big" and "discard" unless wholeClass is on. offset shifts the ranges.
export function classRanges(classList: string, { className, wholeClass }: SearchTerm, offset = 0): TextRange[] {
  const ranges: TextRange[] = [];
  const pattern = /\S+/g;
  for (let match = pattern.exec(classList); match !== null; match = pattern.exec(classList)) {
    const name = match[0];
    if (wholeClass && name !== className) {
      continue;
    }
    for (let at = name.indexOf(className); at !== -1; at = name.indexOf(className, at + className.length)) {
      const start = offset + match.index + at;
      ranges.push([start, start + className.length]);
    }
  }
  return ranges;
}

// The contents of the '…' string literals in an expression, without the quotes. An unclosed literal runs to the end.
// UNVERIFIED: how Mendix escapes a quote inside a literal; both '' and \' are read as an escaped quote.
export function stringLiterals(expression: string): TextRange[] {
  const literals: TextRange[] = [];
  let at = 0;
  while (at < expression.length) {
    if (expression[at] !== "'") {
      at++;
      continue;
    }
    const start = at + 1;
    let end = start;
    while (end < expression.length) {
      if (expression[end] === "\\" && expression[end + 1] === "'") {
        end += 2;
      } else if (expression[end] === "'" && expression[end + 1] === "'") {
        end += 2;
      } else if (expression[end] === "'") {
        break;
      } else {
        end++;
      }
    }
    literals.push([start, Math.min(end, expression.length)]);
    at = end + 1;
  }
  return literals;
}

// Where the term is inside the expression's string literals (the Dynamic classes field).
// Of a class built from parts ('card--' + $Status), only the parts between quotes can be found.
export function expressionRanges(expression: string, term: SearchTerm): TextRange[] {
  return stringLiterals(expression).flatMap(([start, end]) => classRanges(expression.slice(start, end), term, start));
}
