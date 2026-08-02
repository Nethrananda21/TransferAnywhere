import {
  encodeMessage,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from '@transfer/protocol';

type MessageHandler = (message: ServerMessage) => void;
type StatusHandler = (connected: boolean) => void;

export class SignalingClient {
  private socket: WebSocket | undefined;
  private sessionToken?: string;
  private closedIntentionally = false;
  private reconnectAttempt = 0;
  private heartbeat?: number;
  private openPromise: Promise<void> | undefined;
  private generation = 0;

  constructor(
    private readonly onMessage: MessageHandler,
    private readonly onStatus: StatusHandler,
  ) {}

  connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.openPromise) return this.openPromise;

    this.closedIntentionally = false;
    const generation = ++this.generation;
    this.openPromise = new Promise((resolve, reject) => {
      const configured = import.meta.env.VITE_SIGNAL_URL as string | undefined;
      const url = configured ?? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
      const socket = new WebSocket(url);
      this.socket = socket;

      const timeout = window.setTimeout(() => {
        socket.close();
        reject(new Error('Signaling connection timed out'));
      }, 10_000);

      socket.addEventListener('open', () => {
        if (generation !== this.generation) return;
        window.clearTimeout(timeout);
        this.openPromise = undefined;
        this.reconnectAttempt = 0;
        this.onStatus(true);
        if (this.sessionToken) this.sendNow({ type: 'resume', sessionToken: this.sessionToken });
        this.heartbeat = window.setInterval(() => this.sendNow({ type: 'ping', at: Date.now() }), 20_000);
        resolve();
      });
      socket.addEventListener('message', (event) => {
        if (generation !== this.generation) return;
        try {
          const message = parseServerMessage(String(event.data));
          if ('sessionToken' in message) this.sessionToken = message.sessionToken;
          this.onMessage(message);
        } catch {
          this.onMessage({ type: 'error', code: 'BAD_SERVER_MESSAGE', message: 'Received an invalid server response' });
        }
      });
      socket.addEventListener('close', () => {
        if (generation !== this.generation) return;
        window.clearTimeout(timeout);
        if (this.heartbeat) window.clearInterval(this.heartbeat);
        this.openPromise = undefined;
        this.onStatus(false);
        if (!this.closedIntentionally) this.scheduleReconnect();
      });
      socket.addEventListener('error', () => {
        if (generation !== this.generation) return;
        if (socket.readyState !== WebSocket.OPEN) reject(new Error('Unable to connect to signaling service'));
      });
    });
    return this.openPromise;
  }

  async send(message: ClientMessage): Promise<void> {
    await this.connect();
    this.sendNow(message);
  }

  close(): void {
    this.closedIntentionally = true;
    this.generation += 1;
    if (this.heartbeat) window.clearInterval(this.heartbeat);
    this.socket?.close(1000, 'Page closed');
    this.socket = undefined;
    this.openPromise = undefined;
  }

  private sendNow(message: ClientMessage): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(encodeMessage(message));
  }

  private scheduleReconnect(): void {
    const delay = Math.min(1_000 * 2 ** this.reconnectAttempt, 15_000) + Math.random() * 500;
    this.reconnectAttempt += 1;
    window.setTimeout(() => void this.connect().catch(() => undefined), delay);
  }
}
