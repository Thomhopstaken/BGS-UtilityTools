import { describe, expect, it, vi } from "vitest";
import { type AppFiles, loadDesignProperties } from "../../ClassSearcher/theme/loadDesignProperties";
import type { ModelElement } from "../../shared/rename/rewrite/elementWalker";
import { container, toggleOn, withDesign } from "./helpers/classBuilders";

const toggle = (name: string, cls: string) => JSON.stringify({ DivContainer: [{ name, type: "Toggle", class: cls }] });

// Serves the given files; an Error is thrown when its file is read.
function fakeFiles(contents: Record<string, string | Error>) {
  return {
    getFiles: vi.fn(async () => Object.keys(contents)),
    getFile: vi.fn(async (path: string) => {
      const content = contents[path];
      if (content instanceof Error) {
        throw content;
      }
      return content;
    }),
  } satisfies AppFiles;
}

describe("loadDesignProperties", () => {
  it("reads the web design properties of every module", async () => {
    const files = fakeFiles({ "a.json": toggle("Card", "card"), "b.json": toggle("Shadow", "shadow") });
    const loaded = await loadDesignProperties(files);
    expect(files.getFiles).toHaveBeenCalledWith("themesource/*/web/design-properties.json");
    expect(loaded).toMatchObject({ filesRead: 2, failedFiles: [] });
    const el = withDesign(container("c1"), toggleOn("Card"), toggleOn("Shadow")) as ModelElement;
    expect(loaded.designProperties.classesOf(el).map((added) => added.classes)).toEqual(["card", "shadow"]);
  });

  it("reads the other files when some can't be read or parsed", async () => {
    const loaded = await loadDesignProperties(fakeFiles({ "a.json": new Error("denied"), "b.json": "{", "c.json": toggle("Card", "card") }));
    expect(loaded.filesRead).toBe(1);
    expect([...loaded.failedFiles].sort()).toEqual(["a.json", "b.json"]);
    expect(loaded.designProperties.isEmpty).toBe(false);
  });

  it("is empty when there are no files or listing them fails", async () => {
    const listing: AppFiles = { getFiles: async () => Promise.reject(new Error("no access")), getFile: async () => "" };
    for (const files of [fakeFiles({}), listing]) {
      const loaded = await loadDesignProperties(files);
      expect(loaded).toMatchObject({ filesRead: 0, failedFiles: [] });
      expect(loaded.designProperties.isEmpty).toBe(true);
    }
  });
});
