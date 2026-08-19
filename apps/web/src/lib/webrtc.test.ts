import { describe, expect, it, vi } from "vitest";
import {
  chooseTransferTuning,
  chooseDataLaneCount,
  canReuseConnectedTransport,
  classifyTransport,
  directOnlyIceServers,
  isSendQueueLow,
  isPayloadProgressStalled,
  isReceiverWindowAvailable,
  isValidProgressAck,
  isPrivateNetworkAddress,
  interoperablePayloadSize,
  makeFrame,
  planResume,
  reconnectDelayMs,
  routeChunkSizeCap,
  routeSendQueueLimit,
  selectHashCheckpoint,
  PeerTransfer,
} from "./webrtc.js";

describe("binary transfer frame", () => {
  it("encodes its file index, offset, and payload length", () => {
    const frame = makeFrame(3, 9_007, new Uint8Array([1, 2, 3]).buffer);
    const view = new DataView(frame);
    expect(view.getUint32(0)).toBe(0x54414631);
    expect(view.getUint32(4)).toBe(3);
    expect(Number(view.getBigUint64(8))).toBe(9_007);
    expect(view.getUint32(16)).toBe(3);
  });

  it("copies only the selected payload view from a prefetched file window", () => {
    const window = new Uint8Array([9, 8, 1, 2, 3, 7]);
    const frame = makeFrame(0, 20, window.subarray(2, 5));

    expect([...new Uint8Array(frame, 20)]).toEqual([1, 2, 3]);
  });
});

describe("connection route classification", () => {
  it.each([
    "10.42.0.18",
    "172.20.10.2",
    "192.168.43.17",
    "169.254.12.9",
    "fd12:3456:789a::2",
    "fe80::1234%wlan0",
    "7d9a2b4c.local",
  ])("recognizes %s as a private or local address", (address) => {
    expect(isPrivateNetworkAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "100.64.1.2", "203.0.113.10", "2001:4860:4860::8888"])(
    "does not claim %s is local",
    (address) => {
      expect(isPrivateNetworkAddress(address)).toBe(false);
    },
  );

  it("recognizes a hotspot peer-reflexive candidate as local", () => {
    expect(
      classifyTransport(
        {
          id: "local",
          timestamp: 0,
          type: "local-candidate",
          candidateType: "host",
          address: "192.168.43.10",
        },
        {
          id: "remote",
          timestamp: 0,
          type: "remote-candidate",
          candidateType: "prflx",
          address: "192.168.43.17",
        },
      ),
    ).toBe("local-direct");
  });

  it("always identifies a TURN candidate as relayed", () => {
    expect(
      classifyTransport(
        {
          id: "local",
          timestamp: 0,
          type: "local-candidate",
          candidateType: "relay",
          address: "3.108.133.93",
        },
        {
          id: "remote",
          timestamp: 0,
          type: "remote-candidate",
          candidateType: "host",
          address: "192.168.1.2",
        },
      ),
    ).toBe("relayed");
  });

  it("describes public or hidden direct paths as ambiguous instead of claiming internet or LAN", () => {
    expect(
      classifyTransport(
        {
          id: "local",
          timestamp: 0,
          type: "local-candidate",
          candidateType: "host",
        },
        {
          id: "remote",
          timestamp: 0,
          type: "remote-candidate",
          candidateType: "host",
        },
      ),
    ).toBe("direct");
    expect(
      classifyTransport(
        {
          id: "local",
          timestamp: 0,
          type: "local-candidate",
          candidateType: "host",
          address: "192.168.1.10",
        },
        {
          id: "remote",
          timestamp: 0,
          type: "remote-candidate",
          candidateType: "srflx",
          address: "198.51.100.20",
        },
      ),
    ).toBe("direct");
  });
});

describe("device-aware transfer tuning", () => {
  it("uses a second association without excluding bounded dual-core senders", () => {
    expect(chooseDataLaneCount(16, 8)).toBe(2);
    expect(chooseDataLaneCount(undefined, 6)).toBe(2);
    expect(chooseDataLaneCount(2, 2)).toBe(2);
    expect(chooseDataLaneCount(8, 4)).toBe(2);
    expect(chooseDataLaneCount(1, 8)).toBe(1);
    expect(chooseDataLaneCount(8, 1)).toBe(1);
    expect(chooseDataLaneCount()).toBe(1);
  });

  it("keeps memory and UI work low on constrained devices", () => {
    expect(chooseTransferTuning(2, 2)).toEqual({
      chunkSizeCap: 64 * 1024,
      readWindowSize: 1024 * 1024,
      sendQueueLimit: 1024 * 1024,
      receiveWindowSize: 2 * 1024 * 1024,
      hashBatchSize: 256 * 1024,
      hashPipelineDepth: 2,
      iceCandidatePoolSize: 1,
      progressIntervalMs: 300,
    });
  });

  it("uses a conservative balanced profile when browser hints are unavailable", () => {
    expect(chooseTransferTuning()).toEqual({
      chunkSizeCap: 128 * 1024,
      readWindowSize: 2 * 1024 * 1024,
      sendQueueLimit: 2 * 1024 * 1024,
      receiveWindowSize: 4 * 1024 * 1024,
      hashBatchSize: 512 * 1024,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 150,
    });
  });

  it("avoids source starvation on typical four-gigabyte phones", () => {
    expect(chooseTransferTuning(4, 8)).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 4 * 1024 * 1024,
      sendQueueLimit: 4 * 1024 * 1024,
      receiveWindowSize: 4 * 1024 * 1024,
      hashBatchSize: 512 * 1024,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 180,
    });
  });

  it("uses the fastest profile only when both memory and CPU are capable", () => {
    expect(chooseTransferTuning(8, 8)).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 8 * 1024 * 1024,
      sendQueueLimit: 8 * 1024 * 1024,
      receiveWindowSize: 8 * 1024 * 1024,
      hashBatchSize: 1024 * 1024,
      hashPipelineDepth: 8,
      iceCandidatePoolSize: 4,
      progressIntervalMs: 120,
    });
  });

  it("does not penalize capable Safari devices when deviceMemory is unavailable", () => {
    expect(chooseTransferTuning(undefined, 8)).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 4 * 1024 * 1024,
      sendQueueLimit: 8 * 1024 * 1024,
      receiveWindowSize: 4 * 1024 * 1024,
      hashBatchSize: 512 * 1024,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 150,
    });
    expect(chooseTransferTuning(undefined, 6).sendQueueLimit).toBe(
      8 * 1024 * 1024,
    );
  });
});

