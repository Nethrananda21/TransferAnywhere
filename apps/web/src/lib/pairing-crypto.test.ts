import { describe, expect, it } from "vitest";
import { PairingKeyAgreement } from "./pairing-crypto.js";

describe("authenticated pairing encryption", () => {
  it("binds the human security code and signaling keys to both peers", async () => {
    const sender = await PairingKeyAgreement.create();
    const receiver = await PairingKeyAgreement.create();
    const [senderCode, receiverCode] = await Promise.all([
      sender.securityCode("654321", receiver.publicKey(), "sender"),
      receiver.securityCode("654321", sender.publicKey(), "receiver"),
    ]);
    expect(senderCode).toBe(receiverCode);
    expect(senderCode).toMatch(/^\d{3} \d{3} \d{3} \d{3}$/u);

    const senderSession = await sender.establish(
      "654321",
      receiver.publicKey(),
      "sender",
    );
    const receiverSession = await receiver.establish(
      "654321",
      sender.publicKey(),
      "receiver",
    );
    const payload = await senderSession.signals.encrypt({
      kind: "candidate",
      generation: 0,
      candidate: null,
    });
    await expect(receiverSession.signals.decrypt(payload)).resolves.toEqual({
      kind: "candidate",
      generation: 0,
      candidate: null,
    });
    await expect(receiverSession.signals.decrypt(payload)).rejects.toThrow(
      "replayed",
    );
  });
});
