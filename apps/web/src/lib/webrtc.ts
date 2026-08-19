import {
  encodeMessage,
  MAX_CONTROL_BYTES,
  parseTransferControl,
  type IceAccess,
  type SignalData,
  type TransferControlMessage,
  type TransferFile,
  type TransferManifest,
} from "@transfer/protocol";
import { HashBatcher, HashClient } from "./hash.js";
import { FileWindowReader } from "./file-reader.js";
import type { ReceiveSink, SavedFile } from "./storage.js";
import { TransferRateEstimator } from "./transfer-rate.js";
import { transferRelativePath } from "./file-selection.js";

const FRAME_MAGIC = 0x54414631;
const HEADER_BYTES = 20;
const KIB = 1024;
const MIB = 1024 * KIB;
// Keep each JavaScript message inside the cross-browser WebRTC default. Larger
// messages are legal when negotiated, but SCTP must fragment them and an
// ordered channel cannot deliver the following message until every fragment
// arrives. Small wire messages keep loss recovery predictable, especially on
// mobile and Wi-Fi uplinks, while the multi-MiB send queue still keeps the
// transport continuously fed.
const MAX_INTEROPERABLE_FRAME_BYTES = 64 * KIB;
const MAX_HASH_CHECKPOINTS = 64;
const SEND_QUEUE_POLL_INTERVAL_MS = 50;
const PAYLOAD_STALL_TIMEOUT_MS = 20_000;
const PAYLOAD_WATCHDOG_INTERVAL_MS = 2_000;
const DIRECT_CONNECTION_CHECK_MS = 15_000;
const LOW_LATENCY_PATH_RTT_MS = 20;
const TRANSFER_CHANNEL_LABEL = "transfer-v3";
const AUXILIARY_DATA_LANE = 1;

export type TransferTuning = {
  chunkSizeCap: number;
  readWindowSize: number;
  sendQueueLimit: number;
  receiveWindowSize: number;
  hashBatchSize: number;
  hashPipelineDepth: number;
  iceCandidatePoolSize: number;
  progressIntervalMs: number;
};

/**
 * Keep memory and UI work bounded on modest hardware while allowing capable
 * devices to queue more application payload for the browser transport.
 * `sendQueueLimit` is an application backpressure limit, not SCTP's congestion
 * window or a count of network bytes awaiting acknowledgement.
 * `receiveWindowSize` limits receiver-committed bytes awaiting an acknowledgement
 * and therefore must cover realistic internet RTT without becoming a tiny
 * application-level throughput ceiling. Missing hints use the balanced profile
 * because browsers may omit them.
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
      readWindowSize: 1 * MIB,
      sendQueueLimit: 1 * MIB,
      receiveWindowSize: 2 * MIB,
      hashBatchSize: 256 * KIB,
      hashPipelineDepth: 2,
      iceCandidatePoolSize: 1,
      progressIntervalMs: 300,
    };
  }
  if (
    (deviceMemory !== undefined && deviceMemory <= 4) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 4)
  ) {
    return {
      chunkSizeCap: 256 * KIB,
      readWindowSize: 4 * MIB,
      sendQueueLimit: 4 * MIB,
      receiveWindowSize: 4 * MIB,
      hashBatchSize: 512 * KIB,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 180,
    };
  }
  if ((deviceMemory ?? 0) >= 8 && (hardwareConcurrency ?? 0) >= 8) {
    return {
      chunkSizeCap: 256 * KIB,
      readWindowSize: 8 * MIB,
      sendQueueLimit: 8 * MIB,
      receiveWindowSize: 8 * MIB,
      hashBatchSize: 1 * MIB,
      hashPipelineDepth: 8,
      iceCandidatePoolSize: 4,
      progressIntervalMs: 120,
    };
  }
  if (
    (deviceMemory === undefined && (hardwareConcurrency ?? 0) >= 6) ||
    (hardwareConcurrency === undefined && (deviceMemory ?? 0) >= 8)
  ) {
    // Safari intentionally omits `deviceMemory`. A modern Apple CPU should not
    // be forced into the conservative unknown-device sender queue, but retain
    // moderate read/hash buffers because RAM capacity is still unknown.
    return {
      chunkSizeCap: 256 * KIB,
      readWindowSize: 4 * MIB,
      sendQueueLimit: 8 * MIB,
      receiveWindowSize: 4 * MIB,
      hashBatchSize: 512 * KIB,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 150,
    };
  }
  return {
    chunkSizeCap: 128 * KIB,
    readWindowSize: 2 * MIB,
    sendQueueLimit: 2 * MIB,
    receiveWindowSize: 4 * MIB,
    hashBatchSize: 512 * KIB,
    hashPipelineDepth: 4,
    iceCandidatePoolSize: 2,
    progressIntervalMs: 150,
  };
}

/**
 * A second SCTP association gives the sender an independent congestion window.
 * Keep it enabled on dual-core devices: per-lane queue limits divide the same
 * bounded memory budget, while a single association can leave most of a
 * higher-latency direct route unused. Truly single-core or unknown constrained
 * devices retain one lane.
 */
export function chooseDataLaneCount(
  deviceMemory?: number,
  hardwareConcurrency?: number,
): 1 | 2 {
  if (hardwareConcurrency === undefined) return 1;
  if (hardwareConcurrency < 2) return 1;
  if (deviceMemory !== undefined && deviceMemory < 2) return 1;
  return 2;
}

export function reconnectDelayMs(attempt: number): number {
  return [1_500, 3_000, 5_000, 8_000, 12_000, 15_000][
    Math.min(Math.max(0, attempt), 5)
  ]!;
}

export function isSendQueueLow(
  bufferedAmount: number,
  lowThreshold: number,
): boolean {
  return bufferedAmount <= lowThreshold;
}

export function isPayloadProgressStalled(
  progressExpected: boolean,
  lastProgressAt: number,
  now: number,
  paused: boolean,
  hidden: boolean,
  timeoutMs = PAYLOAD_STALL_TIMEOUT_MS,
): boolean {
  return (
    progressExpected && !paused && !hidden && now - lastProgressAt >= timeoutMs
  );
}

class RecoveryInterrupted extends Error {
  constructor() {
    super("Transfer transport is being restored");
    this.name = "RecoveryInterrupted";
  }
}

type PeerStatus =
  "connecting" | "connected" | "disconnected" | "failed" | "closed";
export type TransportKind = "local-direct" | "direct" | "relayed" | "unknown";
export type RelaySuggestionReason = "unavailable" | "stalled";

export function routeChunkSizeCap(
  deviceCap: number,
  transport: TransportKind,
  roundTripTimeMs?: number,
): number {
  const lowLatencyPath =
    roundTripTimeMs !== undefined &&
    roundTripTimeMs > 0 &&
    roundTripTimeMs <= LOW_LATENCY_PATH_RTT_MS;
  const routeCap =
    transport === "local-direct" || lowLatencyPath ? 256 * KIB : 128 * KIB;
  return Math.min(deviceCap, routeCap);
}

