import { describe, expect, it } from "vitest";
import { classGroups, classOfValue, styleFolders } from "../../ClassSearcher/styles/styleFolders";

const file = (path: string, content = ".x {}") => ({ path, content });

describe("styleFolders", () => {
  it("gives theme first, then the module folders by name", () => {
    const folders = styleFolders([file("themesource/sales/web/main.scss"), file("themesource/atlas_core/web/a.css"), file("theme/web/main.scss"), file("theme/root.css")]);
    expect(folders.map(({ id, name }) => [id, name])).toEqual([
      ["theme", "theme"],
      ["themesource/atlas_core", "atlas_core"],
      ["themesource/sales", "sales"],
    ]);
    expect(folders[0].files.map(({ label }) => label)).toEqual(["main.scss", "root.css"]);
  });

  it("sorts the files, with their classes", () => {
    const [folder] = styleFolders([file("themesource/a/web/b.scss", ".z {} .y {}"), file("themesource/a/web/core/a.scss", ".c { &-d {} }")]);
    expect(folder.files).toEqual([
      { path: "themesource/a/web/core/a.scss", label: "a.scss", classes: ["c", "c-d"] },
      { path: "themesource/a/web/b.scss", label: "b.scss", classes: ["y", "z"] },
    ]);
  });

  it("leaves out files without classes, folders without any, and files right in themesource", () => {
    const folders = styleFolders([file("themesource/a/web/main.scss", "$x: 1;"), file("themesource/b/web/main.scss", "h1 {}"), file("themesource/b/web/x.scss"), file("themesource/y.scss")]);
    expect(folders.map(({ name, files }) => [name, files.map(({ label }) => label)])).toEqual([["b", ["x.scss"]]]);
  });

  it("shows the path in the folder for a file name it has twice", () => {
    const [folder] = styleFolders([file("themesource/a/web/core/_button.scss"), file("themesource/a/web/old/_button.scss"), file("themesource/a/web/main.scss")]);
    expect(folder.files.map(({ label }) => label).sort()).toEqual(["main.scss", "web/core/_button.scss", "web/old/_button.scss"]);
  });

  it("keeps a module named theme apart from the theme folder, and reads backslashes", () => {
    const folders = styleFolders([file("themesource\\theme\\web\\a.scss"), file("theme\\web\\b.scss")]);
    expect(folders.map(({ id, name, files }) => [id, name, files[0].label])).toEqual([
      ["theme", "theme", "b.scss"],
      ["themesource/theme", "theme", "a.scss"],
    ]);
  });

  it("is empty without files", () => {
    expect(styleFolders([])).toEqual([]);
  });
});

describe("classGroups", () => {
  it("has one group per file, with values that tell files with the same class apart", () => {
    const [folder] = styleFolders([file("theme/a.css", ".card {}"), file("theme/b.css", ".card {} .x {}")]);
    const groups = classGroups(folder);
    expect(groups.map(({ label, items }) => [label, items.map(({ text }) => text)])).toEqual([
      ["a.css", ["card"]],
      ["b.css", ["card", "x"]],
    ]);
    expect(groups[0].items[0].value).not.toBe(groups[1].items[0].value);
    expect(groups[1].items.map(({ value }) => classOfValue(value))).toEqual(["card", "x"]);
  });
});
