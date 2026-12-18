import type { DevtoolsSession } from "./DevtoolsSession";

export type Driven = Pick<DevtoolsSession, "send" | "run">;

const KEY_CODES = { Delete: 46, Escape: 27 } as const;

// Uses a pane like a user does: real mouse clicks and typing, on the first element a selector finds.
export class PaneDriver {
  private readonly session: Driven;

  constructor(session: Driven) {
    this.session = session;
  }

  // Typing needs focus; this way the Studio Pro window doesn't have to be in front.
  async prepare(): Promise<void> {
    await this.session.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  }

  async click(selector: string): Promise<void> {
    const spot = await this.session.run((at) => {
      const target = document.querySelector(at);
      if (target === null) {
        return null;
      }
      target.scrollIntoView({ block: "center", behavior: "instant" });
      const box = target.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      return { x, y, reachable: target.contains(document.elementFromPoint(x, y)), disabled: target.matches(":disabled") };
    }, selector);
    if (spot === null) {
      throw new Error(`${selector} is not in the pane.`);
    }
    if (spot.disabled || !spot.reachable) {
      throw new Error(`${selector} can't be clicked: it is ${spot.disabled ? "disabled" : "hidden or covered"}.`);
    }
    const params = { x: spot.x, y: spot.y, button: "left", clickCount: 1 };
    await this.session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...params });
    await this.session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...params });
  }

  // Replaces the text of an input. expected: what the input makes of it, when it changes the text.
  async type(selector: string, text: string, expected = text): Promise<void> {
    await this.session.run((at) => {
      const input = document.querySelector<HTMLInputElement>(at);
      input?.focus();
      input?.select();
    }, selector);
    if (text === "") {
      await this.press("Delete");
    } else {
      await this.session.send("Input.insertText", { text });
    }
    const typed = await this.session.run((at) => document.querySelector<HTMLInputElement>(at)?.value, selector);
    if (typed !== expected) {
      throw new Error(`Typed "${text}" in ${selector}, but it holds ${JSON.stringify(typed)} instead of "${expected}".`);
    }
  }

  async press(key: keyof typeof KEY_CODES): Promise<void> {
    const params = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key] };
    await this.session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...params });
    await this.session.send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  }

  // The list of a <select> is drawn outside the page, so this sets the value and reports the change.
  async select(selector: string, value: string): Promise<void> {
    const selected = await this.session.run(
      (at, wanted) => {
        const select = document.querySelector<HTMLSelectElement>(at);
        if (select === null || select.disabled) {
          return null;
        }
        select.value = wanted;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return select.value;
      },
      selector,
      value,
    );
    if (selected !== value) {
      throw new Error(`Could not select "${value}" in ${selector}: ${selected === null ? "it is missing or disabled" : "no such option"}.`);
    }
  }
}
