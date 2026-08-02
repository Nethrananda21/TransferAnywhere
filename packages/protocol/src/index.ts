import { z } from "zod";

export const ROOM_TTL_SECONDS = 10 * 60;
export const MAX_SIGNAL_BYTES = 96 * 1024;

const deviceName = z.string().trim().min(1).max(48);
const roomCode = z.string().regex(/^\d{6}$/);
const token = z.string().min(32).max(128);

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create-room"), deviceName }),
  z.object({ type: z.literal("join-room"), code: roomCode, deviceName }),
  z.object({
    type: z.literal("approve-join"),
    requestId: token,
    approved: z.boolean(),
  }),
  z.object({ type: z.literal("resume"), sessionToken: token }),
  z.object({
    type: z.literal("signal"),
    data: z.union([
      z.object({
        kind: z.literal("description"),
        generation: z.number().int().min(0).max(10_000).optional(),
        reset: z.boolean().optional(),
        description: z.object({
          type: z.enum(["offer", "answer", "pranswer", "rollback"]),
          sdp: z
            .string()
            .max(64 * 1024)
            .optional(),
        }),
      }),
      z.object({
        kind: z.literal("candidate"),
        generation: z.number().int().min(0).max(10_000).optional(),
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
          .nullable(),
      }),
    ]),
  }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("request-recovery") }),
  z.object({ type: z.literal("ping"), at: z.number() }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type IceServerConfig = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type ServerMessage =
  | {
      type: "room-created";
      code: string;
      sessionToken: string;
      expiresAt: number;
    }
  | {
      type: "join-pending";
      requestId: string;
      sessionToken: string;
      phrase: string;
      expiresAt: number;
    }
  | {
      type: "join-request";
      requestId: string;
      deviceName: string;
      phrase: string;
    }
  | { type: "peer-approved"; role: "sender" | "receiver"; peerName: string }
  | { type: "join-rejected"; reason: string }
  | { type: "resumed"; role: "sender" | "receiver"; peerConnected: boolean }
  | { type: "peer-online" }
  | { type: "recovery-requested" }
  | { type: "signal"; data: Extract<ClientMessage, { type: "signal" }>["data"] }
  | { type: "peer-left"; reason: string }
  | { type: "error"; code: string; message: string }
  | { type: "pong"; at: number };

export type TransferFile = {
  id: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
};

export type TransferManifest = {
  transferId: string;
  files: TransferFile[];
  totalBytes: number;
};

export type TransferControlMessage =
  | { type: "manifest"; manifest: TransferManifest }
  | {
      type: "ready";
      transferId: string;
      offsets: Record<string, number>;
      verifiedFileIds?: string[];
    }
  | { type: "file-start"; fileId: string; offset: number }
  | { type: "file-ready"; fileId: string; offset: number }
  | { type: "file-complete"; fileId: string; sha256: string }
  | { type: "file-verified"; fileId: string }
  | { type: "file-failed"; fileId: string; reason: string }
  | { type: "progress-ack"; fileId: string; offset: number }
  | { type: "pause-state"; paused: boolean; reason?: "user" | "background" }
  | { type: "peer-ping"; at: number }
  | { type: "peer-pong"; at: number }
  | { type: "transfer-complete"; transferId: string }
  | { type: "cancel"; reason: string };

export const encodeMessage = (
  message: ClientMessage | ServerMessage | TransferControlMessage,
) => JSON.stringify(message);

export function parseClientMessage(input: string): ClientMessage {
  return clientMessageSchema.parse(JSON.parse(input) as unknown);
}

export function parseServerMessage(input: string): ServerMessage {
  return JSON.parse(input) as ServerMessage;
}

export function parseTransferControl(input: string): TransferControlMessage {
  return JSON.parse(input) as TransferControlMessage;
}
