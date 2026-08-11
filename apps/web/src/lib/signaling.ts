import {
  encodeMessage,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from "@transfer/protocol";

type MessageHandler = (message: ServerMessage) => void;
type StatusHandler = (connected: boolean) => void;
type TransportKind = "websocket" | "http";
type PollResponse = {
  messages?: unknown;
  closed?: { code?: unknown; reason?: unknown };
};

// Networks that block WebSocket upgrades otherwise add a fixed delay before
// the same-origin HTTPS signaling fallback can begin ICE negotiation.
const WEBSOCKET_CONNECT_TIMEOUT_MS = 2_000;
const HTTP_CONNECT_TIMEOUT_MS = 8_000;

function randomSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/u, "");
}

export class SignalingClient {
  private socket: WebSocket | undefined;
  private transport: TransportKind | undefined;
  private httpSessionId: string | undefined;
  private httpPollAbort: AbortController | undefined;
  private httpSendQueue = Promise.resolve();
  private sessionToken: string | undefined;
  private closedIntentionally = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | undefined;
  private heartbeat: number | undefined;
  private openPromise: Promise<void> | undefined;
  private generation = 0;

  constructor(
    private readonly onMessage: MessageHandler,
    private readonly onStatus: StatusHandler,
  ) {}

  connect(): Promise<void> {
    if (this.transport) return Promise.resolve();
    if (this.openPromise) return this.openPromise;

    this.clearReconnectTimer();
    this.closedIntentionally = false;
    const generation = ++this.generation;
    const opening = this.openTransport(generation);
    this.openPromise = opening;
    const clearOpening = () => {
      if (generation === this.generation && this.openPromise === opening)
        this.openPromise = undefined;
    };
    void opening.then(clearOpening, clearOpening);
    return opening;
  }

  async send(message: ClientMessage): Promise<void> {
    await this.connect();
    await this.sendNow(message);
  }

  resetSession(): void {
    if (this.transport === "websocket") {
      try {
        this.socket?.send(encodeMessage({ type: "leave" }));
      } catch {
        // Closing below still releases the abandoned connection.
      }
    } else if (this.transport === "http") {
      this.closeHttpTransport(true);
    }
    this.sessionToken = undefined;
    this.shutdownTransport(true);
    this.reconnectAttempt = 0;
    this.onStatus(false);
  }

  close(): void {
    if (this.transport === "http") this.closeHttpTransport(false);
    this.shutdownTransport(true);
  }

  private async openTransport(generation: number): Promise<void> {
    try {
      await this.openWebSocket(generation);
    } catch {
      if (generation !== this.generation || this.closedIntentionally) return;
      await this.openHttpTransport(generation);
    }
    if (generation !== this.generation || !this.transport) return;

    this.reconnectAttempt = 0;
    this.onStatus(true);
    if (this.sessionToken)
      await this.sendNow({
        type: "resume",
        sessionToken: this.sessionToken,
      });
    this.heartbeat = window.setInterval(() => {
      void this.sendNow({ type: "ping", at: Date.now() }).catch(
        () => undefined,
      );
    }, 20_000);
  }