describe("DataChannel send-queue backpressure", () => {
  it("refills only after the queue reaches the low-water threshold", () => {
    expect(isSendQueueLow(2 * 1024 * 1024, 2 * 1024 * 1024)).toBe(true);
    expect(isSendQueueLow(3 * 1024 * 1024, 2 * 1024 * 1024)).toBe(false);
  });

  it("keeps relay pause latency bounded without shrinking the LAN queue", () => {
    expect(routeSendQueueLimit(8 * 1024 * 1024, "local-direct")).toBe(
      8 * 1024 * 1024,
    );
    expect(routeSendQueueLimit(8 * 1024 * 1024, "direct")).toBe(
      2 * 1024 * 1024,
    );
    expect(routeSendQueueLimit(8 * 1024 * 1024, "relayed")).toBe(1024 * 1024);
    expect(routeSendQueueLimit(512 * 1024, "relayed")).toBe(512 * 1024);
  });

  it("uses measured LAN-like latency when Safari hides candidate addresses", () => {
    expect(routeChunkSizeCap(256 * 1024, "unknown", 4)).toBe(256 * 1024);
    expect(routeSendQueueLimit(8 * 1024 * 1024, "unknown", 4)).toBe(
      8 * 1024 * 1024,
    );
    expect(routeChunkSizeCap(256 * 1024, "direct", 80)).toBe(128 * 1024);
    expect(routeSendQueueLimit(8 * 1024 * 1024, "direct", 80)).toBe(
      2 * 1024 * 1024,
    );
    expect(routeSendQueueLimit(8 * 1024 * 1024, "relayed", 4)).toBe(
      1024 * 1024,
    );
  });

  it("keeps complete SCTP frames within the 64 KiB interoperability boundary", () => {
    const payload = interoperablePayloadSize(256 * 1024, 256 * 1024);
    expect(payload).toBe(64 * 1024 - 20);
    expect(makeFrame(0, 0, new Uint8Array(payload)).byteLength).toBe(64 * 1024);
  });

  it("honors a smaller negotiated DataChannel message limit", () => {
    expect(interoperablePayloadSize(256 * 1024, 32 * 1024)).toBe(
      32 * 1024 - 20,
    );
  });
});

