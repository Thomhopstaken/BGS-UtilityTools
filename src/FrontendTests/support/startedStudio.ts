import { inject } from "vitest";
import { StudioPro } from "./StudioPro";

declare module "vitest" {
  // Set by frontendSetup.ts.
  export interface ProvidedContext {
    studioPid: number;
  }
}

// The Studio Pro the front-end setup started; used to open panes in it.
export function startedStudio(pid: number = inject("studioPid")): StudioPro {
  console.debug(`started studio: process ${pid}`);
  return new StudioPro(pid);
}
