import {
  encodeMessage,
  parseTransferControl,
  type ClientMessage,
  type IceServerConfig,
  type TransferControlMessage,
  type TransferFile,
  type TransferManifest,
} from "@transfer/protocol";
import { HashClient } from "./hash.js";
import { FileWindowReader } from "./file-reader.js";
import type { ReceiveSink, SavedFile } from "./storage.js";
import { TransferRateEstimator } from "./transfer-rate.js";

const FRAME_MAGIC = 0x54414631;
const HEADER_BYTES = 20;
const KIB = 1024;
const MIB = 1024 * KIB;

export type TransferTuning = {
  chunkSizeCap: number;
  readWindowSize: number;
  highWaterMark: number;
  hashPipelineDepth: number;
  iceCandidatePoolSize: number;
  progressIntervalMs: number;
};

/**
 * Keep memory and UI work bounded on modest hardware while allowing capable
 * devices to build a larger SCTP queue for high-throughput local transfers.
 * Missing hints use the balanced profile because browsers may omit them.
 */
export function chooseTransferTuning(
  deviceMemory?: number,
  hardwareConcurrency?: number,
): TransferTuning {
  if (
    (deviceMemory !== undefined && deviceMemory <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2)
  ) {
    return {
      chunkSizeCap: 64 * KIB,
      readWindowSize: 512 * KIB,
      highWaterMark: 2 * MIB,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 1,
      progressIntervalMs: 250,
    };
  }
  if (
    (deviceMemory !== undefined && deviceMemory <= 4) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 4)
  ) {
    return {
      chunkSizeCap: 256 * KIB,
      readWindowSize: 1 * MIB,
      highWaterMark: 4 * MIB,
      hashPipelineDepth: 8,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 180,
    };
  }
  if ((deviceMemory ?? 0) >= 8 && (hardwareConcurrency ?? 0) >= 8) {
    return {
      chunkSizeCap: 256 * KIB,
      readWindowSize: 2 * MIB,
      highWaterMark: 8 * MIB,
      hashPipelineDepth: 16,
      iceCandidatePoolSize: 4,
      progressIntervalMs: 120,
    };
  }
  return {
    chunkSizeCap: 256 * KIB,
    readWindowSize: 1 * MIB,
    highWaterMark: 4 * MIB,
    hashPipelineDepth: 8,
    iceCandidatePoolSize: 2,
    progressIntervalMs: 150,
  };
}

export function reconnectDelayMs(attempt: number): number {
  return [1_500, 3_000, 5_000, 8_000, 12_000, 15_000][
    Math.min(Math.max(0, attempt), 5)
  ]!;
}

class RecoveryInterrupted extends Error {
  constructor() {
    super("Transfer transport is being restored");
    this.name = "RecoveryInterrupted";
  }
}

export type PeerStatus =
  "connecting" | "connected" | "disconnected" | "failed" | "closed";
export type TransportKind = "local-direct" | "direct" | "relayed" | "unknown";

export function routeChunkSizeCap(
  deviceCap: number,
  transport: TransportKind,
): number {
  const routeCap = transport === "local-direct" ? 256 * KIB : 128 * KIB;
  return Math.min(deviceCap, routeCap);
}

export function isValidProgressAck(
  offset: number,
  previousOffset: number,
  fileSize: number,
): boolean {
  return (
    Number.isSafeInteger(offset) &&
    offset >= previousOffset &&
    offset <= fileSize
  );
}

type CandidateStats = RTCStats & {
  address?: string;
  candidateType?: RTCIceCandidateType;
  ip?: string;
};

export function classifyTransport(
  local?: CandidateStats,
  remote?: CandidateStats,
): TransportKind {
  if (!local || !remote) return "unknown";
  if (local.candidateType === "relay" || remote.candidateType === "relay")
    return "relayed";

  // The selected remote address describes where payload packets are actually
  // sent. A private/link-local address or an mDNS name can only be reached on
  // the local/private network, even when hotspot NAT makes ICE call the
  // candidate `prflx` or `srflx` instead of `host`.
  const remoteAddress = remote.address ?? remote.ip;
  if (remoteAddress && isPrivateNetworkAddress(remoteAddress))
    return "local-direct";

  // Do not infer "internet" from candidate type alone. Browsers can hide the
  // address, and globally addressed IPv6 host candidates may work either on
  // the same link or over the internet.
  return "direct";
}