export function interoperablePayloadSize(
  routeCap: number,
  negotiatedMessageSize: number,
): number {
  const negotiatedCap =
    negotiatedMessageSize === 0
      ? MAX_INTEROPERABLE_FRAME_BYTES
      : Math.min(negotiatedMessageSize, MAX_INTEROPERABLE_FRAME_BYTES);
  return Math.max(4 * KIB, Math.min(routeCap, negotiatedCap - HEADER_BYTES));
}

/**
 * Limit data queued ahead of a user pause. Internet paths need enough queued
 * work to keep SCTP fed across their RTT, but an 8 MiB LAN-oriented queue can
 * take many seconds to drain on a slow relay and delay control messages that
 * share the association.
 */
export function routeSendQueueLimit(
  deviceLimit: number,
  transport: TransportKind,
  roundTripTimeMs?: number,
): number {
  const lowLatencyPath =
    roundTripTimeMs !== undefined &&
    roundTripTimeMs > 0 &&
    roundTripTimeMs <= LOW_LATENCY_PATH_RTT_MS;
  const routeLimit =
    transport === "local-direct" || (transport !== "relayed" && lowLatencyPath)
      ? deviceLimit
      : transport === "relayed"
        ? 1 * MIB
        : 2 * MIB;
  return Math.min(deviceLimit, routeLimit);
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

export function isReceiverWindowAvailable(
  nextOffset: number,
  acknowledgedOffset: number,
  receiveWindowSize: number,
): boolean {
  return nextOffset - acknowledgedOffset <= receiveWindowSize;
}

export function canReuseConnectedTransport(
  forceConnectionReset: boolean,
  connectionState: RTCPeerConnectionState,
  controlState?: RTCDataChannelState,
  dataState?: RTCDataChannelState,
): boolean {
  return (
    !forceConnectionReset &&
    connectionState === "connected" &&
    controlState === "open" &&
    dataState === "open"
  );
}

export function directOnlyIceServers(
  iceServers: IceAccess["iceServers"],
): IceAccess["iceServers"] {
  return iceServers.flatMap((server) => {
    const urls = (
      Array.isArray(server.urls) ? server.urls : [server.urls]
    ).filter((url) => url.trim().toLowerCase().startsWith("stun:"));
    if (urls.length === 0) return [];
    return [{ urls }];
  });
}

type CandidateStats = RTCStats & {
  address?: string;
  candidateType?: RTCIceCandidateType;
  ip?: string;
};

type CandidatePairStats = RTCStats & {
  currentRoundTripTime?: number;
  localCandidateId?: string;
  remoteCandidateId?: string;
};

type AuxiliaryLane = {
  pc: RTCPeerConnection;
  remoteDescriptionSet: boolean;
  pendingCandidates: (RTCIceCandidateInit | null)[];
  localDescriptionPublished: boolean;
  bufferedLocalCandidates: SignalData[];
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
type PauseStateMessage = Extract<
  TransferControlMessage,
  { type: "pause-state" }
>;
type CancelMessage = Extract<TransferControlMessage, { type: "cancel" }>;
type UrgentTransferSignal = Extract<
  SignalData,
  { kind: "transfer-control" }
>;
type RtcSignal = Exclude<SignalData, UrgentTransferSignal>;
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
  onRelaySuggested: (reason: RelaySuggestionReason) => void;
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

export type SenderFile = TransferFile & { source: File };
type ReceiverReadyState = {
  offsets: Record<string, number>;
  verifiedFileIds: string[];
  receiveWindowBytes?: number;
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

export type HashCheckpoint = {
  offset: number;
  state: Uint8Array;
};

export function selectHashCheckpoint(
  checkpoints: readonly HashCheckpoint[],
  targetOffset: number,
): HashCheckpoint | undefined {
  let selected: HashCheckpoint | undefined;
  for (const checkpoint of checkpoints) {
    if (
      checkpoint.offset <= targetOffset &&
      (!selected || checkpoint.offset > selected.offset)
    ) {
      selected = checkpoint;
    }
  }
  return selected;
}

export class PeerTransfer {
  private pc!: RTCPeerConnection;
  private readonly hash = new HashClient();
  private readonly tuning: TransferTuning;
  private readonly receiveHash: HashBatcher;
  private controlChannel: RTCDataChannel | undefined;
  private dataChannel: RTCDataChannel | undefined;
  private readonly dataChannels: (RTCDataChannel | undefined)[] = [];
  private auxiliaryLane: AuxiliaryLane | undefined;
  private readonly dataLaneCount: 1 | 2;
  private expectedDataLaneCount: 1 | 2;
  private sendLaneCursor = 0;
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
  private localPauseRevision = 0;
  private remotePaused = false;
  private remotePauseReason: PauseReason | undefined;
  private remotePauseRevision = -1;
  private lastPauseState = "false:false::";
  private readonly pauseWaiters = new Set<{
    resolve: () => void;
    reject: (error: Error) => void;
  }>();
  private readonly receiveWindowWaiters = new Set<{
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
  private readonly pendingReceiveFrames = new Map<
    string,
    Map<number, ArrayBuffer>
  >();
  private pendingReceiveBytes = 0;
  private readonly verifiedFiles = new Set<string>();
  private readonly hashCheckpoints = new Map<string, Map<number, Uint8Array>>();
  private webRtcTransportKind: TransportKind = "unknown";
  private pathRoundTripTimeMs: number | undefined;
  private readonly pendingFileCompletions = new Map<string, string>();
  private readonly verifyingFiles = new Set<string>();
  private heartbeatTimer: number | undefined;
  private lastPeerActivityAt = performance.now();
  private payloadWatchdogTimer: number | undefined;
  private lastPayloadProgressAt = performance.now();
  private payloadProgressExpected = false;
  private readonly lastSentOffsets = new Map<string, number>();
  private iceServers: IceAccess["iceServers"];
  private icePolicy: IceAccess["policy"];
  private directConnectionTimer: number | undefined;
  private relaySuggestionReported = false;
  private preparedRelayIceServers: IceAccess["iceServers"] | undefined;
  private readonly relayAvailable: boolean;

  constructor(
    private readonly role: "sender" | "receiver",
    ice: IceAccess,
    private readonly events: PeerEvents,
  ) {
    this.relayAvailable = ice.relayAvailable === true;
    this.icePolicy = this.relayAvailable ? ice.policy : "direct";
    this.iceServers =
      this.icePolicy === "direct"
        ? directOnlyIceServers(ice.iceServers)
        : ice.iceServers;
    this.reconnectGraceSeconds = ice.reconnectGraceSeconds;
    const hints = navigator as Navigator & { deviceMemory?: number };
    this.dataLaneCount = chooseDataLaneCount(
      hints.deviceMemory,
      hints.hardwareConcurrency,
    );
    this.expectedDataLaneCount =
      role === "sender" && this.icePolicy === "direct" ? this.dataLaneCount : 1;
    this.tuning = chooseTransferTuning(
      hints.deviceMemory,
      hints.hardwareConcurrency,
    );
    this.receiveHash = new HashBatcher(
      this.hash,
      this.tuning.hashBatchSize,
      this.tuning.hashPipelineDepth,
    );
    this.setupConnection(role === "sender");
    if (
      role === "sender" &&
      this.icePolicy === "direct" &&
      this.dataLaneCount > 1
    )
      this.setupAuxiliaryLane(true);
  }

  private readonly reconnectGraceSeconds: number;

  private setupConnection(createChannels: boolean): void {
    const generation = this.connectionGeneration;
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers as RTCIceServer[],
      iceTransportPolicy: this.icePolicy === "relay" ? "relay" : "all",
      iceCandidatePoolSize: this.tuning.iceCandidatePoolSize,
    });
    this.pc = pc;
    this.webRtcTransportKind = "unknown";
    this.pathRoundTripTimeMs = undefined;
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
        // Frames carry an authenticated file index and byte offset, so strict
        // SCTP ordering only adds head-of-line stalls when one Wi-Fi packet is
        // retransmitted. Reliable unordered delivery plus bounded receiver
        // reassembly preserves every byte and lets complete later messages
        // continue across a lossy path.
        pc.createDataChannel(TRANSFER_CHANNEL_LABEL, { ordered: false }),
      );
    }
    if (this.icePolicy === "direct") this.startDirectConnectionCheck();
  }

  private setupAuxiliaryLane(createChannel: boolean): AuxiliaryLane {
    const generation = this.connectionGeneration;
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers as RTCIceServer[],
      iceTransportPolicy: this.icePolicy === "relay" ? "relay" : "all",
      iceCandidatePoolSize: Math.min(1, this.tuning.iceCandidatePoolSize),
    });
    const lane: AuxiliaryLane = {
      pc,
      remoteDescriptionSet: false,
      pendingCandidates: [],
      localDescriptionPublished: false,
      bufferedLocalCandidates: [],
    };
    this.auxiliaryLane = lane;
    this.expectedDataLaneCount = 2;
    for (const channel of this.dataChannels) {
      if (channel)
        channel.bufferedAmountLowThreshold = this.sendQueueLimitPerLane() / 2;
    }

    pc.addEventListener("icecandidate", (event) => {
      if (
        lane !== this.auxiliaryLane ||
        generation !== this.connectionGeneration
      )
        return;
      const signal: SignalData = {
        kind: "candidate",
        generation,
        lane: AUXILIARY_DATA_LANE,
        candidate: event.candidate
          ? {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            }
          : null,
      };
      if (!lane.localDescriptionPublished)
        lane.bufferedLocalCandidates.push(signal);
      else
        void this.events.onSignal(signal).catch(() => this.scheduleRecovery());
    });
    pc.addEventListener("connectionstatechange", () => {
      if (lane !== this.auxiliaryLane) return;
      if (pc.connectionState === "connected") {
        this.maybeStartTransfer();
        if (this.connectionsReady()) this.finishRecovery();
      } else if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "failed"
      )
        this.scheduleRecovery(0);
    });
    pc.addEventListener("datachannel", (event) => {
      if (lane === this.auxiliaryLane)
        this.attachChannel(event.channel, AUXILIARY_DATA_LANE);
      else event.channel.close();
    });
    if (createChannel)
      this.attachChannel(
        pc.createDataChannel(TRANSFER_CHANNEL_LABEL, { ordered: false }),
        AUXILIARY_DATA_LANE,
      );
    return lane;
  }

  async startSender(files: File[]): Promise<void> {
    this.senderFiles = files.map((source) => {
      const relativePath = transferRelativePath(source);
      return {
        id: crypto.randomUUID(),
        name: source.name,
        ...(relativePath ? { relativePath } : {}),
        size: source.size,
        type: source.type || "application/octet-stream",
        lastModified: source.lastModified,
        source,
      };
    });
    this.manifest = {
      transferId: crypto.randomUUID(),
      files: this.senderFiles.map((file) => ({
        id: file.id,
        name: file.name,
        ...(file.relativePath ? { relativePath: file.relativePath } : {}),
        size: file.size,
        type: file.type,
        lastModified: file.lastModified,
      })),
      totalBytes: this.senderFiles.reduce(
        (total, file) => total + file.size,
        0,
      ),
    };
    const manifestBytes = new TextEncoder().encode(
      encodeMessage({ type: "manifest", manifest: this.manifest }),
    ).byteLength;
    if (manifestBytes > MAX_CONTROL_BYTES) {
      throw new Error(
        "The selected folder structure is too large; choose fewer files or a shallower folder",
      );
    }
    await Promise.all([
      this.makeOffer(),
      ...(this.auxiliaryLane ? [this.makeAuxiliaryOffer(false)] : []),
    ]);
  }

  async handleSignal(data: SignalData): Promise<void> {
    try {
      if (data.kind === "transfer-control") {
        await this.handleUrgentTransferControl(data);
        return;
      }
      const generation = data.generation ?? 0;
      const laneIndex = data.lane ?? 0;
      if (generation < this.connectionGeneration) return;
      if (generation > this.connectionGeneration) {
        if (
          data.kind !== "description" ||
          data.description.type !== "offer" ||
          !data.reset
        )
          return;
        if (data.icePolicy === "relay") this.activatePreparedRelay();
        this.replaceConnection(generation, false);
      }
      if (laneIndex === AUXILIARY_DATA_LANE) {
        await this.handleAuxiliarySignal(data);
        return;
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

  private async handleAuxiliarySignal(data: RtcSignal): Promise<void> {
    let lane = this.auxiliaryLane;
    if (!lane) {
      if (data.kind !== "description" || data.description.type !== "offer")
        return;
      lane = this.setupAuxiliaryLane(false);
    }
    if (data.kind === "description") {
      await lane.pc.setRemoteDescription(
        data.description as RTCSessionDescriptionInit,
      );
      lane.remoteDescriptionSet = true;
      await Promise.all(
        lane.pendingCandidates
          .splice(0)
          .map((candidate) => lane.pc.addIceCandidate(candidate)),
      );
      if (data.description.type === "offer") {
        lane.localDescriptionPublished = false;
        lane.bufferedLocalCandidates = [];
        await lane.pc.setLocalDescription(await lane.pc.createAnswer());
        await this.publishAuxiliaryDescription(false);
      }
    } else if (lane.remoteDescriptionSet) {
      await lane.pc.addIceCandidate(
        data.candidate as RTCIceCandidateInit | null,
      );
    } else {
      lane.pendingCandidates.push(data.candidate as RTCIceCandidateInit | null);
    }
  }

  recover(forceConnectionReset = false): void {
    if (this.closed || this.cancelled || this.completed) return;
    this.forceConnectionReset ||= forceConnectionReset;
    this.events.onStatus("disconnected");
    this.scheduleRecovery(0);
  }

  prepareRelay(ice: IceAccess): void {
    if (!this.relayAvailable)
      throw new Error("TURN relay transfers are disabled");
    if (ice.policy !== "relay" || ice.iceServers.length === 0)
      throw new Error("The relay configuration is invalid");
    this.preparedRelayIceServers = ice.iceServers;
  }

  async switchToRelay(): Promise<void> {
    this.activatePreparedRelay();
    if (this.webRtcTransportKind === "relayed") return;
    this.events.onStatus("disconnected");
    if (this.role !== "sender") return;
    this.replaceConnection(this.connectionGeneration + 1, true);
    await this.makeOffer(false, true, "relay");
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
      receiveWindowBytes: this.tuning.receiveWindowSize,
    });
  }

  setPaused(reason: PauseReason, paused: boolean): void {
    const previous = this.localPauseSignature();
    if (paused) this.localPauseReasons.add(reason);
    else this.localPauseReasons.delete(reason);
    const changed = previous !== this.localPauseSignature();
    if (changed) this.localPauseRevision += 1;
    this.publishPauseState();
    if (!changed) return;

    const message = this.pauseStateMessage();
    this.sendUrgentTransferControl(message);
    if (this.controlChannel?.readyState === "open") {
      try {
        this.sendControl(message);
      } catch {
        // The local barrier is already active. A replacement control channel
        // resends the latest revision on open, so a close/send race is safe.
        this.scheduleRecovery(0);
      }
    }
  }

  cancel(reason = "Transfer cancelled"): void {
    if (this.closed || this.completed || this.cancelled) return;
    const message: CancelMessage = { type: "cancel", reason };
    this.sendUrgentTransferControl(message);
    if (this.controlChannel?.readyState === "open") {
      try {
        this.sendControl(message);
      } catch {
        // The channel can close between the ready-state check and send().
      }
    }
    this.applyCancellation(reason);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (!this.completed && !this.cancelled)
      void this.sink?.abort().catch(() => undefined);
    if (this.recoveryTimer) window.clearTimeout(this.recoveryTimer);
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    if (this.payloadWatchdogTimer)
      window.clearInterval(this.payloadWatchdogTimer);
    this.clearDirectConnectionCheck();
    this.controlChannel?.close();
    for (const channel of this.dataChannels) channel?.close();
    this.pc.close();
    this.auxiliaryLane?.pc.close();
    this.hash.close();
    this.hashCheckpoints.clear();
    this.pendingReceiveFrames.clear();
    this.pendingReceiveBytes = 0;
    this.setActive(false);
    for (const waiter of this.pauseWaiters)
      waiter.reject(new Error("Transfer closed while paused"));
    this.pauseWaiters.clear();
    this.rejectReceiveWindowWaiters(
      new Error("Transfer closed while waiting for the receiver"),
    );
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

  private async makeOffer(
    restart = false,
    reset = false,
    icePolicy?: IceAccess["policy"],
  ): Promise<void> {
    this.localDescriptionPublished = false;
    this.bufferedLocalCandidates = [];
    if (restart) this.pc.restartIce();
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.publishLocalDescription(reset, icePolicy);
  }

  private async makeAuxiliaryOffer(
    reset: boolean,
    restart = false,
  ): Promise<void> {
    const lane = this.auxiliaryLane;
    if (!lane) return;
    lane.localDescriptionPublished = false;
    lane.bufferedLocalCandidates = [];
    if (restart) lane.pc.restartIce();
    await lane.pc.setLocalDescription(await lane.pc.createOffer());
    await this.publishAuxiliaryDescription(reset);
  }

  private async publishAuxiliaryDescription(reset: boolean): Promise<void> {
    const lane = this.auxiliaryLane;
    const description = lane?.pc.localDescription;
    if (!lane || !description)
      throw new Error("Auxiliary WebRTC description is unavailable");
    await this.events.onSignal({
      kind: "description",
      generation: this.connectionGeneration,
      lane: AUXILIARY_DATA_LANE,
      ...(reset ? { reset: true } : {}),
      description: description.toJSON(),
    });
    lane.localDescriptionPublished = true;
    for (const candidate of lane.bufferedLocalCandidates.splice(0))
      await this.events.onSignal(candidate);
  }

  private async publishLocalDescription(
    reset: boolean,
    icePolicy?: IceAccess["policy"],
  ): Promise<void> {
    const description = this.pc.localDescription;
    if (!description)
      throw new Error("Local WebRTC description is unavailable");
    await this.events.onSignal({
      kind: "description",
      generation: this.connectionGeneration,
      ...(reset ? { reset: true } : {}),
      ...(icePolicy ? { icePolicy } : {}),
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
    for (const channel of this.dataChannels) channel?.close();
    this.pc.close();
    this.auxiliaryLane?.pc.close();
    this.controlChannel = undefined;
    this.dataChannel = undefined;
    this.dataChannels.length = 0;
    this.auxiliaryLane = undefined;
    this.expectedDataLaneCount =
      this.role === "sender" && this.icePolicy === "direct"
        ? this.dataLaneCount
        : 1;
    this.connectionGeneration = generation;
    this.setupConnection(createChannels);
    if (
      createChannels &&
      this.role === "sender" &&
      this.icePolicy === "direct" &&
      this.dataLaneCount > 1
    )
      this.setupAuxiliaryLane(true);
    this.replacingConnection = false;
  }

  private interruptTransferForRecovery(): void {
    this.payloadProgressExpected = false;
    this.lastSentOffsets.clear();
    this.transferEpoch += 1;
    this.transferStarted = false;
    this.readyState = undefined;
    this.sendLaneCursor = 0;
    this.pendingReceiveFrames.clear();
    this.pendingReceiveBytes = 0;
    // Release work belonging to the old generation. Sender loops re-check the
    // epoch and receiver frames re-check the channel generation before doing
    // any more I/O; new-generation work creates a fresh pause barrier.
    for (const waiter of this.pauseWaiters) waiter.resolve();
    this.pauseWaiters.clear();
    this.rejectReceiveWindowWaiters(new RecoveryInterrupted());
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

  private attachChannel(channel: RTCDataChannel, laneIndex = 0): void {
    const generation = this.connectionGeneration;
    if (channel.label === "control-v1") {
      if (laneIndex !== 0) {
        channel.close();
        return;
      }
      this.controlChannel = channel;
      channel.addEventListener("open", () => {
        if (
          channel !== this.controlChannel ||
          generation !== this.connectionGeneration
        )
          return;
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
          if (
            channel !== this.controlChannel ||
            generation !== this.connectionGeneration
          )
            return;
          if (typeof event.data !== "string")
            return this.fail(
              new Error("Invalid control message"),
              "Could not process transfer control",
            );
          this.notePeerActivity();
          this.controlQueue = this.controlQueue
            .then(() => {
              if (
                channel !== this.controlChannel ||
                generation !== this.connectionGeneration
              )
                return;
              return this.handleControl(
                parseTransferControl(event.data as string),
              );
            })
            .catch((error: unknown) =>
              this.handleQueuedError(
                error,
                "Could not process transfer control",
              ),
            );
        },
      );
      channel.addEventListener("error", () =>
        this.handleTransportClosure(channel, true),
      );
      channel.addEventListener("close", () =>
        this.handleTransportClosure(channel),
      );
      return;
    }

    if (channel.label !== TRANSFER_CHANNEL_LABEL) {
      channel.close();
      return;
    }
    this.dataChannels[laneIndex] = channel;
    if (laneIndex === 0) this.dataChannel = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = this.sendQueueLimitPerLane() / 2;
    channel.addEventListener("open", () => {
      if (
        channel === this.dataChannels[laneIndex] &&
        generation === this.connectionGeneration
      )
        this.maybeStartTransfer();
    });
    channel.addEventListener(
      "message",
      (event: MessageEvent<string | ArrayBuffer>) => {
        if (
          channel !== this.dataChannels[laneIndex] ||
          generation !== this.connectionGeneration
        )
          return;
        if (!(event.data instanceof ArrayBuffer))
          return this.fail(
            new Error("Invalid binary transfer frame"),
            "Could not process incoming data",
          );
        this.notePeerActivity();
        this.receiveQueue = this.receiveQueue
          .then(() => {
            if (
              channel !== this.dataChannels[laneIndex] ||
              generation !== this.connectionGeneration
            )
              return;
            return this.handleFrame(event.data as ArrayBuffer, generation);
          })
          .catch((error: unknown) =>
            this.handleQueuedError(error, "Could not process incoming data"),
          );
      },
    );
    channel.addEventListener("error", () =>
      this.handleTransportClosure(channel, true),
    );
    channel.addEventListener("close", () =>
      this.handleTransportClosure(channel),
    );
  }

  private handleTransportClosure(
    channel: RTCDataChannel,
    forceReset = false,
  ): void {
    if (
      this.closed ||
      this.cancelled ||
      this.completed ||
      this.replacingConnection
    )
      return;
    if (channel !== this.controlChannel && !this.dataChannels.includes(channel))
      return;
    if (forceReset) return this.recoverFromDataPathFailure();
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
        if (
          this.manifest?.transferId === message.manifest.transferId &&
          this.sink
        ) {
          this.manifest = message.manifest;
          // A destination write that started on the old path must settle before
          // its committed offset is used to resume on the new connection.
          await this.receiveQueue;
          this.sendControl({
            type: "ready",
            transferId: message.manifest.transferId,
            offsets: Object.fromEntries(this.receivedOffsets),
            verifiedFileIds: [...this.verifiedFiles],
            receiveWindowBytes: this.tuning.receiveWindowSize,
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
            ...(message.receiveWindowBytes !== undefined
              ? { receiveWindowBytes: message.receiveWindowBytes }
              : {}),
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
        this.clearPendingReceiveFrames(file.id);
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
        this.receiveHash.reset(file.id);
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
        this.applyCancellation(message.reason);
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
          this.resolveReceiveWindowWaiters();
          this.notePayloadAcknowledged(file.id, message.offset);
          this.emitProgress(file.id, message.offset, file.size);
        }
        break;
      case "pause-state":
        this.applyRemotePauseState(message);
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
    if (this.controlChannel?.readyState !== "open" || !this.dataLanesReady())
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
    // Route detection is diagnostic and tunes future queue thresholds. It must
    // never hold the first file byte behind a potentially slow getStats() call.
    void this.detectTransport();
    let pendingVerification:
      { fileId: string; fileSize: number; promise: Promise<void> } | undefined;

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
      const receiveWindowSize = ready.receiveWindowBytes ?? 4 * MIB;
      this.acknowledgedOffsets.set(file.id, offset);
      const checkpoint = this.hashCheckpoint(file.id, offset);
      if (checkpoint) await this.hash.restore(file.id, checkpoint.state);
      else await this.hash.init(file.id);
      this.assertTransferEpoch(epoch);
      const chunkSize = this.chunkSize();
      await this.hashRange(
        file,
        checkpoint?.offset ?? 0,
        offset,
        chunkSize,
        epoch,
      );
      const receiverReady = this.waitForFileReady(file.id, offset);
      this.sendTransferControl({ type: "file-start", fileId: file.id, offset });
      await Promise.all([
        receiverReady,
        ...(pendingVerification ? [pendingVerification.promise] : []),
      ]);
      if (pendingVerification) {
        this.hashCheckpoints.delete(pendingVerification.fileId);
        this.bytesCompleted += pendingVerification.fileSize;
      }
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
          const channel = this.nextDataChannel();
          if (channel?.readyState !== "open") {
            this.scheduleRecovery(0);
            throw new RecoveryInterrupted();
          }
          const bufferReady = this.bufferBarrier(channel);
          if (bufferReady) await bufferReady;
          if (this.cancelled) return;
          const payload = bytes.subarray(
            relative,
            Math.min(relative + chunkSize, bytes.byteLength),
          );
          const position = window.start + relative;
          const nextOffset = position + payload.byteLength;
          await this.receiverWindowBarrier(
            file.id,
            nextOffset,
            receiveWindowSize,
            epoch,
          );
          const beforeSendPause = this.pauseBarrier();
          if (beforeSendPause) await beforeSendPause;
          this.assertTransferEpoch(epoch);
          if (this.cancelled) return;
          try {
            const frame = makeFrame(fileIndex, position, payload);
            channel.send(frame);
            this.notePayloadSent(file.id, nextOffset);
          } catch {
            this.recoverFromDataPathFailure();
            throw new RecoveryInterrupted();
          }
        }
        const checkpointOffset = window.start + window.buffer.byteLength;
        // Hash the previous window while this window is sent. Preserve digest
        // order by waiting only before enqueueing the current window.
        await pendingHash;
        this.assertTransferEpoch(epoch);
        pendingHash = this.hash.enqueueUpdate(
          file.id,
          window.buffer,
          0,
          window.buffer.byteLength,
          this.tuning.hashPipelineDepth,
          (state) =>
            this.recordHashCheckpoint(file.id, checkpointOffset, state),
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
      pendingVerification = {
        fileId: file.id,
        fileSize: file.size,
        promise: verified,
      };
    }
    if (pendingVerification) {
      await pendingVerification.promise;
      this.hashCheckpoints.delete(pendingVerification.fileId);
      this.bytesCompleted += pendingVerification.fileSize;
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

  private async hashRange(
    file: SenderFile,
    start: number,
    end: number,
    chunkSize: number,
    epoch: number,
  ): Promise<void> {
    const reader = new FileWindowReader(
      file.source,
      start,
      Math.max(chunkSize, this.tuning.readWindowSize),
      end,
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

  private hashCheckpoint(
    fileId: string,
    targetOffset: number,
  ): HashCheckpoint | undefined {
    const checkpoints = this.hashCheckpoints.get(fileId);
    if (!checkpoints) return undefined;
    return selectHashCheckpoint(
      [...checkpoints].map(([offset, state]) => ({ offset, state })),
      targetOffset,
    );
  }

  private recordHashCheckpoint(
    fileId: string,
    offset: number,
    state: Uint8Array,
  ): void {
    let checkpoints = this.hashCheckpoints.get(fileId);
    if (!checkpoints) {
      checkpoints = new Map();
      this.hashCheckpoints.set(fileId, checkpoints);
    }
    checkpoints.set(offset, state);
    if (checkpoints.size <= MAX_HASH_CHECKPOINTS) return;

    let smallestOffset = Number.POSITIVE_INFINITY;
    for (const candidate of checkpoints.keys())
      smallestOffset = Math.min(smallestOffset, candidate);
    checkpoints.delete(smallestOffset);
  }

  private assertTransferEpoch(epoch: number): void {
    if (epoch !== this.transferEpoch) throw new RecoveryInterrupted();
  }

  private async handleFrame(
    frame: ArrayBuffer,
    generation = this.connectionGeneration,
  ): Promise<void> {
    if (
      this.cancelled ||
      this.role !== "receiver" ||
      !this.manifest ||
      !this.sink
    )
      return;
    if (generation !== this.connectionGeneration) return;
    const view = new DataView(frame);
    if (frame.byteLength < HEADER_BYTES || view.getUint32(0) !== FRAME_MAGIC)
      throw new Error("Invalid transfer frame");
    const fileIndex = view.getUint32(4);
    const offset = Number(view.getBigUint64(8));
    const payloadLength = view.getUint32(16);
    if (
      !Number.isSafeInteger(offset) ||
      payloadLength === 0 ||
      payloadLength !== frame.byteLength - HEADER_BYTES
    )
      throw new Error("Invalid transfer frame length");
    const file = this.manifest.files[fileIndex];
    if (!file || offset + payloadLength > file.size)
      throw new Error("Transfer frame is outside the declared file");
    const expectedOffset = this.receivedOffsets.get(file.id);
    if (expectedOffset === undefined)
      throw new Error("Received file data before the destination was ready");
    // The sender stops enqueueing new frames when it receives pause-state, but
    // SCTP/WebSocket may already have delivered a bounded number of frames to
    // this browser. Gate the receiver as well so paused bytes are not written,
    // hashed, acknowledged, or reflected in progress until both peers resume.
    const paused = this.pauseBarrier();
    if (paused) await paused;
    if (this.cancelled || generation !== this.connectionGeneration) return;

    if (offset < expectedOffset) {
      if (offset + payloadLength <= expectedOffset) return;
      throw new Error("Transfer frame overlaps committed file data");
    }
    if (offset > expectedOffset) {
      this.queuePendingReceiveFrame(file.id, expectedOffset, offset, frame);
      return;
    }

    await this.commitReceivedFrame(file, offset, frame, generation);
    let nextOffset = this.receivedOffsets.get(file.id) ?? expectedOffset;
    const pending = this.pendingReceiveFrames.get(file.id);
    while (pending) {
      const nextFrame = pending.get(nextOffset);
      if (!nextFrame) break;
      pending.delete(nextOffset);
      this.pendingReceiveBytes -= nextFrame.byteLength;
      await this.commitReceivedFrame(file, nextOffset, nextFrame, generation);
      if (this.cancelled || generation !== this.connectionGeneration) return;
      nextOffset = this.receivedOffsets.get(file.id) ?? nextOffset;
    }
    if (pending?.size === 0) this.pendingReceiveFrames.delete(file.id);
    await this.maybeVerifyReceivedFile(file.id);
  }

  private async commitReceivedFrame(
    file: TransferFile,
    offset: number,
    frame: ArrayBuffer,
    generation: number,
  ): Promise<void> {
    const payloadLength = frame.byteLength - HEADER_BYTES;
    if (this.cancelled || generation !== this.connectionGeneration) return;
    const sink = this.sink;
    if (!sink) throw new Error("Transfer destination is no longer available");

    const payload = new Uint8Array(frame, HEADER_BYTES, payloadLength);
    // Copy into the bounded hash batch while destination I/O proceeds in
    // parallel, so neither hashing nor storage adds a per-frame serial stall.
    const hashReady = this.receiveHash.append(file.id, payload);
    await Promise.all([sink.write(file.id, payload), hashReady]);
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
      nextOffset - lastAck.offset >=
        Math.max(64 * KIB, Math.min(MIB, this.tuning.receiveWindowSize / 2)) ||
      now - lastAck.at >= this.tuning.progressIntervalMs
    ) {
      this.sendTransferControl({
        type: "progress-ack",
        fileId: file.id,
        offset: nextOffset,
      });
      this.sentProgressAcks.set(file.id, { offset: nextOffset, at: now });
    }
  }

  private queuePendingReceiveFrame(
    fileId: string,
    expectedOffset: number,
    offset: number,
    frame: ArrayBuffer,
  ): void {
    if (offset - expectedOffset > this.tuning.receiveWindowSize)
      throw new Error("Out-of-order transfer frame exceeds the receive window");
    let pending = this.pendingReceiveFrames.get(fileId);
    if (!pending) {
      pending = new Map();
      this.pendingReceiveFrames.set(fileId, pending);
    }
    const existing = pending.get(offset);
    if (existing) {
      if (existing.byteLength !== frame.byteLength)
        throw new Error("Conflicting duplicate transfer frame");
      return;
    }
    const end = offset + frame.byteLength - HEADER_BYTES;
    for (const [pendingOffset, pendingFrame] of pending) {
      const pendingEnd = pendingOffset + pendingFrame.byteLength - HEADER_BYTES;
      if (offset < pendingEnd && pendingOffset < end)
        throw new Error("Overlapping out-of-order transfer frames");
    }
    if (
      this.pendingReceiveBytes + frame.byteLength >
      this.tuning.receiveWindowSize + MAX_INTEROPERABLE_FRAME_BYTES
    )
      throw new Error("Out-of-order transfer buffer exceeded its safe limit");
    pending.set(offset, frame);
    this.pendingReceiveBytes += frame.byteLength;
  }

  private clearPendingReceiveFrames(fileId: string): void {
    const pending = this.pendingReceiveFrames.get(fileId);
    if (!pending) return;
    for (const frame of pending.values())
      this.pendingReceiveBytes -= frame.byteLength;
    this.pendingReceiveFrames.delete(fileId);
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
      await this.receiveHash.flush(fileId);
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
      this.recoverFromDataPathFailure();
      throw new RecoveryInterrupted();
    }
  }

  private sendPauseState(): void {
    this.sendControl(this.pauseStateMessage());
  }

  private pauseStateMessage(): PauseStateMessage {
    const paused = this.localPauseReasons.size > 0;
    const reason = this.localPauseReason();
    return reason
      ? {
          type: "pause-state",
          paused,
          reason,
          revision: this.localPauseRevision,
        }
      : {
          type: "pause-state",
          paused,
          revision: this.localPauseRevision,
        };
  }

  private sendUrgentTransferControl(
    control: PauseStateMessage | CancelMessage,
  ): void {
    if (!this.manifest || this.closed || this.completed) return;
    void this.events
      .onSignal({
        kind: "transfer-control",
        transferId: this.manifest.transferId,
        control,
      })
      .catch(() => undefined);
  }

  private async handleUrgentTransferControl(
    signal: UrgentTransferSignal,
  ): Promise<void> {
    if (
      this.cancelled ||
      this.completed ||
      this.closed ||
      !this.manifest ||
      signal.transferId !== this.manifest.transferId
    )
      return;
    if (signal.control.type === "pause-state") {
      this.applyRemotePauseState(signal.control);
      return;
    }
    this.applyCancellation(signal.control.reason);
  }

  private applyRemotePauseState(message: PauseStateMessage): void {
    if (message.revision === undefined) {
      // Once a revision-aware message has arrived, an unversioned message can
      // only be an older rolling-deploy duplicate and must not overwrite it.
      if (this.remotePauseRevision >= 0) return;
    } else {
      if (message.revision <= this.remotePauseRevision) return;
      this.remotePauseRevision = message.revision;
    }
    this.remotePaused = message.paused;
    this.remotePauseReason = message.paused ? message.reason : undefined;
    this.publishPauseState();
  }

  private applyCancellation(reason: string): void {
    if (this.completed || this.cancelled || this.closed) return;
    this.cancelled = true;
    const error = new Error(reason);
    this.rejectReceiveWindowWaiters(error);
    for (const waiter of this.pauseWaiters) waiter.reject(error);
    this.pauseWaiters.clear();
    void this.sink?.abort().catch(() => undefined);
    this.events.onCancelled(reason);
    this.setActive(false);
    for (const channel of this.dataChannels) channel?.close();
    window.setTimeout(() => this.close(), 100);
  }

  private bufferBarrier(channel: RTCDataChannel): Promise<void> | undefined {
    if (channel.bufferedAmount <= this.sendQueueLimitPerLane()) return;
    return new Promise<void>((resolve, reject) => {
      const resumeThreshold = channel.bufferedAmountLowThreshold;
      let lastBufferedAmount = channel.bufferedAmount;
      let lastDecreaseAt = performance.now();
      const checkTimer = window.setInterval(() => {
        if (
          !this.dataChannels.includes(channel) ||
          channel.readyState !== "open"
        ) {
          cleanup();
          this.scheduleRecovery(0);
          reject(new RecoveryInterrupted());
          return;
        }
        const now = performance.now();
        if (isSendQueueLow(channel.bufferedAmount, resumeThreshold)) {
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
          this.recoverFromDataPathFailure();
          reject(new RecoveryInterrupted());
        }
      }, SEND_QUEUE_POLL_INTERVAL_MS);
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

  private async receiverWindowBarrier(
    fileId: string,
    nextOffset: number,
    receiveWindowSize: number,
    epoch: number,
  ): Promise<void> {
    while (
      !isReceiverWindowAvailable(
        nextOffset,
        this.acknowledgedOffsets.get(fileId) ?? 0,
        receiveWindowSize,
      )
    ) {
      await new Promise<void>((resolve, reject) =>
        this.receiveWindowWaiters.add({ resolve, reject }),
      );
      this.assertTransferEpoch(epoch);
      if (this.cancelled) return;
    }
  }

  private resolveReceiveWindowWaiters(): void {
    for (const waiter of this.receiveWindowWaiters) waiter.resolve();
    this.receiveWindowWaiters.clear();
  }

  private rejectReceiveWindowWaiters(error: Error): void {
    for (const waiter of this.receiveWindowWaiters) waiter.reject(error);
    this.receiveWindowWaiters.clear();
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

  private localPauseSignature(): string {
    return `${this.localPauseReasons.size > 0}:${this.localPauseReason() ?? ""}`;
  }

  private publishPauseState(): void {
    const state = this.currentPauseState();
    const signature = `${state.local}:${state.remote}:${state.localReason ?? ""}:${state.remoteReason ?? ""}`;
    if (signature === this.lastPauseState) return;
    const wasPaused = !this.lastPauseState.startsWith("false:false:");
    this.lastPauseState = signature;

    if (!wasPaused && state.paused) this.transferRate.reset();
    else if (wasPaused && !state.paused) {
      this.transferRate.reset();
      this.lastPayloadProgressAt = performance.now();
      for (const waiter of this.pauseWaiters) waiter.resolve();
      this.pauseWaiters.clear();
    }
    this.events.onPauseChange(state);
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) this.startPayloadWatchdog();
    else this.stopPayloadWatchdog();
    this.events.onActiveChange(active);
  }

  private notePayloadSent(fileId: string, offset: number): void {
    this.lastSentOffsets.set(fileId, offset);
    if (this.payloadProgressExpected) return;
    this.payloadProgressExpected = true;
    this.lastPayloadProgressAt = performance.now();
  }

  private notePayloadAcknowledged(fileId: string, offset: number): void {
    this.lastPayloadProgressAt = performance.now();
    this.payloadProgressExpected =
      offset < (this.lastSentOffsets.get(fileId) ?? offset);
  }

  private startPayloadWatchdog(): void {
    if (this.role !== "sender" || this.payloadWatchdogTimer) return;
    this.lastPayloadProgressAt = performance.now();
    this.payloadWatchdogTimer = window.setInterval(() => {
      const now = performance.now();
      const paused = this.currentPauseState().paused;
      if (paused || document.hidden) {
        this.lastPayloadProgressAt = now;
        return;
      }
      if (
        isPayloadProgressStalled(
          this.payloadProgressExpected,
          this.lastPayloadProgressAt,
          now,
          paused,
          document.hidden,
        )
      ) {
        this.payloadProgressExpected = false;
        this.recoverFromDataPathFailure();
      }
    }, PAYLOAD_WATCHDOG_INTERVAL_MS);
  }

  private stopPayloadWatchdog(): void {
    if (this.payloadWatchdogTimer)
      window.clearInterval(this.payloadWatchdogTimer);
    this.payloadWatchdogTimer = undefined;
    this.payloadProgressExpected = false;
    this.lastSentOffsets.clear();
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

  private sendQueueLimit(): number {
    return routeSendQueueLimit(
      this.tuning.sendQueueLimit,
      this.webRtcTransportKind,
      this.pathRoundTripTimeMs,
    );
  }

  private sendQueueLimitPerLane(): number {
    return Math.max(
      256 * KIB,
      Math.floor(this.sendQueueLimit() / this.expectedDataLaneCount),
    );
  }

  private dataLanesReady(): boolean {
    for (let index = 0; index < this.expectedDataLaneCount; index += 1) {
      if (this.dataChannels[index]?.readyState !== "open") return false;
    }
    return true;
  }

  private connectionsReady(): boolean {
    if (
      this.pc.connectionState !== "connected" ||
      this.controlChannel?.readyState !== "open" ||
      !this.dataLanesReady()
    )
      return false;
    return (
      this.expectedDataLaneCount === 1 ||
      this.auxiliaryLane?.pc.connectionState === "connected"
    );
  }

  private nextDataChannel(): RTCDataChannel | undefined {
    if (!this.dataLanesReady()) return undefined;
    const laneIndex = this.sendLaneCursor % this.expectedDataLaneCount;
    this.sendLaneCursor += 1;
    return this.dataChannels[laneIndex];
  }

  private chunkSize(): number {
    const routeCap = routeChunkSizeCap(
      this.tuning.chunkSizeCap,
      this.webRtcTransportKind,
      this.pathRoundTripTimeMs,
    );
    const negotiated = this.pc.sctp?.maxMessageSize ?? 64 * 1024;
    return interoperablePayloadSize(routeCap, negotiated);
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
      canReuseConnectedTransport(
        this.forceConnectionReset,
        this.pc.connectionState,
        this.controlChannel?.readyState,
        this.dataChannel?.readyState,
      ) &&
      this.connectionsReady()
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
          !this.dataLanesReady() ||
          this.controlChannel.readyState === "closed" ||
          this.controlChannel.readyState === "closing" ||
          this.dataChannels.some(
            (channel) =>
              channel?.readyState === "closed" ||
              channel?.readyState === "closing",
          );
        if (channelsClosed || this.forceConnectionReset) {
          this.forceConnectionReset = false;
          this.replaceConnection(this.connectionGeneration + 1, true);
          await Promise.all([
            this.makeOffer(false, true),
            ...(this.auxiliaryLane ? [this.makeAuxiliaryOffer(true)] : []),
          ]);
        } else
          await Promise.all([
            this.makeOffer(true, false),
            ...(this.auxiliaryLane
              ? [this.makeAuxiliaryOffer(false, true)]
              : []),
          ]);
      }
    } catch {
      // A network switch often takes signaling and ICE down together. The next
      // bounded retry waits for both routes instead of cancelling the file.
    } finally {
      this.recoveryInFlight = false;
      this.recoveryAttempt += 1;
    }

    if (this.connectionsReady()) this.finishRecovery();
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
        this.recoverFromDataPathFailure();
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
      this.clearDirectConnectionCheck();
      if (this.connectionsReady()) this.finishRecovery();
      window.setTimeout(() => void this.detectTransport(), 300);
    } else if (state === "disconnected") {
      this.events.onStatus("disconnected");
      this.scheduleRecovery();
    } else if (state === "failed") {
      this.suggestRelay("unavailable");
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
    const pc = this.pc;
    const generation = this.connectionGeneration;
    try {
      const stats = await pc.getStats();
      if (pc !== this.pc || generation !== this.connectionGeneration) return;
      let selected: CandidatePairStats | undefined;
      let selectedId: string | undefined;
      stats.forEach((report) => {
        if (report.type === "transport" && report.selectedCandidatePairId)
          selectedId = report.selectedCandidatePairId as string;
        if (
          report.type === "candidate-pair" &&
          report.state === "succeeded" &&
          (report.nominated || report.selected)
        )
          selected = report as CandidatePairStats;
      });
      if (selectedId)
        selected = stats.get(selectedId) as CandidatePairStats | undefined;
      const roundTripTimeMs =
        typeof selected?.currentRoundTripTime === "number" &&
        selected.currentRoundTripTime > 0
          ? selected.currentRoundTripTime * 1_000
          : undefined;
      if (!selected?.localCandidateId || !selected.remoteCandidateId)
        return this.reportWebRtcTransport("unknown", roundTripTimeMs);
      const local = stats.get(selected.localCandidateId) as
        CandidateStats | undefined;
      const remote = stats.get(selected.remoteCandidateId) as
        CandidateStats | undefined;
      this.reportWebRtcTransport(
        classifyTransport(local, remote),
        roundTripTimeMs,
      );
    } catch {
      this.reportWebRtcTransport("unknown");
    }
  }

  private reportWebRtcTransport(
    transport: TransportKind,
    roundTripTimeMs?: number,
  ): void {
    this.webRtcTransportKind = transport;
    this.pathRoundTripTimeMs = roundTripTimeMs;
    for (const channel of this.dataChannels) {
      if (channel)
        channel.bufferedAmountLowThreshold = this.sendQueueLimitPerLane() / 2;
    }
    this.events.onTransport(transport);
  }

  private recoverFromDataPathFailure(): void {
    if (this.closed || this.cancelled || this.completed) return;
    this.suggestRelay("stalled");
    this.interruptTransferForRecovery();
    this.forceConnectionReset = true;
    this.events.onStatus("disconnected");
    this.scheduleRecovery(0);
  }

  private startDirectConnectionCheck(): void {
    this.clearDirectConnectionCheck();
    this.directConnectionTimer = window.setTimeout(() => {
      this.directConnectionTimer = undefined;
      if (this.pc.connectionState !== "connected") this.recover(true);
    }, DIRECT_CONNECTION_CHECK_MS);
  }

  private clearDirectConnectionCheck(): void {
    if (this.directConnectionTimer)
      window.clearTimeout(this.directConnectionTimer);
    this.directConnectionTimer = undefined;
  }

  private suggestRelay(reason: RelaySuggestionReason): void {
    if (
      !this.relayAvailable ||
      this.icePolicy === "relay" ||
      this.relaySuggestionReported ||
      this.closed ||
      this.cancelled ||
      this.completed
    )
      return;
    this.relaySuggestionReported = true;
    this.events.onRelaySuggested(reason);
  }

  private activatePreparedRelay(): void {
    if (this.icePolicy === "relay") return;
    if (!this.preparedRelayIceServers)
      throw new Error("The relay is not prepared");
    this.iceServers = this.preparedRelayIceServers;
    this.preparedRelayIceServers = undefined;
    this.icePolicy = "relay";
    this.clearDirectConnectionCheck();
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
