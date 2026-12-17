// Stands for a "#{…}" whose value isn't known.
const UNKNOWN = "\u0000";

// One "." and the class name after it, as written in a selector.
const CLASS = /\.((?:--|-?(?:[_a-z\u0000\u0080-￿]|\\.))(?:[\w\u0000\u0080-￿-]|\\.)*)/gi;
const CLASS_AT_END = new RegExp(`${CLASS.source}$`, "i");

// The class names in the selectors of one CSS or SCSS file, sorted, each once. Nested SCSS selectors are resolved:
// ".card { &--big {} }" gives "card" and "card--big". Names with "#{…}" are left out, as their value isn't known, so
// classes made by SCSS loops aren't found.
export function classNamesOf(content: string): string[] {
  const text = withoutInterpolation(withoutCommentsAndText(content));
  const names = new Set<string>();
  // Per open block: how its selectors end, which is all that "&" needs (".a .card" ends with ".card").
  const blocks: string[][] = [[""]];
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === "{") {
      blocks.push(openBlock(text.slice(start, at).trim(), blocks[blocks.length - 1], names));
    } else if (char === "}" && blocks.length > 1) {
      blocks.pop();
    }
    if (char === "{" || char === "}" || char === ";") {
      start = at + 1;
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en"));
}

// Adds the classes of a block's selectors to names; returns how the selectors end.
function openBlock(header: string, parents: string[], names: Set<string>): string[] {
  // A mixin is used elsewhere, so its "&" isn't known here.
  if (/^@(mixin|function)\b/.test(header)) {
    return [""];
  }
  const atRoot = /^@at-root\s+(?!\()/.exec(header);
  // @media, @include, @if …, and nested properties ("font: {") keep the selectors around them.
  if ((header.startsWith("@") && atRoot === null) || header.endsWith(":")) {
    return parents;
  }
  const ends = new Set<string>();
  for (const selector of splitSelectors(atRoot === null ? header : header.slice(atRoot[0].length))) {
    for (const parent of parents) {
      // Attribute values aren't classes: [href$=.pdf].
      const resolved = selector.replace(/\[[^\]]*\]/g, "[]").replaceAll("&", () => parent);
      for (const [, name] of resolved.matchAll(CLASS)) {
        if (!name.includes(UNKNOWN)) {
          names.add(name.replace(/\\(.)/g, "$1"));
        }
      }
      ends.add(CLASS_AT_END.exec(resolved)?.[0] ?? "");
    }
  }
  return [...ends];
}

// Splits on the commas outside parentheses: ".a, .b:is(.c, .d)" has two selectors.
function splitSelectors(header: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < header.length; at++) {
    if (header[at] === "(") {
      depth++;
    } else if (header[at] === ")") {
      depth--;
    } else if (header[at] === "," && depth === 0) {
      selectors.push(header.slice(start, at).trim());
      start = at + 1;
    }
  }
  selectors.push(header.slice(start).trim());
  return selectors.filter((selector) => selector !== "");
}

// Comments and url(…) go, quoted text becomes "": none of them hold classes, but they can hold braces and dots.
function withoutCommentsAndText(content: string): string {
  return content.replace(
    /\/\*[\s\S]*?(?:\*\/|$)|\burl\(\s*[^"'\s)][^)]*\)|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?/gi,
    (found) => (found.startsWith('"') || found.startsWith("'") ? '""' : " "),
  );
}

// "#{&}" is the same as "&"; every other "#{…}" becomes UNKNOWN.
function withoutInterpolation(content: string): string {
  let result = "";
  let at = 0;
  for (let open = content.indexOf("#{"); open !== -1; open = content.indexOf("#{", at)) {
    let end = open + 2;
    for (let depth = 1; end < content.length && depth > 0; end++) {
      depth += content[end] === "{" ? 1 : content[end] === "}" ? -1 : 0;
    }
    result += content.slice(at, open) + (/^#\{\s*&\s*\}$/.test(content.slice(open, end)) ? "&" : UNKNOWN);
    at = end;
  }
  return result + content.slice(at);
}
