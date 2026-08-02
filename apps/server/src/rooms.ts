import { createHash, randomBytes, randomInt } from "node:crypto";
import type { WebSocket } from "ws";
import {
  MAX_SIGNAL_BYTES,
  encodeMessage,
  type ClientMessage,
  type ServerMessage,
} from "@transfer/protocol";
import { config } from "./config.js";
import type { RoomStore } from "./store.js";

type Role = "sender" | "receiver";

type Peer = {
  deviceName: string;
  sessionToken: string;
  socket?: WebSocket | undefined;
  disconnectTimer?: NodeJS.Timeout | undefined;
};

type PendingPeer = Peer & {
  requestId: string;
  phrase: string;
};

type Room = {
  code: string;
  expiresAt: number;
  sender: Peer;
  pending?: PendingPeer | undefined;
  receiver?: Peer | undefined;
  expiryTimer: NodeJS.Timeout;
  lastRefreshedAt: number;
};

type SocketContext = {
  ip: string;
  roomCode?: string | undefined;
  role?: Role | "pending" | undefined;
  sessionToken?: string | undefined;
};

const WORDS = [
  "amber",
  "atlas",
  "bamboo",
  "comet",
  "coral",
  "delta",
  "ember",
  "falcon",
  "forest",
  "harbor",
  "indigo",
  "juniper",
  "lotus",
  "maple",
  "meteor",
  "ocean",
  "olive",
  "orbit",
  "pebble",
  "quartz",
  "river",
  "silver",
  "spruce",
  "sunset",
  "tiger",
  "violet",
  "willow",
  "zenith",
] as const;

const randomToken = () => randomBytes(32).toString("base64url");

function safetyPhrase(): string {
  const first = WORDS[randomInt(WORDS.length)] ?? "amber";
  const second = WORDS[randomInt(WORDS.length)] ?? "comet";
  return `${first} ${second} ${randomInt(10, 100)}`;
}

function send(socket: WebSocket | undefined, message: ServerMessage): void {
  if (socket?.readyState === 1) socket.send(encodeMessage(message));
}