export function isPrivateNetworkAddress(input: string): boolean {
  let address = input.trim().toLowerCase();
  if (!address) return false;
  if (address.endsWith(".local")) return true;

  if (address.startsWith("[")) address = address.slice(1, address.indexOf("]"));
  address = address.split("%", 1)[0] ?? address;

  const mappedIpv4 = address.match(
    /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/,
  )?.[1];
  if (mappedIpv4) {
    const octets = mappedIpv4.split(".").map(Number);
    if (octets.length !== 4 || octets.some((octet) => octet > 255))
      return false;
    return (
      octets[0] === 10 ||
      octets[0] === 127 ||
      (octets[0] === 169 && octets[1] === 254) ||
      (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    );
  }

  if (address === "::1") return true;
  const firstIpv6Group = Number.parseInt(address.split(":", 1)[0] ?? "", 16);
  return (
    Number.isFinite(firstIpv6Group) &&
    ((firstIpv6Group & 0xfe00) === 0xfc00 ||
      (firstIpv6Group & 0xffc0) === 0xfe80)
  );
}

export type TransferProgress = {
  fileId: string;
  fileBytes: number;
  fileSize: number;
  totalBytes: number;
  totalSize: number;
  bytesPerSecond: number;
};

export type PauseReason = "user" | "background";
export type TransferPauseState = {
  paused: boolean;
  local: boolean;
  remote: boolean;
  localReason: PauseReason | undefined;
  remoteReason: PauseReason | undefined;
};

export type PeerEvents = {
  onSignal: (data: SignalData) => Promise<void>;
  onRecoveryRequest: () => Promise<void>;
  onStatus: (status: PeerStatus) => void;
  onTransport: (transport: TransportKind) => void;
  onManifest: (manifest: TransferManifest) => void;
  onProgress: (progress: TransferProgress) => void;
  onFinalizing: (fileName: string) => void;
  onFileSaved: (file: SavedFile) => void;
  onActiveChange: (active: boolean) => void;
  onPauseChange: (state: TransferPauseState) => void;
  onCancelled: (reason: string) => void;
  onComplete: () => void;
  onError: (message: string) => void;
};

export type SignalData = Extract<ClientMessage, { type: "signal" }>["data"];

export type SenderFile = TransferFile & { source: File };
type ReceiverReadyState = {
  offsets: Record<string, number>;
  verifiedFileIds: string[];
};

export function planResume(
  files: readonly TransferFile[],
  ready: ReceiverReadyState,
) {
  const verified = new Set(ready.verifiedFileIds);
  return {
    completedBytes: files.reduce(
      (total, file) => total + (verified.has(file.id) ? file.size : 0),
      0,
    ),
    pendingFileIds: files
      .filter((file) => !verified.has(file.id))
      .map((file) => file.id),
  };
}

export class PeerTransfer {
  private pc!: RTCPeerConnection;
  private readonly hash = new HashClient();
  private readonly tuning: TransferTuning;
  private controlChannel: RTCDataChannel | undefined;
  private dataChannel: RTCDataChannel | undefined;
  private manifest?: TransferManifest;
  private senderFiles: SenderFile[] = [];
  private sink?: ReceiveSink;
  private controlQueue: Promise<void> = Promise.resolve();
  private receiveQueue: Promise<void> = Promise.resolve();
  private remoteDescriptionSet = false;
  private readonly pendingCandidates: (RTCIceCandidateInit | null)[] = [];
  private transferStarted = false;
  private readyState: ReceiverReadyState | undefined;
  private active = false;
  private completed = false;
  private cancelled = false;
  private closed = false;
  private readonly localPauseReasons = new Set<PauseReason>();
  private remotePaused = false;
  private remotePauseReason: PauseReason | undefined;
  private lastPauseState = "false:false";
  private readonly pauseWaiters = new Set<{
    resolve: () => void;
    reject: (error: Error) => void;
  }>();
  private bytesCompleted = 0;
  private lastProgressAt = 0;
  private progressInitialized = false;
  private readonly transferRate = new TransferRateEstimator();
  private recoveryTimer: number | undefined;
  private recoveryAttempt = 0;
  private recoveryInFlight = false;
  private forceConnectionReset = false;
  private recoveryDeadline = 0;
  private replacingConnection = false;
  private connectionGeneration = 0;
  private transferEpoch = 0;
  private localDescriptionPublished = false;
  private bufferedLocalCandidates: SignalData[] = [];
  private readonly fileReadyWaiters = new Map<
    string,
    {
      offset: number;
      resolve: () => void;
      reject: (error: Error) => void;
      timeout: number;
    }
  >();
  private readonly verificationWaiters = new Map<
    string,
    { resolve: () => void; reject: (error: Error) => void; timeout: number }
  >();
  private readonly receivedOffsets = new Map<string, number>();
  private readonly acknowledgedOffsets = new Map<string, number>();
  private readonly sentProgressAcks = new Map<
    string,
    { offset: number; at: number }
  >();
  private readonly verifiedFiles = new Set<string>();
  private transportKind: TransportKind = "unknown";
  private readonly pendingFileCompletions = new Map<string, string>();
  private readonly verifyingFiles = new Set<string>();
  private heartbeatTimer: number | undefined;
  private lastPeerActivityAt = performance.now();

  constructor(
    private readonly role: "sender" | "receiver",
    private readonly iceServers: IceServerConfig[],
    private readonly events: PeerEvents,
    private readonly reconnectGraceSeconds = 120,
  ) {
    const hints = navigator as Navigator & { deviceMemory?: number };
    this.tuning = chooseTransferTuning(
      hints.deviceMemory,
      hints.hardwareConcurrency,
    );
    this.setupConnection(role === "sender");
  }

  private setupConnection(createChannels: boolean): void {
    const generation = this.connectionGeneration;
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers as RTCIceServer[],
      iceCandidatePoolSize: this.tuning.iceCandidatePoolSize,
    });
    this.pc = pc;
    this.remoteDescriptionSet = false;
    this.pendingCandidates.length = 0;
    this.localDescriptionPublished = false;
    this.bufferedLocalCandidates = [];

    pc.addEventListener("icecandidate", (event) => {
      if (pc !== this.pc || generation !== this.connectionGeneration) return;
      const signal: SignalData = {
        kind: "candidate",
        generation,
        candidate: event.candidate
          ? {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            }
          : null,
      };
      if (!this.localDescriptionPublished)
        this.bufferedLocalCandidates.push(signal);
      else
        void this.events.onSignal(signal).catch(() => this.scheduleRecovery());
    });
    pc.addEventListener("connectionstatechange", () => {
      if (pc === this.pc) this.handleConnectionState();
    });
    pc.addEventListener("datachannel", (event) => {
      if (pc === this.pc) this.attachChannel(event.channel);
      else event.channel.close();
    });

    if (createChannels) {
      this.attachChannel(pc.createDataChannel("control-v1", { ordered: true }));
      this.attachChannel(
        pc.createDataChannel("transfer-v2", { ordered: true }),
      );
    }
  }

  async startSender(files: File[]): Promise<void> {
    this.senderFiles = files.map((source) => ({
      id: crypto.randomUUID(),
      name: source.name,
      size: source.size,
      type: source.type || "application/octet-stream",
      lastModified: source.lastModified,
      source,
    }));
    this.manifest = {
      transferId: crypto.randomUUID(),
      files: this.senderFiles.map((file) => ({
        id: file.id,
        name: file.name,
        size: file.size,
        type: file.type,
        lastModified: file.lastModified,
      })),
      totalBytes: this.senderFiles.reduce(
        (total, file) => total + file.size,
        0,
      ),
    };
    await this.makeOffer();
  }

  async handleSignal(data: SignalData): Promise<void> {
    try {
      const generation = data.generation ?? 0;
      if (generation < this.connectionGeneration) return;
      if (generation > this.connectionGeneration) {
        if (
          data.kind !== "description" ||
          data.description.type !== "offer" ||
          !data.reset
        )
          return;
        this.replaceConnection(generation, false);
      }
      if (data.kind === "description") {
        await this.pc.setRemoteDescription(
          data.description as RTCSessionDescriptionInit,
        );
        this.remoteDescriptionSet = true;
        await Promise.all(
          this.pendingCandidates
            .splice(0)
            .map((candidate) => this.pc.addIceCandidate(candidate)),
        );
        if (data.description.type === "offer") {
          this.localDescriptionPublished = false;
          this.bufferedLocalCandidates = [];
          await this.pc.setLocalDescription(await this.pc.createAnswer());
          await this.publishLocalDescription(false);
        }
      } else if (this.remoteDescriptionSet) {
        await this.pc.addIceCandidate(
          data.candidate as RTCIceCandidateInit | null,
        );
      } else {
        this.pendingCandidates.push(
          data.candidate as RTCIceCandidateInit | null,
        );
      }
    } catch (error) {
      if (this.active || this.transferStarted) {
        this.events.onStatus("disconnected");
        this.scheduleRecovery();
      } else this.fail(error, "WebRTC negotiation failed");
    }
  }

  recover(forceConnectionReset = false): void {
    if (this.closed || this.cancelled || this.completed) return;
    this.forceConnectionReset ||= forceConnectionReset;
    this.events.onStatus("disconnected");
    this.scheduleRecovery(0);
  }

  accept(sink: ReceiveSink): void {
    if (!this.manifest) throw new Error("No transfer manifest is available");
    this.sink = sink;
    this.bytesCompleted = 0;
    this.resetProgressClock();
    this.setActive(true);
    this.sendControl({
      type: "ready",
      transferId: this.manifest.transferId,
      offsets: {},
      verifiedFileIds: [],
    });
  }

  setPaused(reason: PauseReason, paused: boolean): void {
    const wasLocallyPaused = this.localPauseReasons.size > 0;
    if (paused) this.localPauseReasons.add(reason);
    else this.localPauseReasons.delete(reason);
    const locallyPaused = this.localPauseReasons.size > 0;
    this.publishPauseState();
    if (
      wasLocallyPaused !== locallyPaused &&
      this.controlChannel?.readyState === "open"
    ) {
      this.sendPauseState();
    }
  }

  cancel(reason = "Transfer cancelled"): void {
    if (this.closed || this.completed || this.cancelled) return;
    this.cancelled = true;
    if (this.controlChannel?.readyState === "open") {
      try {
        this.sendControl({ type: "cancel", reason });
      } catch {
        // The channel can close between the ready-state check and send().
      }
    }
    void this.sink?.abort().catch(() => undefined);
    this.events.onCancelled(reason);
    this.setActive(false);
    this.dataChannel?.close();
    window.setTimeout(() => this.close(), 100);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (!this.completed && !this.cancelled)
      void this.sink?.abort().catch(() => undefined);
    if (this.recoveryTimer) window.clearTimeout(this.recoveryTimer);
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    this.controlChannel?.close();
    this.dataChannel?.close();
    this.pc.close();
    this.hash.close();
    this.setActive(false);
    for (const waiter of this.pauseWaiters)
      waiter.reject(new Error("Transfer closed while paused"));
    this.pauseWaiters.clear();
    for (const waiter of this.fileReadyWaiters.values()) {
      window.clearTimeout(waiter.timeout);
      waiter.reject(new Error("Transfer closed before the receiver was ready"));
    }
    this.fileReadyWaiters.clear();
    for (const waiter of this.verificationWaiters.values()) {
      window.clearTimeout(waiter.timeout);
      waiter.reject(new Error("Transfer closed before integrity verification"));
    }
    this.verificationWaiters.clear();
  }

  private async makeOffer(restart = false, reset = false): Promise<void> {
    this.localDescriptionPublished = false;
    this.bufferedLocalCandidates = [];
    if (restart) this.pc.restartIce();
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.publishLocalDescription(reset);
  }

  private async publishLocalDescription(reset: boolean): Promise<void> {
    const description = this.pc.localDescription;
    if (!description)
      throw new Error("Local WebRTC description is unavailable");
    await this.events.onSignal({
      kind: "description",
      generation: this.connectionGeneration,
      ...(reset ? { reset: true } : {}),
      description: description.toJSON(),
    });
    this.localDescriptionPublished = true;
    for (const candidate of this.bufferedLocalCandidates.splice(0))
      await this.events.onSignal(candidate);
  }

  private replaceConnection(generation: number, createChannels: boolean): void {
    this.interruptTransferForRecovery();
    this.replacingConnection = true;
    this.controlChannel?.close();
    this.dataChannel?.close();
    this.pc.close();
    this.controlChannel = undefined;
    this.dataChannel = undefined;
    this.connectionGeneration = generation;
    this.setupConnection(createChannels);
    this.replacingConnection = false;
  }

  private interruptTransferForRecovery(): void {
    this.transferEpoch += 1;
    this.transferStarted = false;
    this.readyState = undefined;
    for (const waiter of this.fileReadyWaiters.values()) {
      window.clearTimeout(waiter.timeout);
      waiter.reject(new RecoveryInterrupted());
    }
    this.fileReadyWaiters.clear();
    for (const waiter of this.verificationWaiters.values()) {
      window.clearTimeout(waiter.timeout);
      waiter.reject(new RecoveryInterrupted());
    }
    this.verificationWaiters.clear();
  }

  private attachChannel(channel: RTCDataChannel): void {
    if (channel.label === "control-v1") {
      this.controlChannel = channel;
      channel.addEventListener("open", () => {
        this.startHeartbeat(channel);
        this.events.onStatus("connected");
        this.sendPauseState();
        if (this.role === "sender" && this.manifest)
          this.sendControl({ type: "manifest", manifest: this.manifest });
        this.maybeStartTransfer();
      });
      channel.addEventListener(
        "message",
        (event: MessageEvent<string | ArrayBuffer>) => {
          if (typeof event.data !== "string")
            return this.fail(
              new Error("Invalid control message"),
              "Could not process transfer control",
            );
          this.notePeerActivity();
          this.controlQueue = this.controlQueue
            .then(() =>
              this.handleControl(parseTransferControl(event.data as string)),
            )
            .catch((error: unknown) =>
              this.handleQueuedError(
                error,
                "Could not process transfer control",
              ),
            );
        },
      );
      channel.addEventListener("error", () =>
        this.handleTransportClosure(channel),
      );
      channel.addEventListener("close", () =>
        this.handleTransportClosure(channel),
      );
      return;
    }

    if (channel.label !== "transfer-v2") {
      channel.close();
      return;
    }
    this.dataChannel = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = this.highWaterMark() / 2;
    channel.addEventListener("open", () => this.maybeStartTransfer());
    channel.addEventListener(
      "message",
      (event: MessageEvent<string | ArrayBuffer>) => {
        if (!(event.data instanceof ArrayBuffer))
          return this.fail(
            new Error("Invalid binary transfer frame"),
            "Could not process incoming data",
          );
        this.notePeerActivity();
        this.receiveQueue = this.receiveQueue
          .then(() => this.handleFrame(event.data as ArrayBuffer))
          .catch((error: unknown) =>
            this.handleQueuedError(error, "Could not process incoming data"),
          );
      },
    );
    channel.addEventListener("error", () =>
      this.handleTransportClosure(channel),
    );
    channel.addEventListener("close", () =>
      this.handleTransportClosure(channel),
    );
  }

  private handleTransportClosure(channel: RTCDataChannel): void {
    if (
      this.closed ||
      this.cancelled ||
      this.completed ||
      this.replacingConnection
    )
      return;
    if (channel !== this.controlChannel && channel !== this.dataChannel) return;
    this.events.onStatus("disconnected");
    this.scheduleRecovery(0);
  }

  private handleQueuedError(error: unknown, fallback: string): void {
    if (error instanceof RecoveryInterrupted) {
      this.events.onStatus("disconnected");
      this.scheduleRecovery(0);
      return;
    }
    this.fail(error, fallback);
  }

  private async handleControl(message: TransferControlMessage): Promise<void> {
    if (this.cancelled && message.type !== "cancel") return;
    switch (message.type) {
      case "manifest":
        if (this.role !== "receiver") return;
        validateManifest(message.manifest);
        if (
          this.manifest?.transferId === message.manifest.transferId &&
          this.sink
        ) {
          this.manifest = message.manifest;
          this.sendControl({
            type: "ready",
            transferId: message.manifest.transferId,
            offsets: Object.fromEntries(this.receivedOffsets),
            verifiedFileIds: [...this.verifiedFiles],
          });
          return;
        }
        this.manifest = message.manifest;
        this.events.onManifest(message.manifest);
        break;
      case "ready":
        if (this.role === "sender" && !this.transferStarted) {
          this.readyState = {
            offsets: message.offsets,
            verifiedFileIds: message.verifiedFileIds ?? [],
          };
        }
        this.maybeStartTransfer();
        break;
      case "file-start": {
        if (this.role !== "receiver" || !this.sink || !this.manifest) return;
        const file = this.manifest.files.find(
          (item) => item.id === message.fileId,
        );
        if (!file) throw new Error("Peer referenced an unknown file");
        const existingOffset = this.receivedOffsets.get(file.id);
        if (existingOffset !== undefined) {
          if (existingOffset !== message.offset)
            throw new Error("Sender resumed from an unverified file offset");
          this.sentProgressAcks.set(file.id, {
            offset: message.offset,
            at: performance.now(),
          });
          this.sendControl({
            type: "file-ready",
            fileId: file.id,
            offset: message.offset,
          });
          break;
        }
        await this.hash.init(file.id);
        await this.sink.open(file, message.offset);
        this.receivedOffsets.set(file.id, message.offset);
        this.sentProgressAcks.set(file.id, {
          offset: message.offset,
          at: performance.now(),
        });
        this.sendControl({
          type: "file-ready",
          fileId: file.id,
          offset: message.offset,
        });
        break;
      }
      case "file-ready":
        this.finishFileReady(message.fileId, message.offset);
        break;
      case "file-complete":
        if (this.role !== "receiver") return;
        if (this.verifiedFiles.has(message.fileId)) {
          this.sendTransferControl({
            type: "file-verified",
            fileId: message.fileId,
          });
          return;
        }
        this.pendingFileCompletions.set(message.fileId, message.sha256);
        await this.maybeVerifyReceivedFile(message.fileId);
        break;
      case "file-failed":
        this.finishVerification(
          message.fileId,
          new Error(`Integrity check failed: ${message.reason}`),
        );
        break;
      case "transfer-complete":
        if (this.role === "receiver") {
          await this.sink?.finish();
          this.completed = true;
          this.setActive(false);
          this.events.onComplete();
        }
        break;
      case "cancel":
        if (this.completed || this.cancelled) return;
        this.cancelled = true;
        await this.sink?.abort();
        this.events.onCancelled(message.reason);
        this.setActive(false);
        this.dataChannel?.close();
        break;
      case "file-verified":
        this.finishVerification(message.fileId);
        break;
      case "progress-ack":
        if (this.role !== "sender" || !this.manifest) return;
        {
          const file = this.manifest.files.find(
            (item) => item.id === message.fileId,
          );
          if (!file) throw new Error("Peer acknowledged an unknown file");
          const previous = this.acknowledgedOffsets.get(file.id);
          if (previous === undefined) return;
          // A queued acknowledgement from the connection being replaced may
          // arrive after recovery has resumed from a newer offset.
          if (Number.isSafeInteger(message.offset) && message.offset < previous)
            return;
          if (!isValidProgressAck(message.offset, previous, file.size))
            throw new Error("Peer sent an invalid progress acknowledgement");
          if (message.offset === previous) return;
          this.acknowledgedOffsets.set(file.id, message.offset);
          this.emitProgress(file.id, message.offset, file.size);
        }
        break;
      case "pause-state":
        this.remotePaused = message.paused;
        this.remotePauseReason = message.paused ? message.reason : undefined;
        this.publishPauseState();
        break;
      case "peer-ping":
        this.sendTransferControl({ type: "peer-pong", at: message.at });
        break;
      case "peer-pong":
        break;
    }
  }

  private maybeStartTransfer(): void {
    if (this.role !== "sender" || this.transferStarted || !this.readyState)
      return;
    if (
      this.controlChannel?.readyState !== "open" ||
      this.dataChannel?.readyState !== "open"
    )
      return;
    this.transferStarted = true;
    const readyState = this.readyState;
    this.readyState = undefined;
    const epoch = this.transferEpoch;
    void this.sendFiles(readyState, epoch).catch((error: unknown) => {
      if (!(error instanceof RecoveryInterrupted))
        this.fail(error, "File transfer failed");
    });
  }

  private async sendFiles(
    ready: ReceiverReadyState,
    epoch: number,
  ): Promise<void> {
    if (!this.manifest) return;
    const verifiedFileIds = new Set(ready.verifiedFileIds);
    this.bytesCompleted = planResume(this.senderFiles, ready).completedBytes;
    if (!this.progressInitialized) {
      this.progressInitialized = true;
      this.resetProgressClock();
    }
    this.setActive(true);

    for (
      let fileIndex = 0;
      fileIndex < this.senderFiles.length;
      fileIndex += 1
    ) {
      if (this.cancelled) return;
      const file = this.senderFiles[fileIndex];
      if (!file) continue;
      if (verifiedFileIds.has(file.id)) continue;
      const offset = Math.min(ready.offsets[file.id] ?? 0, file.size);
      this.acknowledgedOffsets.set(file.id, offset);
      await this.hash.init(file.id);
      this.assertTransferEpoch(epoch);
      await this.detectTransport();
      this.assertTransferEpoch(epoch);
      const chunkSize = this.chunkSize();
      await this.hashPrefix(file, offset, chunkSize, epoch);
      const receiverReady = this.waitForFileReady(file.id, offset);
      this.sendTransferControl({ type: "file-start", fileId: file.id, offset });
      await receiverReady;
      this.assertTransferEpoch(epoch);
      if (this.cancelled) return;
      let pendingHash = Promise.resolve();
      const reader = new FileWindowReader(
        file.source,
        offset,
        this.tuning.readWindowSize,
      );

      for (
        let window = await reader.next();
        window;
        window = await reader.next()
      ) {
        this.assertTransferEpoch(epoch);
        const bytes = new Uint8Array(window.buffer);
        for (
          let relative = 0;
          relative < bytes.byteLength;
          relative += chunkSize
        ) {
          this.assertTransferEpoch(epoch);
          const beforeReadPause = this.pauseBarrier();
          if (beforeReadPause) await beforeReadPause;
          this.assertTransferEpoch(epoch);
          if (this.cancelled) return;
          const channel = this.dataChannel;
          if (channel?.readyState !== "open") {
            this.scheduleRecovery(0);
            throw new RecoveryInterrupted();
          }
          const bufferReady = this.bufferBarrier();
          if (bufferReady) await bufferReady;
          await pendingHash;
          this.assertTransferEpoch(epoch);
          if (this.cancelled) return;
          const payload = bytes.subarray(
            relative,
            Math.min(relative + chunkSize, bytes.byteLength),
          );
          const position = window.start + relative;
          const beforeSendPause = this.pauseBarrier();
          if (beforeSendPause) await beforeSendPause;
          this.assertTransferEpoch(epoch);
          if (this.cancelled) return;
          try {
            channel.send(makeFrame(fileIndex, position, payload));
          } catch {
            this.scheduleRecovery(0);
            throw new RecoveryInterrupted();
          }
        }
        pendingHash = this.hash.enqueueUpdate(
          file.id,
          window.buffer,
          0,
          window.buffer.byteLength,
          this.tuning.hashPipelineDepth,
        );
      }

      await pendingHash;
      this.assertTransferEpoch(epoch);
      if (this.cancelled) return;
      const digest = await this.hash.digest(file.id);
      this.assertTransferEpoch(epoch);
      const verified = this.waitForVerification(file.id);
      this.sendTransferControl({
        type: "file-complete",
        fileId: file.id,
        sha256: digest,
      });
      await verified;
      this.assertTransferEpoch(epoch);
      this.bytesCompleted += file.size;
    }
    this.assertTransferEpoch(epoch);
    this.sendTransferControl({
      type: "transfer-complete",
      transferId: this.manifest.transferId,
    });
    this.completed = true;
    this.setActive(false);
    this.events.onComplete();
  }

  private async hashPrefix(
    file: SenderFile,
    offset: number,
    chunkSize: number,
    epoch: number,
  ): Promise<void> {
    const reader = new FileWindowReader(
      file.source,
      0,
      Math.max(chunkSize, this.tuning.readWindowSize),
      offset,
    );
    for (
      let window = await reader.next();
      window;
      window = await reader.next()
    ) {
      this.assertTransferEpoch(epoch);
      await this.hash.update(file.id, window.buffer);
    }
  }

  private assertTransferEpoch(epoch: number): void {
    if (epoch !== this.transferEpoch) throw new RecoveryInterrupted();
  }

  private async handleFrame(frame: ArrayBuffer): Promise<void> {
    if (
      this.cancelled ||
      this.role !== "receiver" ||
      !this.manifest ||
      !this.sink
    )
      return;
    const view = new DataView(frame);
    if (frame.byteLength < HEADER_BYTES || view.getUint32(0) !== FRAME_MAGIC)
      throw new Error("Invalid transfer frame");
    const fileIndex = view.getUint32(4);
    const offset = Number(view.getBigUint64(8));
    const payloadLength = view.getUint32(16);
    if (payloadLength !== frame.byteLength - HEADER_BYTES)
      throw new Error("Invalid transfer frame length");
    const file = this.manifest.files[fileIndex];
    if (!file || offset + payloadLength > file.size)
      throw new Error("Transfer frame is outside the declared file");
    const expectedOffset = this.receivedOffsets.get(file.id);
    if (expectedOffset === undefined)
      throw new Error("Received file data before the destination was ready");
    if (offset !== expectedOffset)
      throw new Error(
        `Unexpected file offset: expected ${expectedOffset}, received ${offset}`,
      );
    const payload = new Uint8Array(frame, HEADER_BYTES, payloadLength);
    const hashBuffer = payload.slice().buffer;
    await Promise.all([
      this.sink.write(file.id, payload),
      this.hash.enqueueUpdate(
        file.id,
        hashBuffer,
        0,
        hashBuffer.byteLength,
        this.tuning.hashPipelineDepth,
      ),
    ]);
    const nextOffset = offset + payloadLength;
    this.receivedOffsets.set(file.id, nextOffset);
    this.emitProgress(file.id, nextOffset, file.size);
    const lastAck = this.sentProgressAcks.get(file.id) ?? {
      offset,
      at: 0,
    };
    const now = performance.now();
    if (
      nextOffset === file.size ||
      nextOffset - lastAck.offset >= MIB ||
      now - lastAck.at >= this.tuning.progressIntervalMs
    ) {
      this.sendTransferControl({
        type: "progress-ack",
        fileId: file.id,
        offset: nextOffset,
      });
      this.sentProgressAcks.set(file.id, { offset: nextOffset, at: now });
    }
    await this.maybeVerifyReceivedFile(file.id);
  }

  private async maybeVerifyReceivedFile(fileId: string): Promise<void> {
    if (this.role !== "receiver" || !this.manifest || !this.sink) return;
    const expected = this.pendingFileCompletions.get(fileId);
    if (!expected || this.verifyingFiles.has(fileId)) return;
    const file = this.manifest.files.find((item) => item.id === fileId);
    if (!file) throw new Error("Completed file is not in the manifest");
    const received = this.receivedOffsets.get(fileId);
    if (received === undefined || received < file.size) return;
    if (received > file.size)
      throw new Error("Received more file data than declared");

    this.pendingFileCompletions.delete(fileId);
    this.verifyingFiles.add(fileId);
    try {
      const actual = await this.hash.digest(fileId);
      if (actual !== expected) {
        this.sendControl({
          type: "file-failed",
          fileId,
          reason: "SHA-256 mismatch",
        });
        await this.sink.abort();
        throw new Error(`${file.name} failed its SHA-256 integrity check`);
      }
      this.events.onFinalizing(file.name);
      const saved = await this.sink.close(file);
      this.verifiedFiles.add(file.id);
      this.bytesCompleted += file.size;
      this.events.onFileSaved(saved);
      this.sendTransferControl({ type: "file-verified", fileId });
    } finally {
      this.verifyingFiles.delete(fileId);
    }
  }

  private sendControl(message: TransferControlMessage): void {
    if (this.controlChannel?.readyState !== "open")
      throw new Error("Peer control channel is not open");
    this.controlChannel.send(encodeMessage(message));
  }

  private sendTransferControl(message: TransferControlMessage): void {
    try {
      this.sendControl(message);
    } catch {
      this.scheduleRecovery(0);
      throw new RecoveryInterrupted();
    }
  }

  private sendPauseState(): void {
    const paused = this.localPauseReasons.size > 0;
    const reason = this.localPauseReason();
    this.sendControl(
      reason
        ? { type: "pause-state", paused, reason }
        : { type: "pause-state", paused },
    );
  }

  private bufferBarrier(): Promise<void> | undefined {
    const channel = this.dataChannel;
    if (!channel || channel.bufferedAmount <= this.highWaterMark()) return;
    return new Promise<void>((resolve, reject) => {
      let lastBufferedAmount = channel.bufferedAmount;
      let lastDecreaseAt = performance.now();
      const checkTimer = window.setInterval(() => {
        if (channel !== this.dataChannel || channel.readyState !== "open") {
          cleanup();
          this.scheduleRecovery(0);
          reject(new RecoveryInterrupted());
          return;
        }
        const now = performance.now();
        if (channel.bufferedAmount <= this.highWaterMark()) {
          cleanup();
          resolve();
          return;
        }
        if (document.hidden || this.currentPauseState().paused) {
          lastBufferedAmount = channel.bufferedAmount;
          lastDecreaseAt = now;
          return;
        }
        if (channel.bufferedAmount < lastBufferedAmount) {
          lastBufferedAmount = channel.bufferedAmount;
          lastDecreaseAt = now;
          return;
        }
        if (now - lastDecreaseAt >= 15_000) {
          cleanup();
          this.events.onStatus("disconnected");
          this.scheduleRecovery(0);
          reject(new RecoveryInterrupted());
        }
      }, 1_000);
      const onLow = () => {
        cleanup();
        resolve();
      };
      const cleanup = () => {
        window.clearInterval(checkTimer);
        channel.removeEventListener("bufferedamountlow", onLow);
      };
      channel.addEventListener("bufferedamountlow", onLow, { once: true });
    });
  }

  private pauseBarrier(): Promise<void> | undefined {
    if (this.localPauseReasons.size === 0 && !this.remotePaused) return;
    return new Promise<void>((resolve, reject) =>
      this.pauseWaiters.add({ resolve, reject }),
    );
  }

  private currentPauseState(): TransferPauseState {
    const local = this.localPauseReasons.size > 0;
    return {
      paused: local || this.remotePaused,
      local,
      remote: this.remotePaused,
      localReason: this.localPauseReason(),
      remoteReason: this.remotePauseReason,
    };
  }

  private localPauseReason(): PauseReason | undefined {
    if (this.localPauseReasons.has("user")) return "user";
    if (this.localPauseReasons.has("background")) return "background";
    return undefined;
  }

  private publishPauseState(): void {
    const state = this.currentPauseState();
    const signature = `${state.local}:${state.remote}`;
    if (signature === this.lastPauseState) return;
    const wasPaused = this.lastPauseState !== "false:false";
    this.lastPauseState = signature;

    if (!wasPaused && state.paused) this.transferRate.reset();
    else if (wasPaused && !state.paused) {
      this.transferRate.reset();
      for (const waiter of this.pauseWaiters) waiter.resolve();
      this.pauseWaiters.clear();
    }
    this.events.onPauseChange(state);
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.events.onActiveChange(active);
  }

  private resetProgressClock(): void {
    this.transferRate.reset();
  }

  private waitForVerification(fileId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.verificationWaiters.delete(fileId);
        reject(new Error("Receiver did not confirm file integrity"));
      }, 120_000);
      this.verificationWaiters.set(fileId, { resolve, reject, timeout });
    });
  }

  private waitForFileReady(fileId: string, offset: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.fileReadyWaiters.delete(fileId);
        reject(new Error("Receiver did not prepare the file destination"));
      }, 120_000);
      this.fileReadyWaiters.set(fileId, { offset, resolve, reject, timeout });
    });
  }

  private finishFileReady(fileId: string, offset: number): void {
    const waiter = this.fileReadyWaiters.get(fileId);
    if (!waiter) return;
    window.clearTimeout(waiter.timeout);
    this.fileReadyWaiters.delete(fileId);
    if (offset !== waiter.offset)
      waiter.reject(new Error("Receiver prepared an unexpected file offset"));
    else waiter.resolve();
  }

  private finishVerification(fileId: string, error?: Error): void {
    const waiter = this.verificationWaiters.get(fileId);
    if (!waiter) return;
    window.clearTimeout(waiter.timeout);
    this.verificationWaiters.delete(fileId);
    if (error) waiter.reject(error);
    else waiter.resolve();
  }

  private highWaterMark(): number {
    return this.tuning.highWaterMark;
  }

  private chunkSize(): number {
    const negotiated = this.pc.sctp?.maxMessageSize ?? 64 * 1024;
    const routeCap = routeChunkSizeCap(
      this.tuning.chunkSizeCap,
      this.transportKind,
    );
    const maximum = negotiated === 0 ? routeCap : negotiated - HEADER_BYTES;
    return Math.max(4 * KIB, Math.min(routeCap, maximum));
  }

  private emitProgress(
    fileId: string,
    fileBytes: number,
    fileSize: number,
  ): void {
    const now = performance.now();
    if (
      now - this.lastProgressAt < this.tuning.progressIntervalMs &&
      fileBytes < fileSize
    )
      return;
    this.lastProgressAt = now;
    const totalBytes = this.bytesCompleted + fileBytes;
    this.events.onProgress({
      fileId,
      fileBytes,
      fileSize,
      totalBytes,
      totalSize: this.manifest?.totalBytes ?? fileSize,
      bytesPerSecond: this.transferRate.sample(totalBytes, now),
    });
  }

  private scheduleRecovery(delay?: number): void {
    if (this.closed || this.cancelled || this.completed) return;
    if (this.recoveryTimer || this.recoveryInFlight) return;
    const now = Date.now();
    if (this.recoveryDeadline === 0)
      this.recoveryDeadline = now + this.reconnectGraceSeconds * 1000;
    if (now >= this.recoveryDeadline) {
      this.fail(
        new Error(
          "Could not restore the peer connection after the network changed",
        ),
        "Could not reconnect",
      );
      return;
    }
    const wait = delay ?? reconnectDelayMs(this.recoveryAttempt);
    this.recoveryTimer = window.setTimeout(() => {
      this.recoveryTimer = undefined;
      void this.performRecovery();
    }, wait);
  }

  private async performRecovery(): Promise<void> {
    if (
      this.closed ||
      this.cancelled ||
      this.completed ||
      this.recoveryInFlight
    )
      return;
    if (
      this.pc.connectionState === "connected" &&
      this.controlChannel?.readyState === "open" &&
      this.dataChannel?.readyState === "open"
    ) {
      this.finishRecovery();
      return;
    }

    this.recoveryInFlight = true;
    this.events.onStatus("disconnected");
    try {
      if (this.role === "receiver") {
        await this.events.onRecoveryRequest();
      } else {
        const channelsClosed =
          !this.controlChannel ||
          !this.dataChannel ||
          this.controlChannel.readyState === "closed" ||
          this.controlChannel.readyState === "closing" ||
          this.dataChannel.readyState === "closed" ||
          this.dataChannel.readyState === "closing";
        if (channelsClosed || this.forceConnectionReset) {
          this.forceConnectionReset = false;
          this.replaceConnection(this.connectionGeneration + 1, true);
          await this.makeOffer(false, true);
        } else await this.makeOffer(true, false);
      }
    } catch {
      // A network switch often takes signaling and ICE down together. The next
      // bounded retry waits for both routes instead of cancelling the file.
    } finally {
      this.recoveryInFlight = false;
      this.recoveryAttempt += 1;
    }

    if (
      this.pc.connectionState === "connected" &&
      this.controlChannel?.readyState === "open" &&
      this.dataChannel?.readyState === "open"
    )
      this.finishRecovery();
    else this.scheduleRecovery();
  }

  private finishRecovery(): void {
    if (this.recoveryTimer) window.clearTimeout(this.recoveryTimer);
    this.recoveryTimer = undefined;
    this.recoveryAttempt = 0;
    this.recoveryDeadline = 0;
    this.forceConnectionReset = false;
    this.events.onStatus("connected");
  }

  private startHeartbeat(channel: RTCDataChannel): void {
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    this.notePeerActivity();
    this.heartbeatTimer = window.setInterval(() => {
      if (channel !== this.controlChannel || channel.readyState !== "open")
        return;
      const now = performance.now();
      if (document.hidden || this.currentPauseState().paused) {
        this.lastPeerActivityAt = now;
        return;
      }
      if (now - this.lastPeerActivityAt >= 15_000) {
        this.events.onStatus("disconnected");
        this.scheduleRecovery(0);
        return;
      }
      try {
        this.sendControl({ type: "peer-ping", at: Date.now() });
      } catch {
        this.scheduleRecovery(0);
      }
    }, 5_000);
  }

  private notePeerActivity(): void {
    this.lastPeerActivityAt = performance.now();
  }

  private handleConnectionState(): void {
    const state = this.pc.connectionState;
    if ((this.completed || this.cancelled) && state !== "connected") return;
    if (state === "connected") {
      this.finishRecovery();
      window.setTimeout(() => void this.detectTransport(), 300);
    } else if (state === "disconnected") {
      this.events.onStatus("disconnected");
      this.scheduleRecovery();
    } else if (state === "failed") {
      this.events.onStatus("failed");
      this.scheduleRecovery(0);
    } else if (state === "closed") {
      if (!this.replacingConnection) {
        this.events.onStatus("closed");
        this.scheduleRecovery(0);
      }
    } else this.events.onStatus("connecting");
  }

  private async detectTransport(): Promise<void> {
    try {
      const stats = await this.pc.getStats();
      let selected:
        | (RTCStats & { localCandidateId?: string; remoteCandidateId?: string })
        | undefined;
      let selectedId: string | undefined;
      stats.forEach((report) => {
        if (report.type === "transport" && report.selectedCandidatePairId)
          selectedId = report.selectedCandidatePairId as string;
        if (
          report.type === "candidate-pair" &&
          report.state === "succeeded" &&
          (report.nominated || report.selected)
        )
          selected = report as RTCStats & {
            localCandidateId?: string;
            remoteCandidateId?: string;
          };
      });
      if (selectedId)
        selected = stats.get(selectedId) as
          | (RTCStats & {
              localCandidateId?: string;
              remoteCandidateId?: string;
            })
          | undefined;
      if (!selected?.localCandidateId || !selected.remoteCandidateId)
        return this.reportTransport("unknown");
      const local = stats.get(selected.localCandidateId) as
        CandidateStats | undefined;
      const remote = stats.get(selected.remoteCandidateId) as
        CandidateStats | undefined;
      this.reportTransport(classifyTransport(local, remote));
    } catch {
      this.reportTransport("unknown");
    }
  }

  private reportTransport(transport: TransportKind): void {
    this.transportKind = transport;
    this.events.onTransport(transport);
  }

  private fail(error: unknown, fallback: string): void {
    if (this.cancelled || this.completed || this.closed) return;
    this.cancelled = true;
    void this.sink?.abort().catch(() => undefined);
    this.setActive(false);
    this.events.onError(error instanceof Error ? error.message : fallback);
  }
}