describe("receiver processing backpressure", () => {
  it("bounds uncommitted payload to the receiver-advertised window", () => {
    expect(isReceiverWindowAvailable(512 * 1024, 0, 512 * 1024)).toBe(true);
    expect(isReceiverWindowAvailable(512 * 1024 + 1, 0, 512 * 1024)).toBe(
      false,
    );
    expect(isReceiverWindowAvailable(768 * 1024, 256 * 1024, 512 * 1024)).toBe(
      true,
    );
  });

  it("resumes sending only after committed receiver progress opens the window", async () => {
    type SenderHarness = {
      receiverWindowBarrier(
        fileId: string,
        nextOffset: number,
        receiveWindowSize: number,
        epoch: number,
      ): Promise<void>;
      resolveReceiveWindowWaiters(): void;
      acknowledgedOffsets: Map<string, number>;
    };
    const peer = Object.create(PeerTransfer.prototype) as SenderHarness;
    Object.assign(peer, {
      acknowledgedOffsets: new Map([["file", 0]]),
      receiveWindowWaiters: new Set(),
      transferEpoch: 1,
      cancelled: false,
    });

    let settled = false;
    const pending = peer
      .receiverWindowBarrier("file", 768 * 1024, 512 * 1024, 1)
      .then(() => {
        settled = true;
      });
    await Promise.resolve();
    expect(settled).toBe(false);

    peer.acknowledgedOffsets.set("file", 256 * 1024);
    peer.resolveReceiveWindowWaiters();
    await pending;
    expect(settled).toBe(true);
  });
});

describe("direct-only ICE boundary", () => {
  it("keeps STUN discovery while dropping every TURN URL and credential", () => {
    expect(
      directOnlyIceServers([
        {
          urls: [
            "stun:stun.example.test",
            "turn:turn.example.test?transport=udp",
          ],
          username: "temporary-user",
          credential: "temporary-secret",
        },
        { urls: "turns:turn.example.test" },
      ]),
    ).toEqual([{ urls: ["stun:stun.example.test"] }]);
  });
});

describe("forced data-path recovery", () => {
  it("does not mistake open channels for a healthy path after a stall", () => {
    expect(canReuseConnectedTransport(true, "connected", "open", "open")).toBe(
      false,
    );
    expect(canReuseConnectedTransport(false, "connected", "open", "open")).toBe(
      true,
    );
  });
});

describe("receiver-confirmed payload liveness", () => {
  it("recovers only when committed progress is overdue", () => {
    expect(isPayloadProgressStalled(true, 1_000, 21_000, false, false)).toBe(
      true,
    );
    expect(isPayloadProgressStalled(true, 1_000, 20_999, false, false)).toBe(
      false,
    );
    expect(isPayloadProgressStalled(false, 1_000, 30_000, false, false)).toBe(
      false,
    );
  });

  it("does not recover while paused or backgrounded", () => {
    expect(isPayloadProgressStalled(true, 1_000, 30_000, true, false)).toBe(
      false,
    );
    expect(isPayloadProgressStalled(true, 1_000, 30_000, false, true)).toBe(
      false,
    );
  });
});

