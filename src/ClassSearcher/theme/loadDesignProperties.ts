import { DesignProperties, type DesignPropertyFile, parseDesignPropertyFile } from "./designProperties";

// Web only (lead, 2026-12-16); native design properties are in themesource/*/native.
// "*" matches one folder (Studio Pro test, 2026-12-17).
export const DESIGN_PROPERTY_FILES = "themesource/*/web/design-properties.json";

// What is read of app.files; tests fake it.
export type AppFiles = {
  // Paths in the app directory that match the glob.
  getFiles(filter: string): Promise<readonly string[]>;
  getFile(path: string): Promise<string>;
};

export type LoadedDesignProperties = {
  readonly designProperties: DesignProperties;
  readonly filesRead: number;
  // Paths that could not be read or parsed.
  readonly failedFiles: readonly string[];
};

// Reads the design properties of every module, Marketplace included: their properties are used in the app's own pages.
// Never throws: a search without them still finds the Class and Dynamic classes fields.
// The paths getFiles returns work in getFile, without a permission in the manifest (Studio Pro test, 2026-12-17).
export async function loadDesignProperties(files: AppFiles): Promise<LoadedDesignProperties> {
  const started = Date.now();
  let paths: readonly string[] = [];
  try {
    paths = await files.getFiles(DESIGN_PROPERTY_FILES);
  } catch (error: unknown) {
    console.info(`design properties: listing ${DESIGN_PROPERTY_FILES} failed: ${error}`);
  }
  console.debug(`design properties: files [${paths.join(", ")}]`);
  const read: DesignPropertyFile[] = [];
  const failedFiles: string[] = [];
  await Promise.all(
    paths.map(async (path) => {
      try {
        read.push(parseDesignPropertyFile(await files.getFile(path)));
      } catch (error: unknown) {
        failedFiles.push(path);
        console.info(`design properties: reading ${path} failed: ${error}`);
      }
    }),
  );
  console.info(`design properties: ${read.length} of ${paths.length} files read, ${Date.now() - started} ms`);
  return { designProperties: new DesignProperties(read), filesRead: read.length, failedFiles };
}
