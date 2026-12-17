import type { Platform } from "../search/platforms";
import { DesignProperties, type DesignPropertyFile, parseDesignPropertyFile } from "./designProperties";

// "*" matches one folder (Studio Pro test, 2026-12-17).
const designPropertyFiles = (platform: Platform) => `themesource/*/${platform}/design-properties.json`;

// What is read of app.files; tests fake it.
export type AppFiles = {
  // Paths in the app directory that match the glob.
  getFiles(filter: string): Promise<readonly string[]>;
  getFile(path: string): Promise<string>;
};

export type LoadedDesignProperties = {
  // Per platform, as the same option can have another class in web and native.
  readonly designProperties: Readonly<Record<Platform, DesignProperties>>;
  readonly filesRead: number;
  // Paths that could not be read or parsed.
  readonly failedFiles: readonly string[];
};

type LoadedFiles = {
  readonly read: readonly DesignPropertyFile[];
  readonly failed: readonly string[];
};

// Reads the web and native design properties of every module, Marketplace included: their properties are used in the app's own pages.
// Never throws: a search without them still finds the Class and Dynamic classes fields.
// The paths getFiles returns work in getFile, without a permission in the manifest (Studio Pro test, 2026-12-17).
export async function loadDesignProperties(files: AppFiles): Promise<LoadedDesignProperties> {
  const [web, native] = await Promise.all([loadFiles(files, "web"), loadFiles(files, "native")]);
  return {
    designProperties: { web: new DesignProperties(web.read), native: new DesignProperties(native.read) },
    filesRead: web.read.length + native.read.length,
    failedFiles: [...web.failed, ...native.failed],
  };
}

async function loadFiles(files: AppFiles, platform: Platform): Promise<LoadedFiles> {
  const glob = designPropertyFiles(platform);
  const started = Date.now();
  let paths: readonly string[] = [];
  try {
    paths = await files.getFiles(glob);
  } catch (error: unknown) {
    console.info(`design properties: listing ${glob} failed: ${error}`);
  }
  console.debug(`design properties: ${platform} files [${paths.join(", ")}]`);
  const read: DesignPropertyFile[] = [];
  const failed: string[] = [];
  await Promise.all(
    paths.map(async (path) => {
      try {
        read.push(parseDesignPropertyFile(await files.getFile(path)));
      } catch (error: unknown) {
        failed.push(path);
        console.info(`design properties: reading ${path} failed: ${error}`);
      }
    }),
  );
  console.info(`design properties: ${read.length} of ${paths.length} ${platform} files read, ${Date.now() - started} ms`);
  return { read, failed };
}