export function makeFrame(
  fileIndex: number,
  offset: number,
  payload: ArrayBuffer | Uint8Array<ArrayBuffer>,
): ArrayBuffer {
  const bytes =
    payload instanceof ArrayBuffer ? new Uint8Array(payload) : payload;
  const frame = new ArrayBuffer(HEADER_BYTES + bytes.byteLength);
  const view = new DataView(frame);
  view.setUint32(0, FRAME_MAGIC);
  view.setUint32(4, fileIndex);
  view.setBigUint64(8, BigInt(offset));
  view.setUint32(16, bytes.byteLength);
  new Uint8Array(frame, HEADER_BYTES).set(bytes);
  return frame;
}

function validateManifest(manifest: TransferManifest): void {
  if (
    !manifest.transferId ||
    manifest.files.length === 0 ||
    manifest.files.length > 100
  ) {
    throw new Error("Peer sent an invalid file manifest");
  }
  const ids = new Set<string>();
  let total = 0;
  for (const file of manifest.files) {
    if (
      !file.id ||
      ids.has(file.id) ||
      !file.name ||
      file.name.length > 255 ||
      !Number.isSafeInteger(file.size) ||
      file.size < 0
    ) {
      throw new Error("Peer sent invalid file metadata");
    }
    ids.add(file.id);
    total += file.size;
    if (!Number.isSafeInteger(total))
      throw new Error("Transfer size is outside the supported range");
  }
  if (total !== manifest.totalBytes)
    throw new Error("Transfer manifest total does not match its files");
}