describe("pause enforcement", () => {
  it("publishes each local pause revision over both control paths", () => {
    const send = vi.fn();
    const onSignal = vi.fn(async () => undefined);
    type PauseSenderHarness = {
      setPaused(reason: "user", paused: boolean): void;
      localPauseRevision: number;
    };
    const peer = Object.create(PeerTransfer.prototype) as PauseSenderHarness;
    Object.assign(peer, {
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [],
        totalBytes: 0,
      },
      closed: false,
      completed: false,
      localPauseReasons: new Set(),
      localPauseRevision: 0,
      remotePaused: false,
      remotePauseReason: undefined,
      lastPauseState: "false:false::",
      pauseWaiters: new Set(),
      transferRate: { reset: vi.fn() },
      controlChannel: { readyState: "open", send },
      events: { onPauseChange: vi.fn(), onSignal },
    });

    peer.setPaused("user", true);

    expect(peer.localPauseRevision).toBe(1);
    expect(JSON.parse(send.mock.calls[0]![0] as string)).toEqual({
      type: "pause-state",
      paused: true,
      reason: "user",
      revision: 1,
    });
    expect(onSignal).toHaveBeenCalledWith({
      kind: "transfer-control",
      transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
      control: {
        type: "pause-state",
        paused: true,
        reason: "user",
        revision: 1,
      },
    });
  });

  it.each([
    { initiator: "receiver", localPaused: true, remotePaused: false },
    { initiator: "sender", localPaused: false, remotePaused: true },
  ])(
    "does not commit a queued frame while the $initiator is paused",
    async ({ localPaused, remotePaused }) => {
      const file = {
        id: "5d248d89-7bdc-4cf3-a549-31547f2dd057",
        name: "paused.bin",
        size: 8,
        type: "application/octet-stream",
        lastModified: 0,
      };
      const write = vi.fn(async () => undefined);
      type ReceiverHarness = {
        handleFrame(frame: ArrayBuffer): Promise<void>;
        publishPauseState(): void;
        localPauseReasons: Set<"user" | "background">;
        remotePaused: boolean;
      };
      const peer = Object.create(PeerTransfer.prototype) as ReceiverHarness;
      Object.assign(peer, {
        cancelled: false,
        role: "receiver",
        manifest: {
          transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
          files: [file],
          totalBytes: file.size,
        },
        sink: { write },
        receivedOffsets: new Map([[file.id, 0]]),
        pendingReceiveFrames: new Map(),
        pendingReceiveBytes: 0,
        sentProgressAcks: new Map([
          [file.id, { offset: 0, at: performance.now() }],
        ]),
        receiveHash: { append: () => Promise.resolve() },
        pendingFileCompletions: new Map(),
        verifyingFiles: new Set(),
        localPauseReasons: new Set(localPaused ? ["user"] : []),
        remotePaused,
        remotePauseReason: remotePaused ? "user" : undefined,
        pauseWaiters: new Set(),
        lastPauseState: `${localPaused}:${remotePaused}:${localPaused || remotePaused ? "user" : ""}:${remotePaused ? "user" : ""}`,
        transferRate: { reset: vi.fn(), sample: vi.fn(() => 0) },
        lastProgressAt: performance.now(),
        bytesCompleted: 0,
        tuning: {
          progressIntervalMs: 1_000,
          receiveWindowSize: 2 * 1024 * 1024,
        },
        events: { onProgress: vi.fn(), onPauseChange: vi.fn() },
      });

      const pending = peer.handleFrame(
        makeFrame(0, 0, new Uint8Array([1, 2, 3, 4])),
      );
      await Promise.resolve();
      expect(write).not.toHaveBeenCalled();

      peer.localPauseReasons.clear();
      peer.remotePaused = false;
      peer.publishPauseState();
      await pending;

      expect(write).toHaveBeenCalledOnce();
    },
  );

  it("ignores a stale pause state delivered by the replaced connection", async () => {
    type PauseHarness = {
      handleControl(message: {
        type: "pause-state";
        paused: boolean;
        reason?: "user";
        revision?: number;
      }): Promise<void>;
      remotePaused: boolean;
      remotePauseRevision: number;
    };
    const peer = Object.create(PeerTransfer.prototype) as PauseHarness;
    Object.assign(peer, {
      cancelled: false,
      remotePaused: false,
      remotePauseReason: undefined,
      remotePauseRevision: -1,
      localPauseReasons: new Set(),
      lastPauseState: "false:false::",
      pauseWaiters: new Set(),
      transferRate: { reset: vi.fn() },
      lastPayloadProgressAt: performance.now(),
      events: { onPauseChange: vi.fn() },
    });

    await peer.handleControl({
      type: "pause-state",
      paused: true,
      reason: "user",
      revision: 2,
    });
    await peer.handleControl({
      type: "pause-state",
      paused: false,
      revision: 1,
    });

    expect(peer.remotePaused).toBe(true);
    expect(peer.remotePauseRevision).toBe(2);
  });

  it("applies encrypted pause and resume without waiting behind payload control", async () => {
    type PauseHarness = {
      handleSignal(data: {
        kind: "transfer-control";
        transferId: string;
        control: {
          type: "pause-state";
          paused: boolean;
          reason?: "user";
          revision: number;
        };
      }): Promise<void>;
      handleControl(message: {
        type: "pause-state";
        paused: boolean;
        revision?: number;
      }): Promise<void>;
      remotePaused: boolean;
      remotePauseRevision: number;
    };
    const peer = Object.create(PeerTransfer.prototype) as PauseHarness;
    Object.assign(peer, {
      cancelled: false,
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [],
        totalBytes: 0,
      },
      remotePaused: false,
      remotePauseReason: undefined,
      remotePauseRevision: -1,
      localPauseReasons: new Set(),
      lastPauseState: "false:false::",
      pauseWaiters: new Set(),
      transferRate: { reset: vi.fn() },
      lastPayloadProgressAt: performance.now(),
      events: { onPauseChange: vi.fn() },
    });

    await peer.handleSignal({
      kind: "transfer-control",
      transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
      control: {
        type: "pause-state",
        paused: true,
        reason: "user",
        revision: 2,
      },
    });
    await peer.handleControl({
      type: "pause-state",
      paused: false,
      revision: 1,
    });
    expect(peer.remotePaused).toBe(true);

    await peer.handleSignal({
      kind: "transfer-control",
      transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
      control: {
        type: "pause-state",
        paused: false,
        revision: 3,
      },
    });
    expect(peer.remotePaused).toBe(false);
    expect(peer.remotePauseRevision).toBe(3);
  });

  it("discards a frame queued by an older connection generation", async () => {
    const file = {
      id: "5d248d89-7bdc-4cf3-a549-31547f2dd057",
      name: "stale.bin",
      size: 4,
      type: "application/octet-stream",
      lastModified: 0,
    };
    const write = vi.fn(async () => undefined);
    type ReceiverHarness = {
      handleFrame(frame: ArrayBuffer, generation: number): Promise<void>;
    };
    const peer = Object.create(PeerTransfer.prototype) as ReceiverHarness;
    Object.assign(peer, {
      connectionGeneration: 3,
      cancelled: false,
      role: "receiver",
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [file],
        totalBytes: file.size,
      },
      sink: { write },
    });

    await peer.handleFrame(makeFrame(0, 0, new Uint8Array([1, 2, 3, 4])), 2);

    expect(write).not.toHaveBeenCalled();
  });

  it("commits reliable unordered frames only after the missing gap arrives", async () => {
    const file = {
      id: "5d248d89-7bdc-4cf3-a549-31547f2dd057",
      name: "unordered.bin",
      size: 8,
      type: "application/octet-stream",
      lastModified: 0,
    };
    const writes: number[][] = [];
    type ReceiverHarness = {
      handleFrame(frame: ArrayBuffer): Promise<void>;
      pendingReceiveBytes: number;
      receivedOffsets: Map<string, number>;
    };
    const peer = Object.create(PeerTransfer.prototype) as ReceiverHarness;
    Object.assign(peer, {
      connectionGeneration: 0,
      cancelled: false,
      role: "receiver",
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [file],
        totalBytes: file.size,
      },
      sink: {
        write: async (_fileId: string, payload: Uint8Array) => {
          writes.push([...payload]);
        },
      },
      receivedOffsets: new Map([[file.id, 0]]),
      pendingReceiveFrames: new Map(),
      pendingReceiveBytes: 0,
      sentProgressAcks: new Map([
        [file.id, { offset: 0, at: performance.now() }],
      ]),
      receiveHash: { append: () => Promise.resolve() },
      pendingFileCompletions: new Map(),
      verifyingFiles: new Set(),
      localPauseReasons: new Set(),
      remotePaused: false,
      pauseWaiters: new Set(),
      transferRate: { reset: vi.fn(), sample: vi.fn(() => 0) },
      lastProgressAt: performance.now(),
      bytesCompleted: 0,
      tuning: { progressIntervalMs: 1_000, receiveWindowSize: 2 * 1024 * 1024 },
      events: { onProgress: vi.fn() },
      sendTransferControl: vi.fn(),
    });

    await peer.handleFrame(makeFrame(0, 4, new Uint8Array([5, 6, 7, 8])));
    expect(writes).toEqual([]);
    expect(peer.receivedOffsets.get(file.id)).toBe(0);

    await peer.handleFrame(makeFrame(0, 0, new Uint8Array([1, 2, 3, 4])));
    expect(writes).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
    expect(peer.receivedOffsets.get(file.id)).toBe(8);
    expect(peer.pendingReceiveBytes).toBe(0);
  });

  it("rejects out-of-order data beyond the receiver's bounded window", async () => {
    const file = {
      id: "5d248d89-7bdc-4cf3-a549-31547f2dd057",
      name: "bounded.bin",
      size: 4 * 1024 * 1024,
      type: "application/octet-stream",
      lastModified: 0,
    };
    type ReceiverHarness = { handleFrame(frame: ArrayBuffer): Promise<void> };
    const peer = Object.create(PeerTransfer.prototype) as ReceiverHarness;
    Object.assign(peer, {
      connectionGeneration: 0,
      cancelled: false,
      role: "receiver",
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [file],
        totalBytes: file.size,
      },
      sink: { write: vi.fn() },
      receivedOffsets: new Map([[file.id, 0]]),
      pendingReceiveFrames: new Map(),
      pendingReceiveBytes: 0,
      localPauseReasons: new Set(),
      remotePaused: false,
      pauseWaiters: new Set(),
      tuning: { receiveWindowSize: 2 * 1024 * 1024 },
    });

    await expect(
      peer.handleFrame(
        makeFrame(0, 3 * 1024 * 1024, new Uint8Array([1, 2, 3, 4])),
      ),
    ).rejects.toThrow("exceeds the receive window");
  });

  it("rejects overlapping out-of-order frames", () => {
    type ReceiverHarness = {
      queuePendingReceiveFrame(
        fileId: string,
        expectedOffset: number,
        offset: number,
        frame: ArrayBuffer,
      ): void;
    };
    const peer = Object.create(PeerTransfer.prototype) as ReceiverHarness;
    Object.assign(peer, {
      pendingReceiveFrames: new Map(),
      pendingReceiveBytes: 0,
      tuning: { receiveWindowSize: 2 * 1024 * 1024 },
    });

    peer.queuePendingReceiveFrame(
      "file",
      0,
      4,
      makeFrame(0, 4, new Uint8Array([1, 2, 3, 4])),
    );
    expect(() =>
      peer.queuePendingReceiveFrame(
        "file",
        0,
        6,
        makeFrame(0, 6, new Uint8Array([5, 6, 7, 8])),
      ),
    ).toThrow("Overlapping out-of-order transfer frames");
  });
});