export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Map<
    string,
    { roomCode: string; role: Role | "pending" }
  >();
  private readonly contexts = new WeakMap<WebSocket, SocketContext>();

  constructor(private readonly store: RoomStore) {}

  register(socket: WebSocket, ip: string): void {
    this.contexts.set(socket, { ip });
  }

  async handle(socket: WebSocket, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case "create-room":
        await this.create(socket, message.deviceName);
        break;
      case "join-room":
        await this.join(socket, message.code, message.deviceName);
        break;
      case "approve-join":
        await this.approve(socket, message.requestId, message.approved);
        break;
      case "resume":
        await this.resume(socket, message.sessionToken);
        break;
      case "signal":
        await this.relay(socket, message);
        break;
      case "request-recovery":
        this.requestRecovery(socket);
        break;
      case "leave":
        await this.leave(socket, "Peer ended the session");
        break;
      case "ping":
        await this.refreshForSocket(socket);
        send(socket, { type: "pong", at: message.at });
        break;
    }
  }

  disconnect(socket: WebSocket): void {
    const context = this.contexts.get(socket);
    if (!context?.roomCode || !context.role) return;
    const room = this.rooms.get(context.roomCode);
    const peer = this.peerFor(room, context.role);
    if (!room || !peer || peer.socket !== socket) return;

    peer.socket = undefined;
    peer.disconnectTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(room.code);
      const currentPeer = this.peerFor(currentRoom, context.role!);
      if (!currentRoom || currentPeer?.socket) return;
      const other =
        context.role === "sender" ? currentRoom.receiver : currentRoom.sender;
      send(other?.socket, { type: "peer-left", reason: "Peer disconnected" });
      if (context.role === "pending")
        this.rejectPending(currentRoom, "Pairing request expired");
    }, config.PEER_RECONNECT_GRACE_SECONDS * 1000);
  }

  private async create(socket: WebSocket, deviceName: string): Promise<void> {
    const existing = this.contexts.get(socket);
    if (existing?.roomCode)
      return this.error(
        socket,
        "ALREADY_IN_ROOM",
        "This connection already has a room",
      );
    if (
      !(await this.allowAttempt(
        existing?.ip ?? "unknown",
        "create",
        config.CREATE_ATTEMPTS_PER_MINUTE,
      ))
    ) {
      return this.error(
        socket,
        "RATE_LIMITED",
        "Too many rooms created. Try again in a minute.",
      );
    }

    const code = await this.claimCode();
    const sessionToken = randomToken();
    const expiresAt = Date.now() + config.ROOM_TTL_SECONDS * 1000;
    const sender: Peer = { deviceName, sessionToken, socket };
    const room: Room = {
      code,
      expiresAt,
      sender,
      expiryTimer: setTimeout(
        () => void this.destroy(code, "Room expired"),
        config.ROOM_TTL_SECONDS * 1000,
      ),
      lastRefreshedAt: Date.now(),
    };
    this.rooms.set(code, room);
    this.sessions.set(sessionToken, { roomCode: code, role: "sender" });
    this.contexts.set(socket, {
      ...existing,
      ip: existing?.ip ?? "unknown",
      roomCode: code,
      role: "sender",
      sessionToken,
    });
    send(socket, { type: "room-created", code, sessionToken, expiresAt });
  }

  private async join(
    socket: WebSocket,
    code: string,
    deviceName: string,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context || !(await this.allowJoin(context.ip))) {
      return this.error(
        socket,
        "RATE_LIMITED",
        "Too many pairing attempts. Try again in a minute.",
      );
    }

    const room = this.rooms.get(code);
    if (!room || room.expiresAt <= Date.now())
      return this.error(socket, "ROOM_NOT_FOUND", "Room not found or expired");
    if (!room.sender.socket)
      return this.error(
        socket,
        "SENDER_OFFLINE",
        "The sender is temporarily offline",
      );
    if (room.receiver || room.pending)
      return this.error(
        socket,
        "ROOM_BUSY",
        "This room already has a receiver",
      );

    const requestId = randomToken();
    const sessionToken = randomToken();
    const phrase = safetyPhrase();
    room.pending = { requestId, sessionToken, phrase, deviceName, socket };
    this.sessions.set(sessionToken, { roomCode: code, role: "pending" });
    this.contexts.set(socket, {
      ...context,
      roomCode: code,
      role: "pending",
      sessionToken,
    });
    send(socket, {
      type: "join-pending",
      requestId,
      sessionToken,
      phrase,
      expiresAt: room.expiresAt,
    });
    send(room.sender.socket, {
      type: "join-request",
      requestId,
      deviceName,
      phrase,
    });
  }

  private async approve(
    socket: WebSocket,
    requestId: string,
    approved: boolean,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    const room = context?.roomCode
      ? this.rooms.get(context.roomCode)
      : undefined;
    if (!room || context?.role !== "sender" || room.sender.socket !== socket) {
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "Only the room sender can approve receivers",
      );
    }
    const pending = room.pending;
    if (!pending || pending.requestId !== requestId)
      return this.error(socket, "REQUEST_EXPIRED", "Pairing request expired");
    if (!approved)
      return this.rejectPending(room, "The sender declined this request");

    room.receiver = pending;
    room.pending = undefined;
    this.sessions.set(pending.sessionToken, {
      roomCode: room.code,
      role: "receiver",
    });
    if (pending.socket) {
      const pendingContext = this.contexts.get(pending.socket);
      this.contexts.set(pending.socket, {
        ...pendingContext,
        ip: pendingContext?.ip ?? "unknown",
        roomCode: room.code,
        role: "receiver",
        sessionToken: pending.sessionToken,
      });
    }
    await this.refreshRoom(room, true);
    send(room.sender.socket, {
      type: "peer-approved",
      role: "sender",
      peerName: pending.deviceName,
    });
    send(pending.socket, {
      type: "peer-approved",
      role: "receiver",
      peerName: room.sender.deviceName,
    });
  }

  private async resume(socket: WebSocket, sessionToken: string): Promise<void> {
    const session = this.sessions.get(sessionToken);
    const room = session ? this.rooms.get(session.roomCode) : undefined;
    const peer = session ? this.peerFor(room, session.role) : undefined;
    if (!session || !room || !peer || room.expiresAt <= Date.now())
      return this.error(socket, "SESSION_EXPIRED", "Session expired");

    if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
    peer.disconnectTimer = undefined;
    peer.socket = socket;
    const old = this.contexts.get(socket);
    this.contexts.set(socket, {
      ...old,
      ip: old?.ip ?? "unknown",
      roomCode: room.code,
      role: session.role,
      sessionToken,
    });
    const other = session.role === "sender" ? room.receiver : room.sender;
    if (room.receiver) await this.refreshRoom(room, true);
    send(socket, {
      type: "resumed",
      role: session.role === "pending" ? "receiver" : session.role,
      peerConnected: Boolean(other?.socket),
    });
    send(other?.socket, { type: "peer-online" });
  }

  private async relay(
    socket: WebSocket,
    message: Extract<ClientMessage, { type: "signal" }>,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    const room = context?.roomCode
      ? this.rooms.get(context.roomCode)
      : undefined;
    if (!room || (context?.role !== "sender" && context?.role !== "receiver")) {
      return this.error(
        socket,
        "NOT_PAIRED",
        "Complete sender approval before signaling",
      );
    }
    const target = context.role === "sender" ? room.receiver : room.sender;
    if (!target?.socket)
      return this.error(socket, "PEER_OFFLINE", "Peer is temporarily offline");
    const encoded = encodeMessage(message);
    if (Buffer.byteLength(encoded) > MAX_SIGNAL_BYTES)
      return this.error(
        socket,
        "MESSAGE_TOO_LARGE",
        "Signaling message is too large",
      );
    await this.refreshRoom(room);
    send(target.socket, { type: "signal", data: message.data });
  }

  private requestRecovery(socket: WebSocket): void {
    const context = this.contexts.get(socket);
    const room = context?.roomCode
      ? this.rooms.get(context.roomCode)
      : undefined;
    if (
      !room ||
      context?.role !== "receiver" ||
      room.receiver?.socket !== socket
    ) {
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "Only the paired receiver can request recovery",
      );
    }
    if (!room.sender.socket)
      return this.error(
        socket,
        "PEER_OFFLINE",
        "The sender is temporarily offline",
      );
    send(room.sender.socket, { type: "recovery-requested" });
  }

  private async leave(socket: WebSocket, reason: string): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context?.roomCode || !context.role) return;
    const room = this.rooms.get(context.roomCode);
    if (!room) return;
    if (context.role === "sender") await this.destroy(room.code, reason);
    else if (context.role === "receiver") {
      send(room.sender.socket, { type: "peer-left", reason });
      if (room.receiver) this.sessions.delete(room.receiver.sessionToken);
      room.receiver = undefined;
    } else this.rejectPending(room, reason);
  }

  private rejectPending(room: Room, reason: string): void {
    const pending = room.pending;
    if (!pending) return;
    send(pending.socket, { type: "join-rejected", reason });
    this.sessions.delete(pending.sessionToken);
    room.pending = undefined;
  }

  private async destroy(code: string, reason: string): Promise<void> {
    const room = this.rooms.get(code);
    if (!room) return;
    clearTimeout(room.expiryTimer);
    send(room.sender.socket, { type: "peer-left", reason });
    send(room.receiver?.socket, { type: "peer-left", reason });
    send(room.pending?.socket, { type: "join-rejected", reason });
    this.sessions.delete(room.sender.sessionToken);
    if (room.receiver) this.sessions.delete(room.receiver.sessionToken);
    if (room.pending) this.sessions.delete(room.pending.sessionToken);
    this.rooms.delete(code);
    await this.store.deleteCode(code);
  }

  private peerFor(
    room: Room | undefined,
    role: Role | "pending",
  ): Peer | undefined {
    if (!room) return undefined;
    if (role === "sender") return room.sender;
    if (role === "receiver") return room.receiver;
    return room.pending;
  }

  private async claimCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
      if (await this.store.claimCode(code, config.ROOM_TTL_SECONDS))
        return code;
    }
    throw new Error("Unable to allocate a room code");
  }

  private async allowJoin(ip: string): Promise<boolean> {
    return this.allowAttempt(ip, "join", config.JOIN_ATTEMPTS_PER_MINUTE);
  }

  private async allowAttempt(
    ip: string,
    scope: string,
    limit: number,
  ): Promise<boolean> {
    const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 24);
    return this.store.allowAttempt(`${scope}-${ipHash}`, limit, 60);
  }

  private async refreshForSocket(socket: WebSocket): Promise<void> {
    const context = this.contexts.get(socket);
    const room = context?.roomCode
      ? this.rooms.get(context.roomCode)
      : undefined;
    if (
      !room?.receiver ||
      (context?.role !== "sender" && context?.role !== "receiver")
    )
      return;
    await this.refreshRoom(room);
  }

  private async refreshRoom(room: Room, force = false): Promise<void> {
    const now = Date.now();
    const refreshInterval = Math.max(
      15_000,
      Math.min(60_000, config.ROOM_TTL_SECONDS * 250),
    );
    if (!force && now - room.lastRefreshedAt < refreshInterval) return;
    if (!(await this.store.extendCode(room.code, config.ROOM_TTL_SECONDS))) {
      throw new Error("Could not extend active room reservation");
    }
    room.lastRefreshedAt = now;
    room.expiresAt = now + config.ROOM_TTL_SECONDS * 1000;
    clearTimeout(room.expiryTimer);
    room.expiryTimer = setTimeout(
      () => void this.destroy(room.code, "Room expired"),
      config.ROOM_TTL_SECONDS * 1000,
    );
  }

  private error(socket: WebSocket, code: string, message: string): void {
    send(socket, { type: "error", code, message });
  }
}
