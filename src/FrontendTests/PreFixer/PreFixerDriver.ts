import { validatePrefixRequest } from "../../PreFixer/validation";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { PaneDriver } from "../support/PaneDriver";
import { waitUntil } from "../support/waitUntil";

// An element only the PreFixer pane has.
export const PRE_FIXER_MARKER = "#prefixForm";

const LOAD_MS = 60_000;
const REFUSE_MS = 5_000;

// prefix: "ACT"; text: "ACT_ (12)".
export type PrefixChoice = { readonly value: string; readonly text: string; readonly prefix: string };

// What the PreFixer pane shows, and the things a user does in it short of renaming.
export class PreFixerDriver {
  private readonly session: Pick<DevtoolsSession, "send" | "run">;
  private readonly pane: PaneDriver;

  constructor(session: Pick<DevtoolsSession, "send" | "run">) {
    this.session = session;
    this.pane = new PaneDriver(session);
  }

  async prepare(): Promise<void> {
    await this.pane.prepare();
    await waitUntil("the prefixes to load", () => this.read(), ({ busy, placeholder }) => !busy && placeholder !== "Loading…", LOAD_MS);
  }

  // Nothing selected, typed or ticked, whatever the last test or the user left. A run log stays.
  async reset(): Promise<void> {
    if ((await this.read()).removePrefix) {
      await this.toggleRemove();
    }
    await this.choosePrefix("");
    // A field error goes away on typing, and emptying an empty field isn't typing.
    await this.typePrefix("X");
    await this.typePrefix("");
  }

  read() {
    return this.session.run(() => {
      const select = document.querySelector<HTMLSelectElement>("#prefixDropdown");
      const input = document.querySelector<HTMLInputElement>("#newPrefixInput");
      const shown = (selector: string) => {
        const line = document.querySelector<HTMLElement>(selector);
        return line?.hidden === false ? (line.textContent ?? "") : "";
      };
      const options = [...(select?.options ?? [])];
      return {
        busy: document.querySelector<HTMLButtonElement>("#renamePrefix")?.disabled === true,
        placeholder: options[0]?.text ?? "",
        prefixes: options.filter(({ value }) => value !== "").map(({ value, text }) => ({ value, text, prefix: text.split("_")[0] })),
        prefix: select?.value ?? "",
        newPrefix: input?.value ?? "",
        newPrefixEnabled: input?.disabled === false,
        removePrefix: document.querySelector<HTMLInputElement>("#removePrefixBox")?.checked === true,
        preview: shown("#preview"),
        errors: { prefix: shown("#prefixError"), newPrefix: shown("#newPrefixError") },
      };
    });
  }

  choosePrefix(value: string): Promise<void> {
    return this.pane.select("#prefixDropdown", value);
  }

  // expected: what the field holds afterwards; it makes capitals and stops at four characters.
  typePrefix(text: string, expected = text): Promise<void> {
    return this.pane.type("#newPrefixInput", text, expected);
  }

  toggleRemove(): Promise<void> {
    return this.pane.click("#removePrefixBox");
  }

  // Ends when the prefixes are read again; that empties the selection. Choose a prefix first.
  async reload(): Promise<void> {
    await this.pane.click("#reloadPrefixes");
    await waitUntil("the prefixes to reload", () => this.read(), ({ busy, prefix }) => !busy && prefix === "", LOAD_MS);
  }

  // Submits input the pane must refuse, and returns the errors it shows. Never clicks when a rename could start.
  async submitRefused() {
    const { prefixes, prefix, newPrefix, removePrefix } = await this.read();
    const oldPrefix = prefixes.find(({ value }) => value === prefix)?.prefix;
    if (validatePrefixRequest({ oldPrefix, newPrefix, removePrefix }) === null) {
      throw new Error(`Not submitted: ${removePrefix ? `removing ${oldPrefix}_` : `renaming ${oldPrefix}_ to ${newPrefix}_`} would be accepted.`);
    }
    await this.pane.click("#renamePrefix");
    const { errors } = await waitUntil("a field error (if Studio Pro asks to rename, click No)", () => this.read(), (state) => Object.values(state.errors).some((error) => error !== ""), REFUSE_MS);
    return errors;
  }
}
