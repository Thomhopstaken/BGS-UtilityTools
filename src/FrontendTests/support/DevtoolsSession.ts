// The part of WebSocket a session uses; unit tests fake it.
export type DevtoolsSocket = Pick<WebSocket, "send" | "close" | "onopen" | "onerror" | "onmessage" | "onclose">;

type Pending = { resolve(result: unknown): void; reject(error: Error): void };

type Incoming = {
  readonly id?: number;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly message: string };
};

type Evaluation = {
  readonly result: { readonly value?: unknown };
  readonly exceptionDetails?: { readonly text: string; readonly exception?: { readonly description?: string } };
};

const TIMEOUT_MS = 15_000;

// A connection to one webview over the Chrome DevTools Protocol.
export class DevtoolsSession {
  // What the webview logged, oldest first; filled after recordLogs().
  readonly logs: string[] = [];
  // Script id by url; filled after Debugger.enable. A script loaded again replaces the earlier one.
  readonly scripts = new Map<string, string>();
  private readonly socket: DevtoolsSocket;
  private readonly timeoutMs: number;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;

  private constructor(socket: DevtoolsSocket, timeoutMs: number) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
  }

  static async connect(url: string, createSocket: (url: string) => DevtoolsSocket = (at) => new WebSocket(at), timeoutMs = TIMEOUT_MS): Promise<DevtoolsSession> {
    const socket = createSocket(url);
    const session = new DevtoolsSession(socket, timeoutMs);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Connecting to the webview timed out.")), timeoutMs);
      socket.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error("The webview refused the connection."));
      };
    });
    socket.onmessage = (event) => session.receive(JSON.parse(String(event.data)) as Incoming);
    socket.onclose = () => session.failPending("The webview closed the connection.");
    return session;
  }

  send(method: string, params: object = {}): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} got no answer. Is the pane visible in Studio Pro?`));
      }, this.timeoutMs);
      this.pending.set(id, {
        resolve: (result) => {
          clearTimeout(timer);
          resolve(result);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  // Runs fn in the webview. It is sent as text, so it can only use its arguments and the page.
  async run<Args extends readonly unknown[], Result>(fn: (...args: Args) => Result, ...args: Args): Promise<Result> {
    const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = (await this.send("Runtime.evaluate", { expression, returnByValue: true })) as Evaluation;
    if (exceptionDetails !== undefined) {
      throw new Error(`In the webview: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    }
    return result.value as Result;
  }

  // Chrome first repeats what was logged before.
  async recordLogs(): Promise<void> {
    await this.send("Runtime.enable");
  }

  close(): void {
    this.socket.close();
  }

  private receive({ id, method, params, result, error }: Incoming): void {
    if (method === "Runtime.consoleAPICalled") {
      const { args } = params as { args: readonly { value?: unknown; description?: string }[] };
      this.logs.push(args.map((arg) => String(arg.value ?? arg.description ?? "")).join(" "));
    }
    if (method === "Debugger.scriptParsed") {
      const { url, scriptId } = params as { url: string; scriptId: string };
      this.scripts.set(url, scriptId);
    }
    const waiting = id === undefined ? undefined : this.pending.get(id);
    if (id === undefined || waiting === undefined) {
      return;
    }
    this.pending.delete(id);
    if (error === undefined) {
      waiting.resolve(result);
    } else {
      waiting.reject(new Error(error.message));
    }
  }

  private failPending(message: string): void {
    this.pending.forEach(({ reject }) => reject(new Error(message)));
    this.pending.clear();
  }
}
