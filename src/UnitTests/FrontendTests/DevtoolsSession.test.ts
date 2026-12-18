import { describe, expect, it } from "vitest";
import { DevtoolsSession, type DevtoolsSocket } from "../../FrontendTests/support/DevtoolsSession";

type Request = { id: number; method: string; params: Record<string, unknown> };

// A webview that answers with what reply returns; undefined leaves a command unanswered.
class FakeSocket implements DevtoolsSocket {
  onopen: DevtoolsSocket["onopen"] = null;
  onerror: DevtoolsSocket["onerror"] = null;
  onmessage: DevtoolsSocket["onmessage"] = null;
  onclose: DevtoolsSocket["onclose"] = null;
  readonly sent: Request[] = [];
  closed = false;
  reply: (request: Request) => object | undefined = () => ({ result: {} });

  send(data: unknown): void {
    const request = JSON.parse(String(data)) as Request;
    this.sent.push(request);
    const answer = this.reply(request);
    if (answer !== undefined) {
      this.deliver({ id: request.id, ...answer });
    }
  }

  deliver(message: object): void {
    this.onmessage?.call(this as unknown as WebSocket, { data: JSON.stringify(message) } as MessageEvent);
  }

  fire(event: "onopen" | "onerror" | "onclose"): void {
    (this[event] as (() => void) | null)?.();
  }

  close(): void {
    this.closed = true;
  }
}

async function connected(timeoutMs = 1000) {
  const socket = new FakeSocket();
  const connecting = DevtoolsSession.connect("ws://pane", () => socket, timeoutMs);
  socket.fire("onopen");
  return { socket, session: await connecting };
}

describe("DevtoolsSession", () => {
  it("runs a function with its arguments in the webview", async () => {
    const { socket, session } = await connected();
    socket.reply = ({ params }) => ({ result: { result: { value: (0, eval)(String(params.expression)) as unknown } } });
    expect(await session.run((a, b) => a + b, 2, 3)).toBe(5);
    expect(socket.sent[0]).toMatchObject({ method: "Runtime.evaluate", params: { returnByValue: true } });
  });

  it("reports an error thrown in the webview", async () => {
    const { socket, session } = await connected();
    socket.reply = () => ({ result: { result: {}, exceptionDetails: { text: "Uncaught", exception: { description: "TypeError: x" } } } });
    await expect(session.run(() => 1)).rejects.toThrow("In the webview: TypeError: x");
  });

  it("reports a refused command", async () => {
    const { socket, session } = await connected();
    socket.reply = () => ({ error: { message: "unknown method" } });
    await expect(session.send("Nope")).rejects.toThrow("unknown method");
  });

  it("gives up on a command without an answer", async () => {
    const { socket, session } = await connected(5);
    socket.reply = () => undefined;
    await expect(session.send("Runtime.evaluate")).rejects.toThrow("Runtime.evaluate got no answer");
  });

  it("fails open commands when the webview closes", async () => {
    const { socket, session } = await connected();
    socket.reply = () => undefined;
    const sending = session.send("Runtime.evaluate");
    socket.fire("onclose");
    await expect(sending).rejects.toThrow("The webview closed the connection.");
  });

  it("keeps what the webview logs", async () => {
    const { socket, session } = await connected();
    await session.recordLogs();
    socket.deliver({ method: "Runtime.consoleAPICalled", params: { args: [{ value: "found" }, { value: 2 }, { description: "Error: x" }] } });
    expect(session.logs).toEqual(["found 2 Error: x"]);
  });

  it("keeps the latest id of every script", async () => {
    const { socket, session } = await connected();
    for (const scriptId of ["1", "2"]) {
      socket.deliver({ method: "Debugger.scriptParsed", params: { url: "http://h/pane.js", scriptId } });
    }
    expect([...session.scripts]).toEqual([["http://h/pane.js", "2"]]);
  });

  it("fails when the webview refuses or doesn't answer the connection", async () => {
    const socket = new FakeSocket();
    const refused = DevtoolsSession.connect("ws://pane", () => socket, 1000);
    socket.fire("onerror");
    await expect(refused).rejects.toThrow("refused");
    await expect(DevtoolsSession.connect("ws://pane", () => new FakeSocket(), 5)).rejects.toThrow("timed out");
  });

  it("closes the socket", async () => {
    const { socket, session } = await connected();
    session.close();
    expect(socket.closed).toBe(true);
  });
});
