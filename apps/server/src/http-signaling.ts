import type { SignalingConnection } from "./rooms.js";

const MAX_QUEUED_MESSAGES = 128;
const MAX_QUEUED_BYTES = 1024 * 1024;
const textEncoder = new TextEncoder();

export type PollResult = {
  messages: string[];
  closed?: { code: number; reason: string };
};

export class ConcurrentPollError extends Error {}
export class SignalingBacklogError extends Error {}

export class HttpSignalingConnection implements SignalingConnection {
  readyState = 1;
  lastSeenAt = Date.now();
  parseErrors = 0;

  private readonly messages: string[] = [];
  private queuedBytes = 0;
  private closeInfo: PollResult["closed"];
  private waiter: (() => void) | undefined;
  private pollActive = false;
  private windowStartedAt = Date.now();
  private messagesInWindow = 0;
  private queuedTasks = 0;
  private processing = Promise.resolve();

  constructor(
    readonly sessionId: string,
    readonly ip: string,
    private readonly onClosed: (connection: HttpSignalingConnection) => void,
  ) {}

  send(payload: string): void {
    if (this.readyState !== 1) return;
    const bytes = textEncoder.encode(payload).byteLength;
    if (
      this.messages.length >= MAX_QUEUED_MESSAGES ||
      this.queuedBytes + bytes > MAX_QUEUED_BYTES
    ) {
      this.close(1013, "Signaling response backlog exceeded");
      return;
    }
    this.messages.push(payload);
    this.queuedBytes += bytes;
    this.wakePoll();
  }

  close(code = 1000, reason = "Signaling session closed"): void {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.closeInfo = { code, reason };
    this.wakePoll();
    queueMicrotask(() => this.onClosed(this));
  }

  touch(): void {
    this.lastSeenAt = Date.now();
  }

  allowMessage(limit: number, now = Date.now()): boolean {
    if (now - this.windowStartedAt >= 60_000) {
      this.windowStartedAt = now;
      this.messagesInWindow = 0;
    }
    this.messagesInWindow += 1;
    return this.messagesInWindow <= limit;
  }

  run(task: () => Promise<void>): Promise<void> {
    if (this.queuedTasks >= 8)
      return Promise.reject(new SignalingBacklogError());
    this.queuedTasks += 1;
    const result = this.processing.then(task);
    this.processing = result
      .catch(() => undefined)
      .finally(() => {
        this.queuedTasks -= 1;
      });
    return result;
  }

  async poll(timeoutMs: number, signal?: AbortSignal): Promise<PollResult> {
    this.touch();
    if (this.pollActive) throw new ConcurrentPollError();
    this.pollActive = true;
    try {
      if (this.messages.length === 0 && !this.closeInfo) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, timeoutMs);
          const finish = () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", finish);
            resolve();
          };
          this.waiter = finish;
          signal?.addEventListener("abort", finish, { once: true });
        });
      }
      return this.drain();
    } finally {
      this.waiter = undefined;
      this.pollActive = false;
    }
  }

  private drain(): PollResult {
    const messages = this.messages.splice(0);
    this.queuedBytes = 0;
    return this.closeInfo ? { messages, closed: this.closeInfo } : { messages };
  }

  private wakePoll(): void {
    this.waiter?.();
  }
}