describe("cancellation enforcement", () => {
  it("stops locally once while publishing cancel over both control paths", async () => {
    const send = vi.fn();
    const close = vi.fn();
    const abort = vi.fn(async () => undefined);
    const onSignal = vi.fn(async () => undefined);
    const onCancelled = vi.fn();
    const setTimeout = vi.fn();
    vi.stubGlobal("window", { setTimeout });
    type CancelHarness = {
      cancel(reason: string): void;
      cancelled: boolean;
    };
    const peer = Object.create(PeerTransfer.prototype) as CancelHarness;
    Object.assign(peer, {
      manifest: {
        transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
        files: [],
        totalBytes: 0,
      },
      closed: false,
      completed: false,
      cancelled: false,
      active: true,
      lastSentOffsets: new Map(),
      controlChannel: { readyState: "open", send },
      dataChannels: [{ close }],
      receiveWindowWaiters: new Set(),
      pauseWaiters: new Set(),
      sink: { abort },
      events: {
        onSignal,
        onCancelled,
        onActiveChange: vi.fn(),
      },
    });

    peer.cancel("Transfer stopped by receiver");
    peer.cancel("Transfer stopped by receiver");
    await Promise.resolve();

    expect(peer.cancelled).toBe(true);
    expect(JSON.parse(send.mock.calls[0]![0] as string)).toEqual({
      type: "cancel",
      reason: "Transfer stopped by receiver",
    });
    expect(onSignal).toHaveBeenCalledOnce();
    expect(onSignal).toHaveBeenCalledWith({
      kind: "transfer-control",
      transferId: "31586c82-8eec-4f10-a884-f522cf87b209",
      control: {
        type: "cancel",
        reason: "Transfer stopped by receiver",
      },
    });
    expect(abort).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(onCancelled).toHaveBeenCalledOnce();
    expect(setTimeout).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

describe("network-change recovery timing", () => {
  it("retries quickly, then caps reconnect backoff at fifteen seconds", () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(reconnectDelayMs)).toEqual([
      1_500, 3_000, 5_000, 8_000, 12_000, 15_000, 15_000,
    ]);
  });
});

describe("route-aware WebRTC message sizing", () => {
  it("uses large messages locally and safer messages on WAN paths", () => {
    expect(routeChunkSizeCap(256 * 1024, "local-direct")).toBe(256 * 1024);
    expect(routeChunkSizeCap(256 * 1024, "direct")).toBe(128 * 1024);
    expect(routeChunkSizeCap(256 * 1024, "relayed")).toBe(128 * 1024);
    expect(routeChunkSizeCap(64 * 1024, "local-direct")).toBe(64 * 1024);
  });
});

describe("receiver-confirmed progress", () => {
  it("accepts only monotonic offsets inside the declared file", () => {
    expect(isValidProgressAck(8, 4, 10)).toBe(true);
    expect(isValidProgressAck(4, 4, 10)).toBe(true);
    expect(isValidProgressAck(3, 4, 10)).toBe(false);
    expect(isValidProgressAck(11, 4, 10)).toBe(false);
    expect(isValidProgressAck(4.5, 4, 10)).toBe(false);
  });
});

describe("resume planning", () => {
  const files = [
    {
      id: "empty",
      name: "empty.txt",
      size: 0,
      type: "text/plain",
      lastModified: 0,
    },
    {
      id: "data",
      name: "data.bin",
      size: 1024,
      type: "application/octet-stream",
      lastModified: 0,
    },
  ];

  it("does not mistake a zero-byte offset for a verified file", () => {
    expect(
      planResume(files, { offsets: { empty: 0 }, verifiedFileIds: [] }),
    ).toEqual({
      completedBytes: 0,
      pendingFileIds: ["empty", "data"],
    });
  });

  it("counts only receiver-verified files after recovery", () => {
    expect(
      planResume(files, {
        offsets: { empty: 0, data: 1024 },
        verifiedFileIds: ["empty", "data"],
      }),
    ).toEqual({ completedBytes: 1024, pendingFileIds: [] });
  });
});

describe("resumable SHA-256 checkpoints", () => {
  const checkpoints = [
    { offset: 1024, state: new Uint8Array([1]) },
    { offset: 4096, state: new Uint8Array([4]) },
    { offset: 2048, state: new Uint8Array([2]) },
  ];

  it("selects the nearest state at or before the receiver offset", () => {
    expect(selectHashCheckpoint(checkpoints, 3000)).toEqual(checkpoints[2]);
    expect(selectHashCheckpoint(checkpoints, 4096)).toEqual(checkpoints[1]);
  });

  it("does not restore a state ahead of the receiver", () => {
    expect(selectHashCheckpoint(checkpoints, 512)).toBeUndefined();
  });
});
