import { describe, expect, it } from "vitest";
import { readSettings } from "../../FrontendTests/support/settings";
import { waitUntil } from "../../FrontendTests/support/waitUntil";

describe("readSettings", () => {
  it("has defaults and reads the environment", () => {
    expect(readSettings({})).toEqual({ port: 8910, className: "card" });
    expect(readSettings({ BGS_DEBUG_PORT: "9000", BGS_TEST_CLASS: " btn " })).toEqual({ port: 9000, className: "btn" });
    expect(readSettings({ BGS_TEST_CLASS: " " }).className).toBe("card");
  });

  it.each(["x", "0", "70000", ""])("refuses port '%s'", (port) => {
    expect(() => readSettings({ BGS_DEBUG_PORT: port })).toThrow("BGS_DEBUG_PORT");
  });
});

describe("waitUntil", () => {
  it("returns the first accepted value", async () => {
    let n = 0;
    expect(await waitUntil("three", async () => ++n, (value) => value === 3, 1000, 0)).toBe(3);
  });

  it("says what it last saw when the time is up", async () => {
    await expect(waitUntil("the search", async () => ({ busy: true }), () => false, 0)).rejects.toThrow('the search. Last seen: {"busy":true}');
  });
});
