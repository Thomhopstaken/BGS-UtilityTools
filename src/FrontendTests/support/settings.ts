// What a front-end run needs to know; set as environment variables.
export type Settings = {
  // The debugging port of the Studio Pro the front-end setup starts, 8910 unless changed.
  readonly port: number;
  // A class the open app uses, for the ClassSearcher results.
  readonly className: string;
};

export function readSettings(env: Readonly<Record<string, string | undefined>>): Settings {
  return { port: readPort(env, "BGS_DEBUG_PORT", "8910"), className: env.BGS_TEST_CLASS?.trim() || "card" };
}

// Also used by the rename tests, which start their own Studio Pro on another port.
export function readPort(env: Readonly<Record<string, string | undefined>>, name: string, fallback: string): number {
  const port = Number(env[name] ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} is not a port: ${env[name]}`);
  }
  return port;
}
