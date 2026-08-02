import { createHmac, randomBytes } from 'node:crypto';
import type { IceServerConfig } from '@transfer/protocol';
import { config } from './config.js';

export function createIceServers(now = Date.now()): { iceServers: IceServerConfig[]; expiresAt: number } {
  const expiresAt = Math.floor(now / 1000) + 60 * 60;
  const iceServers: IceServerConfig[] = [];

  if (config.stunUrls.length > 0) {
    iceServers.push({ urls: config.stunUrls });
  }

  if (config.turnUrls.length > 0 && config.TURN_SECRET) {
    const username = `${expiresAt}:${randomBytes(8).toString('hex')}`;
    const credential = createHmac('sha1', config.TURN_SECRET).update(username).digest('base64');
    iceServers.push({ urls: config.turnUrls, username, credential });
  }

  return { iceServers, expiresAt: expiresAt * 1000 };
}
