import { describe, expect, it, vi } from "vitest";
import { type AppFiles, loadDesignProperties } from "../../ClassSearcher/theme/loadDesignProperties";
import type { ModelElement } from "../../shared/rename/rewrite/elementWalker";
import { container, toggleOn, withDesign } from "./helpers/classBuilders";

const toggle = (name: string, cls: string) => JSON.stringify({ DivContainer: [{ name, type: "Toggle", class: cls }] });

// Serves the given files; an Error is thrown when its file is read.
function fakeFiles(contents: Record<string, string | Error>) {
  return {
    getFiles: vi.fn(async (filter: string) => Object.keys(contents).filter((path) => path.startsWith(filter.includes("/native/") ? "native/" : "web/"))),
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
  it("reads the design properties of every module", async () => {
    const files = fakeFiles({ "web/a.json": toggle("Card", "card"), "web/b.json": toggle("Shadow", "shadow") });
    const loaded = await loadDesignProperties(files);
    expect(files.getFiles).toHaveBeenCalledWith("themesource/*/web/design-properties.json");
    expect(files.getFiles).toHaveBeenCalledWith("themesource/*/native/design-properties.json");
    expect(loaded).toMatchObject({ filesRead: 2, failedFiles: [] });
    const el = withDesign(container("c1"), toggleOn("Card"), toggleOn("Shadow")) as ModelElement;
    expect(loaded.designProperties.web.classesOf(el).map((added) => added.classes)).toEqual(["card", "shadow"]);
  });

  it("keeps web and native apart", async () => {
    const loaded = await loadDesignProperties(fakeFiles({ "web/a.json": toggle("Card", "card"), "native/a.json": toggle("Card", "cardNative") }));
    const el = withDesign(container("c1"), toggleOn("Card")) as ModelElement;
    expect(loaded.designProperties.web.classesOf(el).map((added) => added.classes)).toEqual(["card"]);
    expect(loaded.designProperties.native.classesOf(el).map((added) => added.classes)).toEqual(["cardNative"]);
    expect(loaded.filesRead).toBe(2);
  });

  it("reads the other files when some can't be read or parsed", async () => {
    const loaded = await loadDesignProperties(fakeFiles({ "web/a.json": new Error("denied"), "native/b.json": "{", "web/c.json": toggle("Card", "card") }));
    expect(loaded.filesRead).toBe(1);
    expect([...loaded.failedFiles].sort()).toEqual(["native/b.json", "web/a.json"]);
    expect(loaded.designProperties.web.isEmpty).toBe(false);
  });

  it("is empty when there are no files or listing them fails", async () => {
    const listing: AppFiles = { getFiles: async () => Promise.reject(new Error("no access")), getFile: async () => "" };
    for (const files of [fakeFiles({}), listing]) {
      const loaded = await loadDesignProperties(files);
      expect(loaded).toMatchObject({ filesRead: 0, failedFiles: [] });
      expect([loaded.designProperties.web.isEmpty, loaded.designProperties.native.isEmpty]).toEqual([true, true]);
    }
  });
});
