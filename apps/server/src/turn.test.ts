import { describe, expect, it } from 'vitest';
import { createIceServers } from './turn.js';

describe('ICE configuration', () => {
  it('returns at least the configured STUN server', () => {
    const result = createIceServers(1_700_000_000_000);
    expect(result.iceServers.length).toBeGreaterThan(0);
    expect(result.expiresAt).toBeGreaterThan(1_700_000_000_000);
  });
});
