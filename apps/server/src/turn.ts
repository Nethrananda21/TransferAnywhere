import { createHmac, randomBytes } from "node:crypto";
import type { IceServerConfig } from "@transfer/protocol";
import { config } from "./config.js";

type IceConfiguration = {
  iceServers: IceServerConfig[];
  expiresAt: number;
};

function expiresAt(now: number): number {
  return (Math.floor(now / 1000) + 60 * 60) * 1_000;
}

export function createDirectIceServers(now = Date.now()): IceConfiguration {
  return {
    iceServers: config.stunUrls.length > 0 ? [{ urls: config.stunUrls }] : [],
    expiresAt: expiresAt(now),
  };
}

export function createRelayIceServers(now = Date.now()): IceConfiguration {
  if (
    !config.TURN_ENABLED ||
    config.turnUrls.length === 0 ||
    !config.TURN_SECRET
  )
    return { iceServers: [], expiresAt: expiresAt(now) };

  const expirySeconds = Math.floor(now / 1000) + 60 * 60;
  const username = `${expirySeconds}:${randomBytes(8).toString("hex")}`;
  const credential = createHmac("sha1", config.TURN_SECRET)
    .update(username)
    .digest("base64");

  return {
    iceServers: [{ urls: config.turnUrls, username, credential }],
    expiresAt: expirySeconds * 1_000,
  };
}
