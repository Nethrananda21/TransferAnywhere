import { parseSignalData, type SignalData } from "@transfer/protocol";

const SIGNAL_PACKET_VERSION = 1;
const SIGNAL_HEADER_BYTES = 13;
const SIGNAL_IV_BYTES = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

type PairRole = "sender" | "receiver";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/u.test(value))
    throw new Error("Peer sent an invalid pairing key");
  const padded = value
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

class SignalCipher {
  private readonly noncePrefix = crypto.getRandomValues(new Uint8Array(4));
  private sendCounter = 0n;
  private remotePrefix: string | undefined;
  private receiveCounter = -1n;

  constructor(
    private readonly sendKey: CryptoKey,
    private readonly receiveKey: CryptoKey,
    private readonly sendContext: Uint8Array<ArrayBuffer>,
    private readonly receiveContext: Uint8Array<ArrayBuffer>,
  ) {}

  async encrypt(message: SignalData): Promise<string> {
    if (this.sendCounter === 0xffff_ffff_ffff_ffffn)
      throw new Error("Secure signaling nonce space exhausted");
    const iv = new Uint8Array(SIGNAL_IV_BYTES);
    iv.set(this.noncePrefix);
    new DataView(iv.buffer).setBigUint64(4, this.sendCounter++);
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: this.sendContext,
        tagLength: 128,
      },
      this.sendKey,
      encoder.encode(JSON.stringify(message)),
    );
    const packet = new Uint8Array(SIGNAL_HEADER_BYTES + ciphertext.byteLength);
    packet[0] = SIGNAL_PACKET_VERSION;
    packet.set(iv, 1);
    packet.set(new Uint8Array(ciphertext), SIGNAL_HEADER_BYTES);
    return toBase64Url(packet);
  }

  async decrypt(payload: string): Promise<SignalData> {
    const packet = fromBase64Url(payload);
    if (
      packet.byteLength < SIGNAL_HEADER_BYTES + 16 ||
      packet[0] !== SIGNAL_PACKET_VERSION
    )
      throw new Error("Peer sent an invalid secure signaling message");
    const iv = packet.slice(1, SIGNAL_HEADER_BYTES);
    const prefix = toBase64Url(iv.slice(0, 4));
    const counter = new DataView(
      iv.buffer,
      iv.byteOffset,
      iv.byteLength,
    ).getBigUint64(4);
    if (
      (this.remotePrefix !== undefined && this.remotePrefix !== prefix) ||
      counter <= this.receiveCounter
    )
      throw new Error("Peer replayed a secure signaling message");
    const plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: this.receiveContext,
        tagLength: 128,
      },
      this.receiveKey,
      packet.slice(SIGNAL_HEADER_BYTES),
    );
    const message = parseSignalData(JSON.parse(decoder.decode(plaintext)));
    this.remotePrefix = prefix;
    this.receiveCounter = counter;
    return message;
  }
}

export class PairingSession {
  constructor(readonly signals: SignalCipher) {}
}

export class PairingKeyAgreement {
  private constructor(
    private readonly privateKey: CryptoKey,
    private readonly encodedPublicKey: string,
  ) {}

  static async create(): Promise<PairingKeyAgreement> {
    const generated = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const [publicKey, privateJwk] = await Promise.all([
      crypto.subtle.exportKey("raw", generated.publicKey),
      crypto.subtle.exportKey("jwk", generated.privateKey),
    ]);
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      privateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"],
    );
    return new PairingKeyAgreement(
      privateKey,
      toBase64Url(new Uint8Array(publicKey)),
    );
  }

  publicKey(): string {
    return this.encodedPublicKey;
  }

  async securityCode(
    roomCode: string,
    peerPublicKey: string,
    role: PairRole,
  ): Promise<string> {
    const { sender, receiver } = orderedKeys(
      this.encodedPublicKey,
      peerPublicKey,
      role,
    );
    const digest = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        encoder.encode(
          `transfer-anywhere-pair-v2:${roomCode}:${sender}:${receiver}`,
        ),
      ),
    );
    const value =
      (BigInt(digest[0]!) << 32n) |
      (BigInt(digest[1]!) << 24n) |
      (BigInt(digest[2]!) << 16n) |
      (BigInt(digest[3]!) << 8n) |
      BigInt(digest[4]!);
    return (value % 1_000_000_000_000n)
      .toString()
      .padStart(12, "0")
      .match(/.{3}/gu)!
      .join(" ");
  }

  async establish(
    roomCode: string,
    peerPublicKey: string,
    role: PairRole,
  ): Promise<PairingSession> {
    const peerBytes = fromBase64Url(peerPublicKey);
    if (peerBytes.byteLength !== 65)
      throw new Error("Peer sent an invalid pairing key");
    const peer = await crypto.subtle.importKey(
      "raw",
      peerBytes,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    const sharedSecret = await crypto.subtle.deriveBits(
      { name: "ECDH", public: peer },
      this.privateKey,
      256,
    );
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      sharedSecret,
      "HKDF",
      false,
      ["deriveKey"],
    );
    const senderContext = encoder.encode(
      `transfer-anywhere-signal-v2:${roomCode}:sender-to-receiver`,
    );
    const receiverContext = encoder.encode(
      `transfer-anywhere-signal-v2:${roomCode}:receiver-to-sender`,
    );
    const [senderKey, receiverKey] = await Promise.all([
      deriveAesKey(keyMaterial, senderContext),
      deriveAesKey(keyMaterial, receiverContext),
    ]);
    const sender = role === "sender";
    return new PairingSession(
      new SignalCipher(
        sender ? senderKey : receiverKey,
        sender ? receiverKey : senderKey,
        sender ? senderContext : receiverContext,
        sender ? receiverContext : senderContext,
      ),
    );
  }
}

function orderedKeys(local: string, peer: string, role: PairRole) {
  return role === "sender"
    ? { sender: local, receiver: peer }
    : { sender: peer, receiver: local };
}

function deriveAesKey(
  keyMaterial: CryptoKey,
  context: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("transfer-anywhere-pair-v2"),
      info: context,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
