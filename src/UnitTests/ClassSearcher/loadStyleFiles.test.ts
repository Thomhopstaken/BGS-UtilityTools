import { afterEach, describe, expect, it, vi } from "vitest";
import { GLOBS, loadStyleFiles, loadStyleFolders } from "../../ClassSearcher/styles/loadStyleFiles";

const THEME = "theme/web/main.scss";
const DEEP = "themesource/atlas_core/web/core/_legacy/bootstrap/_bootstrap.scss";
const PLAIN = "themesource/project/web/extra.css";

// The glob as a regular expression: "*" is one name, "**" any number of folders, also none.
const matches = (glob: string, path: string) =>
  new RegExp(`^${glob.replace(/\./g, "\\.").replace(/\*\*\/|\*/g, (star) => (star === "*" ? "[^/]*" : "(.+/)?"))}$`).test(path);

// Serves the given files; an Error is thrown when its file is read. Globs in failing can't be listed.
function fakeFiles(contents: Record<string, string | Error>, failing: readonly string[] = []) {
  return {
    getFiles: vi.fn(async (filter: string) => {
      if (failing.includes(filter)) {
        throw new Error("bad glob");
      }
      return Object.keys(contents).filter((path) => matches(filter, path));
    }),
    getFile: vi.fn(async (path: string) => {
      const content = contents[path];
      if (content instanceof Error) {
        throw content;
      }
      return content;
    }),
  };
}

const pathsOf = (files: readonly { path: string }[]) => files.map((file) => file.path).sort();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadStyleFiles", () => {
  it("reads the CSS and SCSS files of theme and themesource at any depth, each once", async () => {
    const files = fakeFiles({ [THEME]: ".a {}", "theme/root.css": "", [DEEP]: ".b {}", [PLAIN]: ".c {}", "theme/web/settings.json": "{}", "other/x.css": "" });
    const loaded = await loadStyleFiles(files);
    expect(pathsOf(loaded.files)).toEqual(["theme/root.css", THEME, DEEP, PLAIN].sort());
    expect(loaded.files.find((file) => file.path === THEME)?.content).toBe(".a {}");
    expect(loaded.failedFiles).toEqual([]);
    expect(files.getFile).toHaveBeenCalledTimes(4);
  });

  it("reads a path that is listed twice once", async () => {
    const files = { ...fakeFiles({ [THEME]: ".a {}" }), getFiles: vi.fn(async () => [THEME]) };
    expect(pathsOf((await loadStyleFiles(files)).files)).toEqual([THEME]);
    expect(files.getFile).toHaveBeenCalledTimes(1);
  });

  it("still reads the files of the other globs when one can't be listed, and logs it", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const loaded = await loadStyleFiles(fakeFiles({ [THEME]: "", [DEEP]: "", [PLAIN]: "" }, ["theme/**/*.scss"]));
    expect(pathsOf(loaded.files)).toEqual([DEEP, PLAIN].sort());
    const lines = info.mock.calls.map(([line]) => String(line));
    expect(lines).toContainEqual(expect.stringContaining("2 files listed, 1 of 4 globs failed"));
  });

  it("reads the other files when one can't be read", async () => {
    const loaded = await loadStyleFiles(fakeFiles({ [THEME]: new Error("denied"), [PLAIN]: ".c {}" }));
    expect(pathsOf(loaded.files)).toEqual([PLAIN]);
    expect(loaded.failedFiles).toEqual([THEME]);
  });

  it("reads more files than fit in one batch", async () => {
    const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`themesource/m${i}/web/main.scss`, ""]));
    expect((await loadStyleFiles(fakeFiles(many))).files).toHaveLength(120);
  });

  it("is empty without files, or when nothing can be listed", async () => {
    expect(await loadStyleFiles(fakeFiles({}))).toEqual({ files: [], failedFiles: [] });
    const nothing = fakeFiles({ [THEME]: "" }, GLOBS);
    expect(await loadStyleFiles(nothing)).toEqual({ files: [], failedFiles: [] });
  });
});

describe("loadStyleFolders", () => {
  it("gives the folders with their classes, and the files that failed", async () => {
    const loaded = await loadStyleFolders(fakeFiles({ [THEME]: ".a { &-b {} }", [PLAIN]: new Error("denied") }));
    expect(loaded.folders.map(({ name, files }) => [name, files.map(({ classes }) => classes)])).toEqual([["theme", [["a", "a-b"]]]]);
    expect(loaded.failedFiles).toEqual([PLAIN]);
  });
});
