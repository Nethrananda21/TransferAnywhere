import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  MAX_SIGNAL_BYTES,
  encodeMessage,
  type ClientMessage,
  type ServerMessage,
} from "@transfer/protocol";
import { config } from "./config.js";
import type {
  RoomRole,
  RoomStore,
  RoutedEvent,
  SocketEndpoint,
  StoredPeer,
  StoredPendingPeer,
  StoredRoom,
} from "./store.js";
import { createDirectIceServers, createRelayIceServers } from "./turn.js";

type Role = "sender" | "receiver";

/** Minimal signaling transport used by both WebSocket and HTTPS fallback. */
export type SignalingConnection = {
  readyState: number;
  send(payload: string): void;
  close(code?: number, reason?: string): void;
};

type WebSocket = SignalingConnection;

type SocketContext = {
  connectionId: string;
  ip: string;
  roomCode?: string;
  role?: RoomRole;
  sessionToken?: string;
};

type CurrentPeer = {
  context: SocketContext & {
    roomCode: string;
    role: RoomRole;
    sessionToken: string;
  };
  room: StoredRoom;
  peer: StoredPeer;
};

type IceFactories = {
  direct: typeof createDirectIceServers;
  relay: typeof createRelayIceServers;
};

const randomToken = () => randomBytes(32).toString("base64url");

function send(socket: WebSocket | undefined, message: ServerMessage): void {
  if (socket?.readyState !== 1) return;
  try {
    socket.send(encodeMessage(message));
  } catch {
    // Transport close handling owns recovery.
  }
}

export class RoomRegistry {
  private readonly contexts = new WeakMap<WebSocket, SocketContext>();
  private readonly sockets = new Map<string, WebSocket>();
  private readonly cleanupTimers = new Map<string, NodeJS.Timeout>();
  private unsubscribe: (() => Promise<void>) | undefined;

  constructor(
    private readonly store: RoomStore,
    readonly instanceId: string = randomUUID(),
    private readonly iceFactories: IceFactories = {
      direct: createDirectIceServers,
      relay: createRelayIceServers,
    },
    private readonly relayEnabled = config.TURN_ENABLED,
  ) {}

  async start(): Promise<void> {
    if (this.unsubscribe) return;
    this.unsubscribe = await this.store.subscribe(this.instanceId, (event) =>
      this.receiveRoutedEvent(event),
    );
  }

  async close(): Promise<void> {
    for (const timer of this.cleanupTimers.values()) clearTimeout(timer);
    this.cleanupTimers.clear();
    await this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  register(socket: WebSocket, ip: string): void {
    const connectionId = randomUUID();
    this.contexts.set(socket, { connectionId, ip });
    this.sockets.set(connectionId, socket);
  }

  async handle(socket: WebSocket, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case "create-room":
        await this.create(socket, message.deviceName, message.publicKey);
        break;
      case "join-room":
        await this.join(
          socket,
          message.code,
          message.deviceName,
          message.publicKey,
        );
        break;
      case "approve-join":
        await this.approve(socket, message.requestId, message.approved);
        break;
      case "resume":
        await this.resume(socket, message.sessionToken);
        break;
      case "signal":
        await this.forwardSignal(socket, message);
        break;
      case "request-recovery":
        await this.requestRecovery(socket);
        break;
      case "relay-choice":
        await this.relayChoice(socket, message.approved);
        break;
      case "relay-ready":
        await this.relayReady(socket);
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

  async disconnect(socket: WebSocket): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context) return;
    this.sockets.delete(context.connectionId);
    if (!context.roomCode || !context.role || !context.sessionToken) return;
    const disconnectedAt = Date.now();
    const changed = await this.store.withRoomLock(
      context.roomCode,
      async () => {
        const room = await this.store.readRoom(context.roomCode!);
        const peer = this.peerFor(room, context.role!);
        if (!room || !peer || !this.endpointMatches(peer.endpoint, context))
          return false;
        delete peer.endpoint;
        peer.disconnectedAt = disconnectedAt;
        await this.store.writeRoom(room, this.remainingTtl(room));
        return true;
      },
    );
    if (changed)
      this.scheduleDisconnectedCleanup(
        context.roomCode,
        context.role,
        context.sessionToken,
      );
  }

