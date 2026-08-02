import { describe, expect, it } from "vitest";
import {
  chooseTransferTuning,
  classifyTransport,
  isValidProgressAck,
  isPrivateNetworkAddress,
  makeFrame,
  planResume,
  reconnectDelayMs,
  routeChunkSizeCap,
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
  it("keeps memory and UI work low on constrained devices", () => {
    expect(chooseTransferTuning(2, 2)).toEqual({
      chunkSizeCap: 64 * 1024,
      readWindowSize: 512 * 1024,
      highWaterMark: 2 * 1024 * 1024,
      hashPipelineDepth: 4,
      iceCandidatePoolSize: 1,
      progressIntervalMs: 250,
    });
  });

  it("uses a conservative balanced profile when browser hints are unavailable", () => {
    expect(chooseTransferTuning()).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 1024 * 1024,
      highWaterMark: 4 * 1024 * 1024,
      hashPipelineDepth: 8,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 150,
    });
  });

  it("avoids source starvation on typical four-gigabyte phones", () => {
    expect(chooseTransferTuning(4, 8)).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 1024 * 1024,
      highWaterMark: 4 * 1024 * 1024,
      hashPipelineDepth: 8,
      iceCandidatePoolSize: 2,
      progressIntervalMs: 180,
    });
  });

  it("uses the fastest profile only when both memory and CPU are capable", () => {
    expect(chooseTransferTuning(8, 8)).toEqual({
      chunkSizeCap: 256 * 1024,
      readWindowSize: 2 * 1024 * 1024,
      highWaterMark: 8 * 1024 * 1024,
      hashPipelineDepth: 16,
      iceCandidatePoolSize: 4,
      progressIntervalMs: 120,
    });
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
