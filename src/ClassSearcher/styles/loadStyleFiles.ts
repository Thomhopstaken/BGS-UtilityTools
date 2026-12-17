import { chunk } from "../../shared/rename/RenamePlanner";
import type { AppFiles } from "../theme/loadDesignProperties";
import { type StyleFolder, styleFolders } from "./styleFolders";

export type StyleFile = {
  readonly path: string;
  readonly content: string;
};

export type LoadedStyleFiles = {
  readonly files: readonly StyleFile[];
  // Paths that could not be read.
  readonly failedFiles: readonly string[];
};

// What the Folder and CSS class dropdowns offer.
export type LoadedStyleFolders = {
  readonly folders: readonly StyleFolder[];
  readonly failedFiles: readonly string[];
};

const ROOTS = ["theme", "themesource"] as const;
const EXTENSIONS = ["css", "scss"] as const;
// getFile calls at the same time.
const READ_BATCH = 50;

// "**" matches any depth, also none (Studio Pro test, 2026-12-17: all 207 files of a local app).
export const GLOBS: readonly string[] = ROOTS.flatMap((root) => EXTENSIONS.map((extension) => `${root}/**/*.${extension}`));

// The folders with classes, read fresh: theme, and every module, as Marketplace classes are used in the app's own pages.
export async function loadStyleFolders(files: AppFiles): Promise<LoadedStyleFolders> {
  const loaded = await loadStyleFiles(files);
  return { folders: styleFolders(loaded.files), failedFiles: loaded.failedFiles };
}

// Every CSS and SCSS file in theme and themesource; read only. Never throws.
// app.files lists and reads .css and .scss files (Studio Pro test, 2026-12-17).
export async function loadStyleFiles(files: AppFiles): Promise<LoadedStyleFiles> {
  const paths = await listPaths(files);
  const started = Date.now();
  const read: StyleFile[] = [];
  const failedFiles: string[] = [];
  for (const batch of chunk(paths, READ_BATCH)) {
    await Promise.all(
      batch.map(async (path) => {
        try {
          read.push({ path, content: await files.getFile(path) });
        } catch (error: unknown) {
          failedFiles.push(path);
          console.info(`style files: reading ${path} failed: ${error}`);
        }
      }),
    );
  }
  const characters = read.reduce((total, file) => total + file.content.length, 0);
  console.info(`style files: ${read.length} of ${paths.length} files read, ${failedFiles.length} failed, ${characters} characters, ${Date.now() - started} ms`);
  return { files: read, failedFiles };
}

// The paths the globs give, each once. A glob that fails is logged and gives none.
async function listPaths(files: AppFiles): Promise<readonly string[]> {
  const started = Date.now();
  const paths = new Set<string>();
  let failed = 0;
  for (const glob of GLOBS) {
    try {
      const found = await files.getFiles(glob);
      console.debug(`style files: ${glob} gives ${found.length} files`);
      for (const path of found) {
        paths.add(path);
      }
    } catch (error: unknown) {
      failed++;
      console.info(`style files: listing ${glob} failed: ${error}`);
    }
  }
  console.info(`style files: ${paths.size} files listed, ${failed} of ${GLOBS.length} globs failed, ${Date.now() - started} ms`);
  return [...paths];
}
