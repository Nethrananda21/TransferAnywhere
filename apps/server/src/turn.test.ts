import { describe, expect, it } from "vitest";
import { createDirectIceServers, createRelayIceServers } from "./turn.js";

describe("ICE configuration", () => {
  it("keeps TURN credentials out of the direct configuration", () => {
    const result = createDirectIceServers(1_700_000_000_000);
    expect(result.iceServers.length).toBeGreaterThan(0);
    expect(result.expiresAt).toBeGreaterThan(1_700_000_000_000);
    expect(result.iceServers.every((server) => !server.credential)).toBe(true);
  });

  it("returns no relay server when TURN is not configured", () => {
    expect(createRelayIceServers().iceServers).toEqual([]);
  });
});
