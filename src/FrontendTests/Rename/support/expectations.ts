// Compares what a rename did with what cases.ts expects, so a failure says what went wrong and where.

// The renames of one module's items.
export function inModule(renames: Iterable<readonly [string, string]>, module: string): Map<string, string> {
  return new Map([...renames].filter(([from]) => from.startsWith(`${module}.`)));
}

// Names without a module, given in module.
export function qualify(names: Readonly<Record<string, string>>, module: string): Map<string, string> {
  return new Map(Object.entries(names).map(([from, to]) => [`${module}.${from}`, `${module}.${to}`]));
}

// One line per difference, empty when they match; typeOf adds the document type, so a skipped type is easy to see.
export function compareRenames(expected: ReadonlyMap<string, string>, actual: ReadonlyMap<string, string>, typeOf: (name: string) => string | undefined = () => undefined): string[] {
  const withType = (name: string) => {
    const type = typeOf(name);
    return type === undefined ? name : `${name} (${type.split("$").pop() ?? type})`;
  };
  const wrong = [...expected].flatMap(([from, to]) => {
    const got = actual.get(from);
    if (got === to) {
      return [];
    }
    return [`${withType(from)}: expected ${to}, ${got === undefined ? "not renamed" : `renamed to ${got}`}`];
  });
  const extra = [...actual].filter(([from]) => !expected.has(from)).map(([from, to]) => `${withType(from)}: not expected, renamed to ${to}`);
  console.info(`expectations: ${expected.size} renames expected, ${actual.size} done, ${wrong.length + extra.length} differences`);
  return [...wrong, ...extra];
}

// Every local name of a module's documents, once each.
export function localNamesOf(localNames: ReadonlyMap<string, readonly string[]>, module: string): Set<string> {
  return new Set([...localNames].filter(([document]) => document.startsWith(`${module}.`)).flatMap(([, declared]) => declared));
}

// The local names of a module's documents that contain text, case-sensitively, sorted.
export function localNamesWith(localNames: ReadonlyMap<string, readonly string[]>, module: string, text: string): string[] {
  return [...localNamesOf(localNames, module)].filter((name) => name.includes(text)).sort();
}