  private openWebSocket(generation: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const configured = import.meta.env.VITE_SIGNAL_URL as string | undefined;
      const url =
        configured ??
        `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws`;
      const socket = new WebSocket(url);
      this.socket = socket;
      let opened = false;

      const timeout = window.setTimeout(() => {
        if (opened) return;
        socket.close();
        reject(new Error("WebSocket signaling timed out"));
      }, WEBSOCKET_CONNECT_TIMEOUT_MS);

      socket.addEventListener("open", () => {
        if (generation !== this.generation) return;
        opened = true;
        window.clearTimeout(timeout);
        this.transport = "websocket";
        resolve();
      });
      socket.addEventListener("message", (event) => {
        if (generation !== this.generation || this.transport !== "websocket")
          return;
        this.deliver(String(event.data));
      });
      socket.addEventListener("close", () => {
        window.clearTimeout(timeout);
        if (!opened) {
          reject(new Error("WebSocket signaling is unavailable"));
          return;
        }
        if (generation === this.generation && this.transport === "websocket")
          this.handleTransportLoss(generation);
      });
      socket.addEventListener("error", () => {
        if (!opened) {
          window.clearTimeout(timeout);
          socket.close();
          reject(new Error("WebSocket signaling is unavailable"));
        }
      });
    });
  }

  private async openHttpTransport(generation: number): Promise<void> {
    const sessionId = randomSessionId();
    const controller = new AbortController();
    const timeout = window.setTimeout(
      () => controller.abort(),
      HTTP_CONNECT_TIMEOUT_MS,
    );
    try {
      const response = await fetch("/api/signaling/open", {
        method: "POST",
        headers: { "X-Signal-Session": sessionId },
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("HTTPS signaling is unavailable");
    } finally {
      window.clearTimeout(timeout);
    }
    if (generation !== this.generation) return;
    this.httpSessionId = sessionId;
    this.httpPollAbort = new AbortController();
    this.transport = "http";
    void this.pollHttp(generation, sessionId, this.httpPollAbort.signal);
  }

  private async pollHttp(
    generation: number,
    sessionId: string,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      while (
        generation === this.generation &&
        this.transport === "http" &&
        !signal.aborted
      ) {
        const response = await fetch("/api/signaling/poll", {
          headers: { "X-Signal-Session": sessionId },
          credentials: "same-origin",
          cache: "no-store",
          signal,
        });
        if (!response.ok) throw new Error("HTTPS signaling poll failed");
        const body = (await response.json()) as PollResponse;
        if (!Array.isArray(body.messages))
          throw new Error("Invalid HTTPS signaling response");
        for (const payload of body.messages) {
          if (typeof payload !== "string")
            throw new Error("Invalid HTTPS signaling message");
          this.deliver(payload);
        }
        if (body.closed) throw new Error("HTTPS signaling session closed");
      }
    } catch {
      if (
        !signal.aborted &&
        generation === this.generation &&
        this.transport === "http"
      )
        this.handleTransportLoss(generation);
    }
  }

  private async sendNow(message: ClientMessage): Promise<void> {
    const payload = encodeMessage(message);
    if (
      this.transport === "websocket" &&
      this.socket?.readyState === WebSocket.OPEN
    ) {
      this.socket.send(payload);
      return;
    }
    if (this.transport === "http" && this.httpSessionId) {
      const generation = this.generation;
      const sessionId = this.httpSessionId;
      const pending = this.httpSendQueue.then(async () => {
        const response = await fetch("/api/signaling/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Signal-Session": sessionId,
          },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ message: payload }),
        });
        if (!response.ok) throw new Error("HTTPS signaling send failed");
      });
      this.httpSendQueue = pending.catch(() => undefined);
      try {
        await pending;
        return;
      } catch (error) {
        if (generation === this.generation)
          this.handleTransportLoss(generation);
        throw error;
      }
    }
    throw new Error("Signaling connection closed before the request was sent");
  }

  private deliver(payload: string): void {
    try {
      const message = parseServerMessage(payload);
      if ("sessionToken" in message) this.sessionToken = message.sessionToken;
      this.onMessage(message);
    } catch {
      this.onMessage({
        type: "error",
        code: "BAD_SERVER_MESSAGE",
        message: "Received an invalid server response",
      });
    }
  }

  private closeHttpTransport(leave: boolean): void {
    const sessionId = this.httpSessionId;
    if (!sessionId) return;
    void fetch("/api/signaling/close", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signal-Session": sessionId,
      },
      credentials: "same-origin",
      keepalive: true,
      body: JSON.stringify({ leave }),
    }).catch(() => undefined);
  }

  private handleTransportLoss(generation: number): void {
    if (
      generation !== this.generation ||
      this.closedIntentionally ||
      !this.transport
    )
      return;
    this.transport = undefined;
    this.socket = undefined;
    this.httpSessionId = undefined;
    this.httpPollAbort?.abort();
    this.httpPollAbort = undefined;
    if (this.heartbeat) window.clearInterval(this.heartbeat);
    this.heartbeat = undefined;
    this.openPromise = undefined;
    this.onStatus(false);
    this.scheduleReconnect();
  }

  private shutdownTransport(intentional: boolean): void {
    this.closedIntentionally = intentional;
    this.clearReconnectTimer();
    this.generation += 1;
    if (this.heartbeat) window.clearInterval(this.heartbeat);
    this.heartbeat = undefined;
    this.httpPollAbort?.abort();
    this.httpPollAbort = undefined;
    this.socket?.close(1000, intentional ? "Page closed" : undefined);
    this.socket = undefined;
    this.httpSessionId = undefined;
    this.transport = undefined;
    this.openPromise = undefined;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== undefined) return;
    const delay =
      Math.min(1_000 * 2 ** this.reconnectAttempt, 15_000) +
      Math.random() * 500;
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = undefined;
      if (!this.closedIntentionally) void this.connect().catch(() => undefined);
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== undefined)
      window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }
}
