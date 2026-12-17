import { describe, expect, it } from "vitest";
import { classRanges, expressionRanges, stringLiterals } from "../../ClassSearcher/search/classTokens";
import { part, whole } from "./helpers/classBuilders";

describe("classRanges", () => {
  it("finds the class among space-separated classes", () => {
    expect(classRanges("card card--highlight", whole("card--highlight"))).toEqual([[5, 20]]);
  });

  it("matches whole classes only when asked, with exact case", () => {
    expect(classRanges("card--big mycard Card", whole("card"))).toEqual([]);
  });

  it("finds every occurrence and splits on any whitespace", () => {
    expect(classRanges("card\n  x\tcard", whole("card"))).toEqual([
      [0, 4],
      [9, 13],
    ]);
  });

  it("shifts the ranges by the offset", () => {
    expect(classRanges("a card", whole("card"), 10)).toEqual([[12, 16]]);
  });

  it("finds nothing in an empty field", () => {
    expect(classRanges("", whole("card"))).toEqual([]);
    expect(classRanges("", part("card"))).toEqual([]);
  });

  it("finds a part anywhere in a class, with exact case", () => {
    const classes = "card card--big card-small discard Card CARD--big";
    expect(classRanges(classes, part("card"))).toEqual([
      [0, 4],
      [5, 9],
      [15, 19],
      [29, 33],
    ]);
    expect(classRanges(classes, part("--big"))).toEqual([
      [9, 14],
      [43, 48],
    ]);
  });

  it("finds a part more than once in one class, without overlap, and shifts the ranges", () => {
    expect(classRanges("x card-card", part("card"), 10)).toEqual([
      [12, 16],
      [17, 21],
    ]);
    expect(classRanges("aaa", part("aa"))).toEqual([[0, 2]]);
  });

  it("doesn't find a part across two classes", () => {
    expect(classRanges("my card", part("mycard"))).toEqual([]);
  });
});

describe("stringLiterals", () => {
  it("returns the contents of each literal without the quotes", () => {
    const expression = "if $x then 'a b' else ''";
    expect(stringLiterals(expression).map(([s, e]) => expression.slice(s, e))).toEqual(["a b", ""]);
  });

  it("reads '' and \\' as escaped quotes inside a literal", () => {
    const expression = "'it''s card' + 'x\\'s card'";
    expect(stringLiterals(expression).map(([s, e]) => expression.slice(s, e))).toEqual(["it''s card", "x\\'s card"]);
  });

  it("runs an unclosed literal to the end", () => {
    const expression = "'card";
    expect(stringLiterals(expression).map(([s, e]) => expression.slice(s, e))).toEqual(["card"]);
  });

  it("finds none without quotes", () => {
    expect(stringLiterals("$currentObject/Class")).toEqual([]);
  });
});

describe("expressionRanges", () => {
  it("finds the class inside the literals of an if/else", () => {
    const expression = "if $currentObject/IsUrgent then 'card--highlight card--urgent' else ''";
    expect(expressionRanges(expression, whole("card--highlight"))).toEqual([[33, 48]]);
  });

  it("ignores text outside the literals, such as attribute names", () => {
    expect(expressionRanges("if $card then 'x' else 'y'", part("card"))).toEqual([]);
  });

  it("finds only the quoted part of a class built from parts", () => {
    expect(expressionRanges("'card--' + $Status", part("card--active"))).toEqual([]);
    expect(expressionRanges("'card--' + $Status", part("card"))).toEqual([[1, 5]]);
  });

  it("finds the class in every literal", () => {
    expect(expressionRanges("if $a then 'card' else 'card big'", whole("card"))).toEqual([
      [12, 16],
      [24, 28],
    ]);
  });
});
