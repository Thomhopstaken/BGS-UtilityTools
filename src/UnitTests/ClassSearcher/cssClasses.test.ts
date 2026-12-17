import { describe, expect, it } from "vitest";
import { classNamesOf } from "../../ClassSearcher/styles/cssClasses";

describe("classNamesOf", () => {
  it.each([
    ["plain CSS, sorted and each once", ".b {} .a.b > .c, div.d:hover { color: red }", ["a", "b", "c", "d"]],
    ["hyphens, underscores and digits", ".card--big_2 {} ._x {} .-y {} .--z {}", ["_x", "--z", "-y", "card--big_2"]],
    ["classes inside :not and :is", ".a:not(.b, .c) { &-x {} } .d:is(.e, .f), .g {}", ["a", "b", "c", "d", "e", "f", "g"]],
    ["escaped characters", ".w-1\\/2 {} .sm\\:flex {}", ["sm:flex", "w-1/2"]],
    ["a minified file", ".a{color:red}.b{margin:.5em}", ["a", "b"]],
    ["a file that starts with a BOM", "﻿.a {}", ["a"]],
  ])("finds %s", (_, content, names) => {
    expect([...classNamesOf(content)].sort()).toEqual([...names].sort());
  });

  it.each([
    ["nested selectors", ".a { .b { .c {} } > .d {} }", ["a", "b", "c", "d"]],
    ["a suffix on the parent", ".card { &--big { &-x {} } &__title {} }", ["card", "card__title", "card--big", "card--big-x"]],
    ["a suffix on every parent", ".a, .b .c { &-x {} }", ["a", "a-x", "b", "c", "c-x"]],
    ["& with another class, a pseudo class or a parent", ".a { &.b {} &:hover { &.c {} } .d & { &-x {} } }", ["a", "a-x", "b", "c", "d"]],
    ["selectors inside at-rules", ".a { @media (min-width: 1px) { &-x {} .b {} } @include up(md) { &-y {} } @if $z { &-z {} } }", ["a", "a-x", "a-y", "a-z", "b"]],
    ["selectors after @at-root", ".a { @at-root .b { &-x {} } @at-root #{&}-y {} @at-root (without: media) { &-z {} } }", ["a", "a-y", "a-z", "b", "b-x"]],
    ["nested properties", ".a { font: { family: x; } &-x {} }", ["a", "a-x"]],
    ["classes in a mixin, without its unknown parent", "@mixin m { &--x {} .b { &-y {} } } .a {}", ["a", "b", "b-y"]],
  ])("resolves %s", (_, content, names) => {
    expect([...classNamesOf(content)].sort()).toEqual([...names].sort());
  });

  it.each([
    ["comments", "/* .a {} */ // .b {}\n/* } */ .ok {} /* .c {"],
    ["quoted text", ".ok { content: '} .a {'; background: \".b { \\\" .c {\"; }"],
    ["url(…), also with //", ".ok { background: url(https://x.com/a.b{.png); src: url( '.c {' ) }"],
    ["property values and file names", "@import 'a.css'; .ok { margin: .5em; width: 1.5px; }"],
    ["attribute values", ".ok[href$=.pdf] {} .ok[class*='.a'] {}"],
    ["@extend and placeholders", "%base { &-x {} } .ok { @extend .btn; @extend %base; }"],
    ["names that SCSS generates, and what is built on them", "@each $i in 1, 2 { .col-#{$i} { &-x {} } .#{$prefix}-a {} } .ok {}"],
    ["keyframes and variables with a map", "$map: (a: .b, c: d); @keyframes k { 0% { top: 0 } 50.5% { top: 1px } } .ok {}"],
  ])("leaves out %s", (_, content) => {
    expect(classNamesOf(content)).toEqual(["ok"]);
  });

  it("handles unbalanced blocks and an empty file", () => {
    expect(classNamesOf("} } .a { .b {")).toEqual(["a", "b"]);
    expect(classNamesOf(".a #{$x")).toEqual([]);
    expect(classNamesOf("")).toEqual([]);
  });
});
