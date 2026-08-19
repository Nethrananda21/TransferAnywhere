import { z } from "zod";

export const ROOM_TTL_SECONDS = 10 * 60;
export const MAX_SIGNAL_BYTES = 96 * 1024;
export const MAX_CONTROL_BYTES = 64 * 1024;

const safeInteger = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const textEncoder = new TextEncoder();
const deviceName = z.string().trim().min(1).max(48);
const roomCode = z.string().regex(/^\d{6}$/u);
const token = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/u);
export const pairingPublicKeySchema = z.string().regex(/^[A-Za-z0-9_-]{87}$/u);
const encryptedSignal = z
  .string()
  .min(32)
  .max(MAX_SIGNAL_BYTES - 128);

const pauseStateSchema = z
  .object({
    type: z.literal("pause-state"),
    paused: z.boolean(),
    reason: z.enum(["user", "background"]).optional(),
    // Optional on the DataChannel for rolling-deploy compatibility. Current
    // clients always include it, including on the encrypted urgent path.
    revision: safeInteger.optional(),
  })
  .strict();

const cancelTransferSchema = z
  .object({ type: z.literal("cancel"), reason: z.string().min(1).max(256) })
  .strict();

const urgentTransferControlSchema = z.discriminatedUnion("type", [
  pauseStateSchema,
  cancelTransferSchema,
]);

export const signalDataSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("description"),
      generation: z.number().int().min(0).max(10_000).optional(),
      lane: z.number().int().min(0).max(1).optional(),
      reset: z.boolean().optional(),
      icePolicy: z.enum(["direct", "relay"]).optional(),
      description: z
        .object({
          type: z.enum(["offer", "answer", "pranswer", "rollback"]),
          sdp: z
            .string()
            .max(64 * 1024)
            .optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("candidate"),
      generation: z.number().int().min(0).max(10_000).optional(),
      lane: z.number().int().min(0).max(1).optional(),
      candidate: z
        .object({
          candidate: z.string().max(8 * 1024),
          sdpMid: z.string().max(128).nullable().optional(),
          sdpMLineIndex: z
            .number()
            .int()
            .min(0)
            .max(65_535)
            .nullable()
            .optional(),
          usernameFragment: z.string().max(256).nullable().optional(),
        })
        .strict()
        .nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("transfer-control"),
      transferId: z.string().uuid(),
      control: urgentTransferControlSchema,
    })
    .strict(),
]);

export type SignalData = z.infer<typeof signalDataSchema>;

export const clientMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("create-room"),
      deviceName,
      publicKey: pairingPublicKeySchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("join-room"),
      code: roomCode,
      deviceName,
      publicKey: pairingPublicKeySchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("approve-join"),
      requestId: token,
      approved: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("resume"), sessionToken: token }).strict(),
  z.object({ type: z.literal("signal"), payload: encryptedSignal }).strict(),
  z.object({ type: z.literal("leave") }).strict(),
  z.object({ type: z.literal("request-recovery") }).strict(),
  z.object({ type: z.literal("relay-choice"), approved: z.boolean() }).strict(),
  z.object({ type: z.literal("relay-ready") }).strict(),
  z.object({ type: z.literal("ping"), at: safeInteger }).strict(),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

const iceServerSchema = z
  .object({
    urls: z.union([
      z.string().min(1).max(2048),
      z.array(z.string().min(1).max(2048)).min(1).max(16),
    ]),
    username: z.string().max(512).optional(),
    credential: z.string().max(512).optional(),
  })
  .strict();

export type IceServerConfig = z.infer<typeof iceServerSchema>;

const iceAccessSchema = z
  .object({
    policy: z.enum(["direct", "relay"]),
    iceServers: z.array(iceServerSchema).max(16),
    expiresAt: safeInteger,
    reconnectGraceSeconds: z.number().int().min(15).max(600),
    relayAvailable: z.boolean().optional(),
  })
  .strict();

export type IceAccess = z.infer<typeof iceAccessSchema>;

export const serverMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("room-created"),
      code: roomCode,
      sessionToken: token,
      expiresAt: safeInteger,
    })
    .strict(),
  z
    .object({
      type: z.literal("join-pending"),
      requestId: token,
      sessionToken: token,
      senderPublicKey: pairingPublicKeySchema,
      expiresAt: safeInteger,
    })
    .strict(),
  z
    .object({
      type: z.literal("join-request"),
      requestId: token,
      deviceName,
      receiverPublicKey: pairingPublicKeySchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("peer-approved"),
      role: z.enum(["sender", "receiver"]),
      peerName: deviceName,
      peerPublicKey: pairingPublicKeySchema,
      ice: iceAccessSchema,
    })
    .strict(),
  z
    .object({ type: z.literal("join-rejected"), reason: z.string().max(512) })
    .strict(),
  z
    .object({
      type: z.literal("resumed"),
      role: z.enum(["sender", "receiver"]),
      sessionToken: token,
      peerConnected: z.boolean(),
      peerName: deviceName.optional(),
      peerPublicKey: pairingPublicKeySchema.optional(),
      ice: iceAccessSchema.optional(),
    })
    .strict(),
  z.object({ type: z.literal("peer-online") }).strict(),
  z.object({ type: z.literal("recovery-requested") }).strict(),
  z
    .object({
      type: z.literal("relay-requested"),
      peerName: deviceName,
    })
    .strict(),
  z
    .object({
      type: z.literal("relay-preparing"),
      ice: iceAccessSchema,
    })
    .strict(),
  z.object({ type: z.literal("relay-switch") }).strict(),
  z.object({ type: z.literal("relay-declined") }).strict(),
  z.object({ type: z.literal("signal"), payload: encryptedSignal }).strict(),
  z
    .object({ type: z.literal("peer-left"), reason: z.string().max(512) })
    .strict(),
  z
    .object({
      type: z.literal("error"),
      code: z.string().regex(/^[A-Z0-9_]{1,64}$/u),
      message: z.string().max(512),
    })
    .strict(),
  z.object({ type: z.literal("pong"), at: safeInteger }).strict(),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;

const transferFileSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1).max(255),
    relativePath: z
      .string()
      .min(1)
      .max(1024)
      .refine((path) => {
        const segments = path.split("/");
        return (
          !path.startsWith("/") &&
          !path.endsWith("/") &&
          !path.includes("\\") &&
          segments.every(
            (segment) =>
              Boolean(segment) &&
              segment !== "." &&
              segment !== ".." &&
              segment.length <= 255,
          )
        );
      }, "Invalid relative file path")
      .optional(),
    size: safeInteger,
    type: z.string().max(255),
    lastModified: safeInteger,
  })
  .strict()
  .refine(
    (file) =>
      !file.relativePath || file.relativePath.split("/").at(-1) === file.name,
    "Relative path must end with the file name",
  );

export type TransferFile = z.infer<typeof transferFileSchema>;

const transferManifestSchema = z
  .object({
    transferId: z.string().uuid(),
    files: z.array(transferFileSchema).min(1).max(100),
    totalBytes: safeInteger,
  })
  .strict()
  .superRefine((manifest, context) => {
    const ids = new Set<string>();
    let totalBytes = 0;
    for (const file of manifest.files) {
      if (ids.has(file.id)) {
        context.addIssue({
          code: "custom",
          message: "File identifiers must be unique",
          path: ["files"],
        });
        return;
      }
      ids.add(file.id);
      totalBytes += file.size;
      if (!Number.isSafeInteger(totalBytes)) {
        context.addIssue({
          code: "custom",
          message: "Transfer size is outside the supported range",
          path: ["totalBytes"],
        });
        return;
      }
    }
    if (totalBytes !== manifest.totalBytes)
      context.addIssue({
        code: "custom",
        message: "Transfer total does not match its files",
        path: ["totalBytes"],
      });
  });

export type TransferManifest = z.infer<typeof transferManifestSchema>;

const offsetsSchema = z
  .record(z.string().uuid(), safeInteger)
  .refine((value) => Object.keys(value).length <= 100, "Too many file offsets");

export const transferControlSchema = z.discriminatedUnion("type", [
  z
    .object({ type: z.literal("manifest"), manifest: transferManifestSchema })
    .strict(),
  z
    .object({
      type: z.literal("ready"),
      transferId: z.string().uuid(),
      offsets: offsetsSchema,
      verifiedFileIds: z.array(z.string().uuid()).max(100).optional(),
      // Optional so an upgraded sender still accepts a ready message from an
      // already-open receiver. New receivers advertise how much uncommitted
      // payload they can safely absorb before the sender waits for progress.
      receiveWindowBytes: z
        .number()
        .int()
        .min(256 * 1024)
        .max(16 * 1024 * 1024)
        .optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("file-start"),
      fileId: z.string().uuid(),
      offset: safeInteger,
    })
    .strict(),
  z
    .object({
      type: z.literal("file-ready"),
      fileId: z.string().uuid(),
      offset: safeInteger,
    })
    .strict(),
  z
    .object({
      type: z.literal("file-complete"),
      fileId: z.string().uuid(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    })
    .strict(),
  z
    .object({ type: z.literal("file-verified"), fileId: z.string().uuid() })
    .strict(),
  z
    .object({
      type: z.literal("file-failed"),
      fileId: z.string().uuid(),
      reason: z.string().min(1).max(256),
    })
    .strict(),
  z
    .object({
      type: z.literal("progress-ack"),
      fileId: z.string().uuid(),
      offset: safeInteger,
    })
    .strict(),
  pauseStateSchema,
  z.object({ type: z.literal("peer-ping"), at: safeInteger }).strict(),
  z.object({ type: z.literal("peer-pong"), at: safeInteger }).strict(),
  z
    .object({
      type: z.literal("transfer-complete"),
      transferId: z.string().uuid(),
    })
    .strict(),
  cancelTransferSchema,
]);

export type TransferControlMessage = z.infer<typeof transferControlSchema>;

export const encodeMessage = (
  message: ClientMessage | ServerMessage | TransferControlMessage,
) => JSON.stringify(message);

function parseJson(input: string, maximumBytes: number): unknown {
  if (textEncoder.encode(input).byteLength > maximumBytes)
    throw new Error("Message is too large");
  return JSON.parse(input) as unknown;
}

export function parseClientMessage(input: string): ClientMessage {
  return clientMessageSchema.parse(parseJson(input, MAX_SIGNAL_BYTES));
}

export function parseServerMessage(input: string): ServerMessage {
  return serverMessageSchema.parse(parseJson(input, MAX_SIGNAL_BYTES));
}

export function parseSignalData(input: unknown): SignalData {
  return signalDataSchema.parse(input);
}

export function parseTransferControl(input: string): TransferControlMessage {
  return transferControlSchema.parse(parseJson(input, MAX_CONTROL_BYTES));
}
