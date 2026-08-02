import { describe, expect, it } from "vitest";
import { parseClientMessage } from "./index.js";

describe("client protocol", () => {
  it("accepts a valid room join", () => {
    expect(
      parseClientMessage(
        '{"type":"join-room","code":"123456","deviceName":"Pixel"}',
      ),
    ).toEqual({
      type: "join-room",
      code: "123456",
      deviceName: "Pixel",
    });
  });

  it("rejects malformed room codes", () => {
    expect(() =>
      parseClientMessage(
        '{"type":"join-room","code":"123","deviceName":"Pixel"}',
      ),
    ).toThrow();
  });

  it("accepts a generation-tagged reset offer for channel recovery", () => {
    expect(
      parseClientMessage(
        JSON.stringify({
          type: "signal",
          data: {
            kind: "description",
            generation: 3,
            reset: true,
            description: { type: "offer", sdp: "v=0" },
          },
        }),
      ),
    ).toMatchObject({
      type: "signal",
      data: { kind: "description", generation: 3, reset: true },
    });
  });

  it("accepts a receiver recovery request", () => {
    expect(parseClientMessage('{"type":"request-recovery"}')).toEqual({
      type: "request-recovery",
    });
  });
});
