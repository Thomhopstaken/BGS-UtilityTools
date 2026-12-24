import { validateRequest } from "../../NameChanger/validation";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { PaneDriver } from "../support/PaneDriver";
import { waitUntil } from "../support/waitUntil";

// An element only the NameChanger pane has.
export const NAME_CHANGER_MARKER = "#renameForm";

// Loading reads the domain model of every module.
const LOAD_MS = 60_000;
const REFUSE_MS = 5_000;

export type Option = { readonly value: string; readonly text: string };

// What the NameChanger pane shows, and the things a user does in it short of renaming.
export class NameChangerDriver {
  private readonly session: Pick<DevtoolsSession, "send" | "run" | "recordLogs" | "logs">;
  private readonly pane: PaneDriver;

  constructor(session: Pick<DevtoolsSession, "send" | "run" | "recordLogs" | "logs">) {
    this.session = session;
    this.pane = new PaneDriver(session);
  }

  async prepare(): Promise<void> {
    await this.session.recordLogs();
    await this.pane.prepare();
    await waitUntil("the modules to load", () => this.read(), ({ busy, modules }) => !busy && modules.length > 0, LOAD_MS);
  }

  // Nothing selected, typed or ticked, whatever the last test or the user left. A run log stays.
  async reset(): Promise<void> {
    // Choosing a module removes every field error.
    await this.pane.select("#moduleDropdown", "");
    await this.typeName("");
    if ((await this.read()).exposedNames) {
      await this.pane.click("#exposedNamesBox");
    }
  }

  read() {
    return this.session.run(() => {
      const select = (selector: string) => document.querySelector<HTMLSelectElement>(selector);
      const options = (selector: string) => [...(select(selector)?.options ?? [])].filter(({ value }) => value !== "").map(({ value, text }) => ({ value, text }));
      const error = (selector: string) => {
        const line = document.querySelector<HTMLElement>(selector);
        return line?.hidden === false ? (line.textContent ?? "") : "";
      };
      return {
        busy: document.querySelector<HTMLButtonElement>("#changeName")?.disabled === true,
        modules: options("#moduleDropdown"),
        module: select("#moduleDropdown")?.value ?? "",
        entities: options("#entityDropdown"),
        entity: select("#entityDropdown")?.value ?? "",
        entityText: select("#entityDropdown")?.selectedOptions[0]?.text ?? "",
        entityEnabled: select("#entityDropdown")?.disabled === false,
        newName: document.querySelector<HTMLInputElement>("#nameInput")?.value ?? "",
        exposedNames: document.querySelector<HTMLInputElement>("#exposedNamesBox")?.checked === true,
        errors: { module: error("#moduleError"), entity: error("#entityError"), name: error("#nameError") },
      };
    });
  }

  // Ends when the module's entities are read again from the app.
  async chooseModule(name: string): Promise<void> {
    const before = this.session.logs.length;
    await this.pane.select("#moduleDropdown", name);
    const isDone = (line: string) => line.includes(`entities reloaded for '${name}'`) || line.includes(`reloading entities of '${name}' failed`);
    const lines = await waitUntil(`the entities of ${name}`, async () => this.session.logs.slice(before), (logged) => logged.some(isDone), LOAD_MS);
    const failure = lines.find((line) => line.includes("failed"));
    if (failure !== undefined) {
      throw new Error(failure);
    }
  }

  chooseEntity(id: string): Promise<void> {
    return this.pane.select("#entityDropdown", id);
  }

  typeName(name: string): Promise<void> {
    return this.pane.type("#nameInput", name);
  }

  // Ends when the modules are read again; that empties the selection.
  async reload(): Promise<void> {
    const before = this.session.logs.length;
    await this.pane.click("#reloadModules");
    await waitUntil("the modules to reload", async () => this.session.logs.slice(before), (lines) => lines.some((line) => /^pane: (\d+ modules loaded|loading failed)/.test(line)), LOAD_MS);
  }

  // Submits input the pane must refuse, and returns the errors it shows. Never clicks when a rename could start.
  async submitRefused() {
    const { module, entity, entityText, newName } = await this.read();
    const problem = validateRequest({ moduleName: module, entity: entity === "" ? undefined : { name: entityText }, newName });
    if (problem === null) {
      throw new Error(`Not submitted: renaming ${module}.${entityText} to ${newName} would be accepted.`);
    }
    await this.pane.click("#changeName");
    const { errors } = await waitUntil("a field error (if Studio Pro asks to rename, click No)", () => this.read(), (state) => Object.values(state.errors).some((error) => error !== ""), REFUSE_MS);
    return errors;
  }
}
