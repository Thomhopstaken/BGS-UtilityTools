import type { SelectGroup } from "../../shared/design/forms";
import { classNamesOf } from "./cssClasses";
import type { StyleFile } from "./loadStyleFiles";

// The theme folder, or one module's folder in themesource, with the files that have classes.
export type StyleFolder = {
  // "theme" or "themesource/atlas_core".
  readonly id: string;
  readonly name: string;
  readonly files: readonly ClassFile[];
};

export type ClassFile = {
  readonly path: string;
  // The file name, or the path in the folder when the folder has that name more than once.
  readonly label: string;
  readonly classes: readonly string[];
};

// Groups the files by folder: theme first, then the modules by name. Files without classes are left out, and so are
// folders without any.
export function styleFolders(files: readonly StyleFile[]): StyleFolder[] {
  const started = Date.now();
  const folders = new Map<string, { path: string; inFolder: string[]; classes: string[] }[]>();
  for (const { path, content } of files) {
    const parts = path.split(/[\\/]/).filter((part) => part !== "");
    const depth = parts[0].toLowerCase() === "theme" ? 1 : 2;
    const classes = classNamesOf(content);
    // A file right in themesource belongs to no module.
    if (classes.length === 0 || parts.length <= depth) {
      console.debug(`style folders: ${path} skipped, ${classes.length} classes`);
      continue;
    }
    const id = parts.slice(0, depth).join("/");
    folders.set(id, [...(folders.get(id) ?? []), { path, inFolder: parts.slice(depth), classes }]);
  }
  const result = [...folders].map(([id, found]) => ({ id, name: id.slice(id.indexOf("/") + 1), files: labelled(found) }));
  result.sort((a, b) => Number(b.id === "theme") - Number(a.id === "theme") || a.name.localeCompare(b.name, "en"));
  for (const { name, files: shown } of result) {
    console.debug(`style folders: ${name} has ${shown.length} files with ${shown.reduce((total, file) => total + file.classes.length, 0)} classes`);
  }
  console.info(`style folders: ${result.length} folders with classes from ${files.length} files, ${Date.now() - started} ms`);
  return result;
}

function labelled(files: readonly { path: string; inFolder: string[]; classes: string[] }[]): ClassFile[] {
  const nameOf = (inFolder: string[]) => inFolder[inFolder.length - 1];
  const counts = new Map<string, number>();
  for (const { inFolder } of files) {
    counts.set(nameOf(inFolder), (counts.get(nameOf(inFolder)) ?? 0) + 1);
  }
  return files
    .map(({ path, inFolder, classes }) => ({ path, classes, label: counts.get(nameOf(inFolder)) === 1 ? nameOf(inFolder) : inFolder.join("/") }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
}

// The CSS class dropdown: one heading per file. A value holds the file too, as files can share a class.
export function classGroups(folder: StyleFolder): SelectGroup[] {
  return folder.files.map(({ path, label, classes }) => ({ label, items: classes.map((name) => ({ value: `${path}|${name}`, text: name })) }));
}

// The class of a dropdown value; a path has no "|".
export function classOfValue(value: string): string {
  return value.slice(value.indexOf("|") + 1);
}