  private async create(
    socket: WebSocket,
    deviceName: string,
    publicKey: string,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context) return;
    if (context.roomCode)
      return this.error(
        socket,
        "ALREADY_IN_ROOM",
        "This connection already has a room",
      );
    if (
      !(await this.allowAttempt(
        context.ip,
        "create",
        config.CREATE_ATTEMPTS_PER_MINUTE,
      ))
    )
      return this.error(
        socket,
        "RATE_LIMITED",
        "Too many rooms created. Try again in a minute.",
      );

    const code = await this.claimCode();
    const sessionToken = randomToken();
    const expiresAt = Date.now() + config.ROOM_TTL_SECONDS * 1_000;
    const room: StoredRoom = {
      code,
      expiresAt,
      sender: {
        deviceName,
        sessionToken,
        publicKey,
        endpoint: this.endpoint(context),
      },
    };
    try {
      await this.store.writeSession(
        sessionToken,
        code,
        config.ROOM_TTL_SECONDS,
      );
      await this.store.writeRoom(room, config.ROOM_TTL_SECONDS);
    } catch (error) {
      await Promise.allSettled([
        this.store.deleteSession(sessionToken),
        this.store.deleteCode(code),
      ]);
      throw error;
    }
    this.bind(socket, code, "sender", sessionToken);
    send(socket, { type: "room-created", code, sessionToken, expiresAt });
  }

  private async join(
    socket: WebSocket,
    code: string,
    deviceName: string,
    publicKey: string,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context) return;
    if (context.roomCode)
      return this.error(
        socket,
        "ALREADY_IN_ROOM",
        "This connection already has a room",
      );
    if (
      !(await this.allowAttempt(
        context.ip,
        "join",
        config.JOIN_ATTEMPTS_PER_MINUTE,
      )) ||
      !(await this.allowAttempt(
        code,
        "room-join",
        config.JOIN_ATTEMPTS_PER_MINUTE,
      ))
    )
      return this.error(
        socket,
        "RATE_LIMITED",
        "Too many pairing attempts. Try again in a minute.",
      );

    const result = await this.store.withRoomLock(code, async () => {
      const room = await this.store.readRoom(code);
      if (!room || room.expiresAt <= Date.now())
        return { status: "missing" } as const;
      await this.removeExpiredPending(room);
      if (!this.isOnline(room.sender)) return { status: "offline" } as const;
      if (room.receiver || room.pending) return { status: "busy" } as const;

      const requestId = randomToken();
      const sessionToken = randomToken();
      const pending: StoredPendingPeer = {
        requestId,
        sessionToken,
        publicKey,
        deviceName,
        endpoint: this.endpoint(context),
        approvalExpiresAt: Date.now() + config.PENDING_APPROVAL_SECONDS * 1_000,
      };
      room.pending = pending;
      await this.store.writeSession(
        sessionToken,
        code,
        this.remainingTtl(room),
      );
      await this.store.writeRoom(room, this.remainingTtl(room));
      return { status: "ok", room, pending } as const;
    });

    if (result.status === "missing")
      return this.error(socket, "ROOM_NOT_FOUND", "Room not found or expired");
    if (result.status === "offline")
      return this.error(
        socket,
        "SENDER_OFFLINE",
        "The sender is temporarily offline",
      );
    if (result.status === "busy")
      return this.error(
        socket,
        "ROOM_BUSY",
        "This room already has a receiver",
      );

    const { room, pending } = result;
    this.bind(socket, code, "pending", pending.sessionToken);
    send(socket, {
      type: "join-pending",
      requestId: pending.requestId,
      sessionToken: pending.sessionToken,
      senderPublicKey: room.sender.publicKey,
      expiresAt: room.expiresAt,
    });
    await this.route(room.sender.endpoint, {
      type: "join-request",
      requestId: pending.requestId,
      deviceName,
      receiverPublicKey: publicKey,
    });
    this.schedulePendingCleanup(code, pending.sessionToken);
  }

  private async approve(
    socket: WebSocket,
    requestId: string,
    approved: boolean,
  ): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context?.roomCode || context.role !== "sender")
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "Only the room sender can approve receivers",
      );

    const result = await this.store.withRoomLock(context.roomCode, async () => {
      const room = await this.store.readRoom(context.roomCode!);
      if (!room || !this.isCurrent(room.sender, context))
        return { status: "unauthorized" } as const;
      const pending = room.pending;
      if (
        !pending ||
        pending.requestId !== requestId ||
        pending.approvalExpiresAt <= Date.now()
      )
        return { status: "expired" } as const;
      delete room.pending;
      if (!approved) {
        await this.store.writeRoom(room, this.remainingTtl(room));
        await this.store.deleteSession(pending.sessionToken);
        return { status: "denied", pending } as const;
      }
      const receiver: StoredPeer = {
        deviceName: pending.deviceName,
        sessionToken: pending.sessionToken,
        publicKey: pending.publicKey,
        ...(pending.endpoint ? { endpoint: pending.endpoint } : {}),
        ...(pending.disconnectedAt === undefined
          ? {}
          : { disconnectedAt: pending.disconnectedAt }),
      };
      room.receiver = receiver;
      await this.refreshRoom(room, true);
      return { status: "approved", room, receiver } as const;
    });

    if (result.status === "unauthorized")
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "Only the room sender can approve receivers",
      );
    if (result.status === "expired")
      return this.error(socket, "REQUEST_EXPIRED", "Pairing request expired");
    if (result.status === "denied") {
      await this.route(result.pending.endpoint, {
        type: "join-rejected",
        reason: "The sender declined this request",
      });
      return;
    }

    const { room, receiver } = result;
    await Promise.all([
      this.route(room.sender.endpoint, {
        type: "peer-approved",
        role: "sender",
        peerName: receiver.deviceName,
        peerPublicKey: receiver.publicKey,
        ice: this.iceMessage("direct"),
      }),
      this.route(
        receiver.endpoint,
        {
          type: "peer-approved",
          role: "receiver",
          peerName: room.sender.deviceName,
          peerPublicKey: room.sender.publicKey,
          ice: this.iceMessage("direct"),
        },
        {
          roomCode: room.code,
          role: "receiver",
          sessionToken: receiver.sessionToken,
        },
      ),
    ]);
  }

  private async resume(socket: WebSocket, sessionToken: string): Promise<void> {
    const existing = this.contexts.get(socket);
    if (existing?.roomCode)
      return this.error(
        socket,
        "ALREADY_IN_ROOM",
        "This connection already has a room",
      );
    const code = await this.store.readSession(sessionToken);
    if (!code) return this.error(socket, "SESSION_EXPIRED", "Session expired");
    const context = this.contexts.get(socket);
    if (!context) return;

    const result = await this.store.withRoomLock(code, async () => {
      const room = await this.store.readRoom(code);
      if (!room || room.expiresAt <= Date.now()) return undefined;
      const located = this.findPeerByToken(room, sessionToken);
      if (!located) return undefined;
      if (
        located.role === "pending" &&
        room.pending!.approvalExpiresAt <= Date.now()
      ) {
        await this.store.deleteSession(sessionToken);
        delete room.pending;
        await this.store.writeRoom(room, this.remainingTtl(room));
        return undefined;
      }
      const rotatedToken = randomToken();
      const previousEndpoint = located.peer.endpoint;
      located.peer.sessionToken = rotatedToken;
      located.peer.endpoint = this.endpoint(context);
      delete located.peer.disconnectedAt;
      await this.store.writeSession(
        rotatedToken,
        room.code,
        this.remainingTtl(room),
      );
      await this.store.writeRoom(room, this.remainingTtl(room));
      await this.store.deleteSession(sessionToken);
      const other = located.role === "sender" ? room.receiver : room.sender;
      return {
        room,
        role: located.role,
        peer: located.peer,
        other,
        previousEndpoint,
        rotatedToken,
      };
    });
    if (!result)
      return this.error(socket, "SESSION_EXPIRED", "Session expired");

    const role = result.role === "pending" ? "receiver" : result.role;
    this.bind(socket, code, result.role, result.rotatedToken);
    if (
      result.previousEndpoint &&
      !this.endpointMatches(result.previousEndpoint, this.contexts.get(socket)!)
    )
      await this.routeEvent(result.previousEndpoint, {
        connectionId: result.previousEndpoint.connectionId,
        close: { code: 4001, reason: "Session resumed elsewhere" },
      });
    const paired = result.role !== "pending" && result.other;
    send(socket, {
      type: "resumed",
      role,
      sessionToken: result.rotatedToken,
      peerConnected: Boolean(paired && this.isOnline(paired)),
      ...(paired
        ? {
            peerName: paired.deviceName,
            peerPublicKey: paired.publicKey,
            ice: this.iceMessage(
              this.relayEnabled && result.room.relay?.enabled
                ? "relay"
                : "direct",
            ),
          }
        : {}),
    });
    if (paired && this.isOnline(paired))
      await this.route(paired.endpoint, { type: "peer-online" });
  }

  private async forwardSignal(
    socket: WebSocket,
    message: Extract<ClientMessage, { type: "signal" }>,
  ): Promise<void> {
    const current = await this.currentPeer(socket, ["sender", "receiver"]);
    if (!current)
      return this.error(
        socket,
        "NOT_PAIRED",
        "Complete sender approval before signaling",
      );
    const target =
      current.context.role === "sender"
        ? current.room.receiver
        : current.room.sender;
    if (!target || !this.isOnline(target))
      return this.error(socket, "PEER_OFFLINE", "Peer is temporarily offline");
    const encoded = encodeMessage(message);
    if (Buffer.byteLength(encoded) > MAX_SIGNAL_BYTES)
      return this.error(
        socket,
        "MESSAGE_TOO_LARGE",
        "Signaling message is too large",
      );
    await this.refreshForSocket(socket);
    await this.route(target.endpoint, {
      type: "signal",
      payload: message.payload,
    });
  }

  private async requestRecovery(socket: WebSocket): Promise<void> {
    const current = await this.currentPeer(socket, ["receiver"]);
    if (!current)
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "Only the paired receiver can request recovery",
      );
    if (!this.isOnline(current.room.sender))
      return this.error(
        socket,
        "PEER_OFFLINE",
        "The sender is temporarily offline",
      );
    await this.route(current.room.sender.endpoint, {
      type: "recovery-requested",
    });
  }

  private async relayChoice(
    socket: WebSocket,
    approved: boolean,
  ): Promise<void> {
    if (!this.relayEnabled)
      return this.error(
        socket,
        "RELAY_DISABLED",
        "TURN relay transfers are currently disabled",
      );
    const current = await this.currentPeer(socket, ["sender", "receiver"]);
    if (!current)
      return this.error(
        socket,
        "NOT_PAIRED",
        "Complete sender approval before changing the file route",
      );
    if (!current.room.receiver)
      return this.error(socket, "PEER_OFFLINE", "The peer is not connected");
    if (approved && this.iceFactories.relay().iceServers.length === 0)
      return this.error(
        socket,
        "RELAY_UNAVAILABLE",
        "The encrypted relay is temporarily unavailable",
      );

    const result = await this.store.withRoomLock(
      current.room.code,
      async () => {
        const room = await this.store.readRoom(current.room.code);
        const peer = this.peerFor(room, current.context.role);
        if (
          !room ||
          !room.receiver ||
          !peer ||
          !this.isCurrent(peer, current.context)
        )
          return { status: "unauthorized" } as const;
        if (room.relay?.enabled) return { status: "enabled", room } as const;
        if (!approved) {
          delete room.relay;
          await this.store.writeRoom(room, this.remainingTtl(room));
          return { status: "declined", room } as const;
        }

        room.relay ??= {
          requestedBy: current.context.role as Role,
          senderApproved: false,
          receiverApproved: false,
          senderReady: false,
          receiverReady: false,
          enabled: false,
        };
        if (current.context.role === "sender") room.relay.senderApproved = true;
        else room.relay.receiverApproved = true;
        await this.store.writeRoom(room, this.remainingTtl(room));
        return room.relay.senderApproved && room.relay.receiverApproved
          ? ({ status: "preparing", room } as const)
          : ({ status: "waiting", room } as const);
      },
    );

    if (result.status === "unauthorized")
      return this.error(
        socket,
        "NOT_AUTHORIZED",
        "This connection can no longer change the file route",
      );
    if (result.status === "enabled") {
      send(socket, { type: "relay-switch" });
      return;
    }
    if (result.status === "declined") {
      await Promise.all([
        this.route(result.room.sender.endpoint, { type: "relay-declined" }),
        this.route(result.room.receiver?.endpoint, { type: "relay-declined" }),
      ]);
      return;
    }
    if (result.status === "waiting") {
      const requester = this.peerFor(result.room, current.context.role)!;
      const other =
        current.context.role === "sender"
          ? result.room.receiver
          : result.room.sender;
      await this.route(other?.endpoint, {
        type: "relay-requested",
        peerName: requester.deviceName,
      });
      return;
    }

    await Promise.all([
      this.route(result.room.sender.endpoint, {
        type: "relay-preparing",
        ice: this.iceMessage("relay"),
      }),
      this.route(result.room.receiver!.endpoint, {
        type: "relay-preparing",
        ice: this.iceMessage("relay"),
      }),
    ]);
  }

  private async relayReady(socket: WebSocket): Promise<void> {
    if (!this.relayEnabled)
      return this.error(
        socket,
        "RELAY_DISABLED",
        "TURN relay transfers are currently disabled",
      );
    const current = await this.currentPeer(socket, ["sender", "receiver"]);
    if (!current)
      return this.error(
        socket,
        "NOT_PAIRED",
        "Complete sender approval before changing the file route",
      );
    const result = await this.store.withRoomLock(
      current.room.code,
      async () => {
        const room = await this.store.readRoom(current.room.code);
        const peer = this.peerFor(room, current.context.role);
        if (
          !room?.receiver ||
          !peer ||
          !this.isCurrent(peer, current.context) ||
          !room.relay?.senderApproved ||
          !room.relay.receiverApproved
        )
          return undefined;
        if (current.context.role === "sender") room.relay.senderReady = true;
        else room.relay.receiverReady = true;
        const switchNow =
          !room.relay.enabled &&
          room.relay.senderReady &&
          room.relay.receiverReady;
        if (switchNow) room.relay.enabled = true;
        await this.store.writeRoom(room, this.remainingTtl(room));
        return { room, switchNow, enabled: room.relay.enabled };
      },
    );
    if (!result)
      return this.error(
        socket,
        "RELAY_NOT_APPROVED",
        "Both devices must approve the encrypted relay first",
      );
    if (!result.switchNow) {
      if (result.enabled) send(socket, { type: "relay-switch" });
      return;
    }
    await Promise.all([
      this.route(result.room.sender.endpoint, { type: "relay-switch" }),
      this.route(result.room.receiver!.endpoint, { type: "relay-switch" }),
    ]);
  }

  private async leave(socket: WebSocket, reason: string): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context?.roomCode || !context.role) return;
    const notifications: Array<{
      endpoint: SocketEndpoint | undefined;
      message: ServerMessage;
    }> = [];
    await this.store.withRoomLock(context.roomCode, async () => {
      const room = await this.store.readRoom(context.roomCode!);
      const peer = this.peerFor(room, context.role!);
      if (!room || !peer || !this.isCurrent(peer, context)) return;
      if (context.role === "sender") {
        if (room.receiver)
          notifications.push({
            endpoint: room.receiver.endpoint,
            message: { type: "peer-left", reason },
          });
        if (room.pending)
          notifications.push({
            endpoint: room.pending.endpoint,
            message: { type: "join-rejected", reason },
          });
        await this.deleteRoom(room);
      } else if (context.role === "receiver") {
        notifications.push({
          endpoint: room.sender.endpoint,
          message: { type: "peer-left", reason },
        });
        if (room.receiver)
          await this.store.deleteSession(room.receiver.sessionToken);
        delete room.receiver;
        delete room.relay;
        await this.store.writeRoom(room, this.remainingTtl(room));
      } else {
        if (room.pending)
          await this.store.deleteSession(room.pending.sessionToken);
        delete room.pending;
        await this.store.writeRoom(room, this.remainingTtl(room));
      }
    });
    await Promise.all(
      notifications.map(({ endpoint, message }) =>
        this.route(endpoint, message),
      ),
    );
    const current = this.contexts.get(socket);
    if (current)
      this.contexts.set(socket, {
        connectionId: current.connectionId,
        ip: current.ip,
      });
  }

  private async currentPeer(
    socket: WebSocket,
    roles: readonly RoomRole[],
  ): Promise<CurrentPeer | undefined> {
    const context = this.contexts.get(socket);
    if (
      !context?.roomCode ||
      !context.role ||
      !context.sessionToken ||
      !roles.includes(context.role)
    )
      return undefined;
    const room = await this.store.readRoom(context.roomCode);
    const peer = this.peerFor(room, context.role);
    if (!room || !peer || !this.isCurrent(peer, context)) return undefined;
    return {
      context: context as CurrentPeer["context"],
      room,
      peer,
    };
  }

  private async refreshForSocket(socket: WebSocket): Promise<void> {
    const context = this.contexts.get(socket);
    if (!context?.roomCode || !context.role || !context.sessionToken) return;
    let stalePeer: { role: Role; token: string } | undefined;
    await this.store.withRoomLock(context.roomCode, async () => {
      const room = await this.store.readRoom(context.roomCode!);
      const peer = this.peerFor(room, context.role!);
      if (!room || !peer || !this.isCurrent(peer, context)) return;
      peer.endpoint = this.endpoint(context);
      delete peer.disconnectedAt;
      const otherRole: Role | undefined =
        context.role === "sender"
          ? room.receiver
            ? "receiver"
            : undefined
          : context.role === "receiver"
            ? "sender"
            : undefined;
      const other = otherRole ? this.peerFor(room, otherRole) : undefined;
      if (otherRole && other && this.peerHasExpired(other))
        stalePeer = { role: otherRole, token: other.sessionToken };
      if (room.receiver) await this.refreshRoom(room);
      else await this.store.writeRoom(room, this.remainingTtl(room));
    });
    if (stalePeer)
      await this.expirePeer(
        context.roomCode,
        stalePeer.role,
        stalePeer.token,
        "Peer disconnected",
      );
  }

  private async refreshRoom(room: StoredRoom, force = false): Promise<void> {
    const now = Date.now();
    const refreshThreshold = Math.max(
      15_000,
      Math.min(60_000, config.ROOM_TTL_SECONDS * 250),
    );
    if (
      !force &&
      room.expiresAt - now > config.ROOM_TTL_SECONDS * 1_000 - refreshThreshold
    ) {
      await this.store.writeRoom(room, this.remainingTtl(room));
      return;
    }
    if (!(await this.store.extendCode(room.code, config.ROOM_TTL_SECONDS)))
      throw new Error("Could not extend active room reservation");
    room.expiresAt = now + config.ROOM_TTL_SECONDS * 1_000;
    await Promise.all([
      this.store.writeRoom(room, config.ROOM_TTL_SECONDS),
      this.store.writeSession(
        room.sender.sessionToken,
        room.code,
        config.ROOM_TTL_SECONDS,
      ),
      ...(room.receiver
        ? [
            this.store.writeSession(
              room.receiver.sessionToken,
              room.code,
              config.ROOM_TTL_SECONDS,
            ),
          ]
        : []),
    ]);
  }

  private schedulePendingCleanup(code: string, token: string): void {
    const timerKey = `pending:${code}:${token}`;
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timerKey);
      void this.expirePeer(code, "pending", token, "Pairing request expired");
    }, config.PENDING_APPROVAL_SECONDS * 1_000);
    this.cleanupTimers.set(timerKey, timer);
  }

  private scheduleDisconnectedCleanup(
    code: string,
    role: RoomRole,
    token: string,
  ): void {
    const timerKey = `disconnected:${code}:${token}`;
    const existing = this.cleanupTimers.get(timerKey);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timerKey);
      void this.expirePeer(code, role, token, "Peer disconnected");
    }, config.PEER_RECONNECT_GRACE_SECONDS * 1_000);
    this.cleanupTimers.set(timerKey, timer);
  }

  private async expirePeer(
    code: string,
    role: RoomRole,
    token: string,
    reason: string,
  ): Promise<void> {
    let notification:
      | { endpoint: SocketEndpoint | undefined; message: ServerMessage }
      | undefined;
    await this.store.withRoomLock(code, async () => {
      const room = await this.store.readRoom(code);
      const peer = this.peerFor(room, role);
      if (!room || !peer || peer.sessionToken !== token) return;
      if (role === "pending") {
        if ((room.pending?.approvalExpiresAt ?? 0) > Date.now()) return;
      } else if (!this.peerHasExpired(peer)) return;
      if (role === "sender") {
        const other = room.receiver ?? room.pending;
        if (other)
          notification = {
            endpoint: other.endpoint,
            message:
              room.receiver === other
                ? { type: "peer-left", reason }
                : { type: "join-rejected", reason },
          };
        await this.deleteRoom(room);
      } else if (role === "receiver") {
        notification = {
          endpoint: room.sender.endpoint,
          message: { type: "peer-left", reason },
        };
        if (room.receiver)
          await this.store.deleteSession(room.receiver.sessionToken);
        delete room.receiver;
        delete room.relay;
        await this.store.writeRoom(room, this.remainingTtl(room));
      } else {
        if (room.pending)
          await this.store.deleteSession(room.pending.sessionToken);
        delete room.pending;
        await this.store.writeRoom(room, this.remainingTtl(room));
      }
    });
    if (notification)
      await this.route(notification.endpoint, notification.message);
  }

  private async removeExpiredPending(room: StoredRoom): Promise<void> {
    if (!room.pending || room.pending.approvalExpiresAt > Date.now()) return;
    await this.store.deleteSession(room.pending.sessionToken);
    delete room.pending;
    await this.store.writeRoom(room, this.remainingTtl(room));
  }

  private async deleteRoom(room: StoredRoom): Promise<void> {
    await Promise.allSettled([
      this.store.deleteSession(room.sender.sessionToken),
      ...(room.receiver
        ? [this.store.deleteSession(room.receiver.sessionToken)]
        : []),
      ...(room.pending
        ? [this.store.deleteSession(room.pending.sessionToken)]
        : []),
    ]);
    await this.store.deleteRoom(room.code);
  }

  private peerFor(
    room: StoredRoom | undefined,
    role: RoomRole,
  ): StoredPeer | undefined {
    if (!room) return undefined;
    if (role === "sender") return room.sender;
    if (role === "receiver") return room.receiver;
    return room.pending;
  }

  private findPeerByToken(
    room: StoredRoom,
    token: string,
  ): { role: RoomRole; peer: StoredPeer } | undefined {
    if (room.sender.sessionToken === token)
      return { role: "sender", peer: room.sender };
    if (room.receiver?.sessionToken === token)
      return { role: "receiver", peer: room.receiver };
    if (room.pending?.sessionToken === token)
      return { role: "pending", peer: room.pending };
    return undefined;
  }

  private endpoint(context: SocketContext): SocketEndpoint {
    return {
      instanceId: this.instanceId,
      connectionId: context.connectionId,
      onlineUntil: Date.now() + config.PEER_RECONNECT_GRACE_SECONDS * 1_000,
    };
  }

  private endpointMatches(
    endpoint: SocketEndpoint | undefined,
    context: SocketContext,
  ): boolean {
    return (
      endpoint?.instanceId === this.instanceId &&
      endpoint.connectionId === context.connectionId
    );
  }

  private isCurrent(peer: StoredPeer, context: SocketContext): boolean {
    return (
      peer.sessionToken === context.sessionToken &&
      this.endpointMatches(peer.endpoint, context)
    );
  }

  private isOnline(peer: StoredPeer | undefined): peer is StoredPeer & {
    endpoint: SocketEndpoint;
  } {
    return Boolean(peer?.endpoint && peer.endpoint.onlineUntil > Date.now());
  }

  private peerHasExpired(peer: StoredPeer): boolean {
    if (peer.endpoint) return peer.endpoint.onlineUntil <= Date.now();
    return (
      peer.disconnectedAt !== undefined &&
      peer.disconnectedAt + config.PEER_RECONNECT_GRACE_SECONDS * 1_000 <=
        Date.now()
    );
  }

  private bind(
    socket: WebSocket,
    roomCode: string,
    role: RoomRole,
    sessionToken: string,
  ): void {
    const current = this.contexts.get(socket);
    if (!current) return;
    this.contexts.set(socket, { ...current, roomCode, role, sessionToken });
  }

  private receiveRoutedEvent(event: RoutedEvent): void {
    const socket = this.sockets.get(event.connectionId);
    if (!socket) return;
    if (event.bind)
      this.bind(
        socket,
        event.bind.roomCode,
        event.bind.role,
        event.bind.sessionToken,
      );
    if (event.message) send(socket, event.message);
    if (event.close) socket.close(event.close.code, event.close.reason);
  }

  private async route(
    endpoint: SocketEndpoint | undefined,
    message: ServerMessage,
    bind?: RoutedEvent["bind"],
  ): Promise<void> {
    if (!endpoint) return;
    await this.routeEvent(endpoint, {
      connectionId: endpoint.connectionId,
      message,
      ...(bind ? { bind } : {}),
    });
  }

  private async routeEvent(
    endpoint: SocketEndpoint,
    event: RoutedEvent,
  ): Promise<void> {
    if (endpoint.instanceId === this.instanceId) this.receiveRoutedEvent(event);
    else await this.store.publish(endpoint.instanceId, event);
  }

  private async claimCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
      if (await this.store.claimCode(code, config.ROOM_TTL_SECONDS))
        return code;
    }
    throw new Error("Unable to allocate a room code");
  }

  private async allowAttempt(
    value: string,
    scope: string,
    limit: number,
  ): Promise<boolean> {
    const hash = createHash("sha256").update(value).digest("hex").slice(0, 24);
    return this.store.allowAttempt(`${scope}-${hash}`, limit, 60);
  }

  private remainingTtl(room: StoredRoom): number {
    return Math.max(1, Math.ceil((room.expiresAt - Date.now()) / 1_000));
  }

  private error(socket: WebSocket, code: string, message: string): void {
    send(socket, { type: "error", code, message });
  }

  private iceMessage(policy: "direct" | "relay") {
    const effectivePolicy = this.relayEnabled ? policy : "direct";
    return {
      policy: effectivePolicy,
      ...(effectivePolicy === "relay"
        ? this.iceFactories.relay()
        : this.iceFactories.direct()),
      reconnectGraceSeconds: config.PEER_RECONNECT_GRACE_SECONDS,
      relayAvailable: this.relayEnabled,
    };
  }
}
