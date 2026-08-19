# AllFileGo

AllFileGo transfers files directly between browsers on local networks and across the internet, without accounts or cloud storage. The repository and container names retain the original Transfer Anywhere project identifier.

A sender selects files or a folder, shares a QR code, link, or six-digit room code, and approves the receiver. File bytes then travel directly between the browsers through a reliable WebRTC DataChannel, including over the public internet when ICE can establish a peer-to-peer path. The signaling application handles coordination and short-lived room state only; it never receives file contents. TURN relay access is currently disabled end-to-end.

## Product behavior

- No account or login.
- Six-digit room code plus explicit sender approval.
- A 12-digit security code derived from both browsers' ephemeral keys.
- Direct-only WebRTC on local and different networks; TURN credentials are never issued.
- SHA-256 verification before a received file is finalized.
- Bounded memory, read-ahead, storage backpressure, and DataChannel backpressure.
- Pause, resume, stop, and bounded recovery after a network change.
- Automatic same-origin HTTPS long-poll signaling fallback when a restrictive network or proxy blocks WebSocket upgrades.
- Partial files are discarded and never exposed as completed downloads.
- Folder transfers preserve their directory tree without ZIP generation.
- Portable Docker Compose deployment with Caddy and Redis; coturn is retained only in a disabled optional profile.

## Transfer flow

1. The sender selects up to 100 files or recursively selects a folder.
2. The signaling server creates a short-lived room and returns a six-digit code.
3. The share link stores the room code and sender public key in the URL fragment, which is not sent in the HTTP request.
4. The receiver requests access and creates its own ephemeral P-256 key pair.
5. The sender compares the displayed security code and explicitly approves or denies the request.
6. Both browsers derive role-bound signaling keys and exchange encrypted WebRTC descriptions and ICE candidates.
7. WebRTC gathers host and STUN server-reflexive candidates and establishes a direct route without receiving TURN credentials.
8. If the selected path fails or makes no receiver-confirmed progress, the browsers perform a bounded direct ICE restart or replace the stalled peer connection and resume from the last committed offset.
9. The sender reads each file in bounded prefetched windows and sends framed chunks with `bufferedAmount` backpressure.
10. The receiver writes chunks to origin-private staging while a worker calculates SHA-256.
11. Only after the declared size and SHA-256 both match is the file copied to a chosen folder or exposed to the browser as a completed download.

## Architecture

```text
Sender browser                         Receiver browser
  React UI                               React UI
  P-256 secure signaling                 P-256 secure signaling
  bounded file reader                    transactional receive sink
  SHA-256 worker                         SHA-256 worker
          \                              /
           +-- reliable WebRTC DataChannel --+
                  direct LAN / internet

                  encrypted signaling
                           |
                 Fastify WebSocket replicas
                           |
                         Redis

HTTPS entry point: Caddy
```

WebSocket is the preferred signaling transport. If its upgrade is blocked, the browser automatically uses bounded same-origin HTTPS polling and POST requests. Fallback polls are held for no more than four seconds so institutional proxies with short tunnel/request limits can pass them. Caddy hashes a random per-tab header to keep those requests on one application replica. This fallback carries only the same encrypted signaling envelopes; file contents remain on WebRTC DataChannels.

### Runtime components

| Component                | Responsibility                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| Astro + React web client | Static indexable pages plus an isolated React transfer console and WebRTC engine.                        |
| WebRTC DataChannels      | Reliable ordered control plus reliable unordered, offset-framed file payload transport.                  |
| Fastify signaling server | Room lifecycle, sender approval, encrypted signaling envelopes, and reconnect routing.                   |
| Redis                    | Expiring room/session state, distributed room locks, rate counters, and cross-replica Pub/Sub.           |
| coturn                   | Disabled optional Compose profile; it is not started and credentials are not issued in direct-only mode. |
| Caddy                    | HTTPS, HTTP/3, compression, and load balancing across application replicas.                              |

### Search and public-page architecture

Astro generates the homepage fallback, product pages, security and privacy pages, `robots.txt`, and the sitemap as static HTML. The React application hydrates only the transfer console, so pairing and WebRTC behavior remain isolated from search-facing content. The production server:

- serves only published static routes with `200` responses;
- returns a real HTML `404` for unknown paths;
- serves valid `/receive/<six-digit-code>` paths with `X-Robots-Tag: noindex`, `Cache-Control: no-store`, and `Referrer-Policy: no-referrer`;
- computes CSP hashes from the exact generated inline hydration scripts and styles at startup; and
- builds canonical URLs and sitemaps from `PUBLIC_URL`, so preview and production origins cannot accidentally canonicalize to each other.

### Public pages

AllFileGo publishes the following browser-facing pages. The homepage and eleven content pages are indexable and included in the sitemap. Receive sessions and error pages are deliberately excluded from search indexing.

| Route                               | Search status | Purpose                                                                                                      |
| ----------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `/`                                 | Indexable     | Provides the send-and-receive console and introduces direct browser-to-browser transfer.                     |
| `/browser-to-browser-file-transfer` | Indexable     | Explains live browser pairing, sender approval, direct transfer, and when a stored link is a better choice.  |
| `/file-transfer-comparison`         | Indexable     | Compares direct, temporary-link, cloud-drive, and app-based transfer by path, limits, privacy, and recovery.  |
| `/local-file-transfer`              | Indexable     | Covers transfers on the same Wi-Fi, LAN, or hotspot and explains route labels and local-speed constraints.   |
| `/send-large-files`                 | Indexable     | Describes bounded-memory streaming, storage requirements, pause and recovery, and transactional completion.  |
| `/file-transfer-without-cloud`      | Indexable     | Defines the boundary between short-lived signaling metadata and file contents that remain between devices.  |
| `/browser-compatibility`            | Indexable     | Documents major-browser support and the platform limits around folders, destinations, storage, and tabs.     |
| `/how-it-works`                     | Indexable     | Walks through room creation, pairing verification, direct-route negotiation, transfer, and recovery.         |
| `/security`                         | Indexable     | Explains room-code limits, sender approval, security-code comparison, encrypted signaling, and verification. |
| `/privacy`                          | Indexable     | States what operational metadata the service processes and what file data never reaches its servers.        |
| `/about`                            | Indexable     | Describes the product's purpose, priorities, evidence standard, and situations where another tool fits.      |
| `/terms`                            | Indexable     | Defines permitted use, prohibited activity, user responsibilities, availability, and file-handling terms.   |
| `/receive/<six-digit-code>`         | `noindex`     | Opens a short-lived receiver session without exposing room details to search engines or shared-page metadata. |
| Unknown paths                       | Not indexable | Return a real HTML `404` page that directs visitors back to the transfer tool or published information.       |

The WebRTC channels have separate roles:

- `control-v1` carries manifests, readiness, pause state, committed offsets, integrity results, heartbeats, and cancellation.
- Pause, resume, and stop are also sent as small end-to-end-encrypted signaling controls. Monotonic revisions make duplicate delivery idempotent and keep these user commands responsive when the SCTP association is busy with payload data.
- `transfer-v3` carries framed binary chunks. Each frame contains a magic value, file index, byte offset, and payload length.

Control remains reliable and ordered. Payload lanes are reliable and unordered, so one retransmitted Wi-Fi fragment does not prevent complete later messages from reaching the receiver. The receiver holds out-of-order frames only inside its advertised 2 to 8 MiB credit window, then writes and hashes them strictly by byte offset. Capable senders use two direct peer connections, which provide independent SCTP congestion windows; constrained and low-end devices stay on one. The total application queue is divided between lanes instead of multiplied. Opening extra DataChannels on one peer connection would not provide this benefit because they share one SCTP association and congestion window.

## Route labels

| Label                                      | Meaning                                                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `Local network (file data stays local)`    | The selected remote candidate has a private, link-local, or mDNS address. File bytes stay on the local/private path.    |
| `Direct connection - internet may be used` | The browsers connected without TURN, but browser stats do not prove whether the route is local or crosses the internet. |
| `Internet relay - data usage applies`      | Legacy label retained for compatibility; this route is unavailable while TURN is disabled.                              |
| `Checking file route`                      | The selected candidate pair is not available in browser statistics yet.                                                 |

## Reliability and performance

### Bounded transfer pipeline

- Device hints choose bounded 1 to 8 MiB application send queues; browsers without usable hints use a conservative 2 MiB profile.
- File I/O stays batched in MiB-sized windows, while each DataChannel frame is capped at 64 KiB including its protocol header. This limits fragmentation and bounds out-of-order reassembly across WebKit and Chromium without starving the connection.
- `FileWindowReader` keeps only the current bounded window and one prefetched window.
- Sender hashing overlaps transfer windows and keeps compact resumable SHA-256 checkpoints.
- Receiver storage writes and batched worker hashing run in parallel.
- Progress is receiver-confirmed, so sender and receiver report the same committed byte count.
- UI updates are rate-limited, and unchanged file lists are memoized for low-end devices.
- Device profiles bound read-ahead, aggregate DataChannel queues, hash batches, ICE pooling, lane count, and progress frequency. Receiver-committed windows range from 2 to 8 MiB: large enough to avoid an artificial high-RTT ceiling while still bounding queued frames on low-end devices.
- When browser privacy controls hide LAN candidate addresses, a low measured WebRTC RTT may raise bounded queue and chunk caps without changing the displayed privacy route. Safari devices that omit `deviceMemory` use CPU capability as a fallback while retaining moderate read and hash buffers.

`bufferedAmount` is application backpressure, not a TCP-style network receive window. WebRTC's SCTP and ICE stack owns congestion control and retransmission. Increasing the page queue without bounds consumes memory and does not guarantee more throughput.

### Transactional receiving

All incoming files are staged in origin-private storage. At offset zero the receiver reserves the declared file size before transfer begins, so insufficient browser quota fails early instead of near completion. A file is finalized only after:

1. exactly the declared number of bytes arrived;
2. the receiver's streaming SHA-256 matches the sender's digest; and
3. the destination write closes successfully.

Stopping, integrity failure, storage failure, or session cancellation aborts open streams and removes incomplete staging. Browser Downloads may still require enough origin-private quota for the entire transfer because browsers do not provide a portable atomic "publish only after verification" API. Choosing a writable destination folder does not weaken this rule; staging remains private until verification.

### Pause and recovery

- Pause gates both sender enqueueing and receiver commit work. Bytes already handed to the browser transport remain bounded and are committed only after resume. Stop cancels locally first, notifies the peer over both authenticated control paths, aborts transactional receiving, and ends the signaling room so recovery cannot restart an intentionally cancelled transfer.
- When a page is backgrounded, the transfer is held because mobile browsers can suspend storage, workers, and timers unpredictably.
- A Screen Wake Lock is requested where supported.
- Network changes trigger ICE restart first and a complete peer-connection replacement when channels are no longer usable.
- Receiver-confirmed offsets allow the sender to resume without duplicating destination bytes.
- Hash checkpoints avoid re-hashing the entire already-sent prefix during normal in-page recovery.

## Repository layout

```text
apps/
  server/                 Fastify signaling and room coordination
  web/                    Astro static pages, React transfer console, and transfer engine
packages/
  protocol/               Shared validated signaling and transfer schemas
deploy/
  Caddyfile               HTTPS and application load balancing
  AWS_DEPLOYMENT.md       Current AWS deployment notes
tests/
  fixtures/               Small manual-transfer fixtures
Dockerfile                Reproducible build and non-root runtime image
docker-compose.yml        Application, Redis, Caddy, and coturn stack
SECURITY.md               Reporting and security boundaries
```

## Local development

Requirements:

- Node.js 22.12 or newer
- pnpm 11
- Redis, or `REDIS_URL=memory://` for local-only development

```powershell
corepack enable
pnpm install
$env:REDIS_URL = "memory://"
pnpm dev
```

Open `http://localhost:5173`. Astro's development server proxies `/ws` and `/api` to the signaling server on port 3000.

Useful commands:

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm verify
```

`pnpm verify` runs lint, strict TypeScript checks, all tests, and production builds.

## Docker deployment

1. Copy the environment template.

   ```bash
   cp .env.example .env
   ```

2. Set the public domain. Keep `TURN_ENABLED=false`.

3. Open the required firewall ports.

   | Protocol | Ports   | Purpose                     |
   | -------- | ------- | --------------------------- |
   | TCP      | 80, 443 | HTTP redirect and HTTPS/WSS |
   | UDP      | 443     | HTTP/3, optional            |

4. Start the stack.

   ```bash
   docker compose up -d --build
   docker compose ps
   curl https://your-domain.example/api/health
   ```

Application containers run as non-root users with read-only filesystems. Redis uses AOF persistence, one-second fsync, and `noeviction` so live room state is not silently discarded. File contents are never written to any server volume.

## Environment variables

| Variable                       | Required             | Default                  | Purpose                                                           |
| ------------------------------ | -------------------- | ------------------------ | ----------------------------------------------------------------- |
| `DOMAIN`                       | Production           | None                     | Public hostname used by Caddy and coturn realm.                   |
| `PUBLIC_URL`                   | Production           | `http://localhost:5173`  | Canonical browser origin; HTTPS is mandatory in production.       |
| `ALLOWED_ORIGINS`              | Production           | Localhost origins        | Exact comma-separated origins allowed to open signaling sockets.  |
| `REDIS_URL`                    | Production           | `redis://127.0.0.1:6379` | Shared coordination store. `memory://` is rejected in production. |
| `STUN_URLS`                    | No                   | Google public STUN       | Comma-separated STUN URLs.                                        |
| `TURN_ENABLED`                 | No                   | `false`                  | Server-side relay credential and route gate.                      |
| `TURN_URLS`                    | Public NAT fallback  | Empty                    | Comma-separated coturn URLs.                                      |
| `TURN_SECRET`                  | When TURN is enabled | None                     | Shared coturn REST credential secret, at least 32 characters.     |
| `TURN_EXTERNAL_IP`             | Public TURN          | None                     | Public IPv4 address advertised by coturn.                         |
| `TURN_MIN_PORT`                | No                   | `49160`                  | First UDP allocation port.                                        |
| `TURN_MAX_PORT`                | No                   | `49599`                  | Last UDP allocation port.                                         |
| `ROOM_TTL_SECONDS`             | No                   | `600`                    | Active room lifetime, refreshed while paired peers are active.    |
| `PEER_RECONNECT_GRACE_SECONDS` | No                   | `120`                    | Time allowed for signaling and WebRTC recovery.                   |
| `PENDING_APPROVAL_SECONDS`     | No                   | `60`                     | Receiver approval deadline.                                       |
| `JOIN_ATTEMPTS_PER_MINUTE`     | No                   | `20`                     | Per-IP and per-room join-attempt limit.                           |
| `CREATE_ATTEMPTS_PER_MINUTE`   | No                   | `10`                     | Per-IP room-creation limit.                                       |
| `WS_MESSAGES_PER_MINUTE`       | No                   | `240`                    | Signaling messages allowed per socket.                            |
| `WS_CONNECTIONS_PER_IP`        | No                   | `256`                    | Concurrent signaling sockets per source network on one replica.   |
| `WS_MAX_CONNECTIONS`           | No                   | `20000`                  | Concurrent signaling sockets on one application replica.          |
| `REDIS_MAXMEMORY`              | No                   | `256mb`                  | Redis memory limit.                                               |
| `LOG_LEVEL`                    | No                   | `info`                   | Fastify log level.                                                |

Never commit `.env`, TURN secrets, session tokens, or production connection strings.

## Security model

- The six-digit code locates a room; it is not treated as a secret.
- Sender approval prevents a code guess from silently joining a room.
- The share-link fragment binds QR/link pairing to the sender's ephemeral public key.
- Both screens display the same 12-digit security code derived from the room and ordered public keys.
- P-256 ECDH plus HKDF-SHA-256 derives separate direction-bound AES-256-GCM signaling keys.
- Signaling nonces are monotonic; replayed or reordered encrypted envelopes are rejected.
- Protocol messages are strict Zod discriminated unions with byte, count, and string limits.
- Room/session tokens are random 256-bit values, rotated on resume, and never placed in a URL.
- ICE configuration is filtered to STUN-only at both the signaling server and browser boundary.
- Relay-choice requests are rejected while `TURN_ENABLED=false`, and the default Compose stack does not start coturn.
- Direct DataChannels use WebRTC DTLS/SCTP encryption.
- File names and relative paths are validated, traversal is rejected, and platform-reserved names are sanitized.
- Origin checks, connection limits, message rate limits, bounded queues, and expiring Redis keys reduce abuse impact.

The HTTPS origin, browser, operating system, extensions, and the user's security-code comparison remain part of the trusted computing base. The service observes necessary connection metadata such as IP addresses, device labels, room timing, and encrypted transport sizes; it does not provide anonymity.

See [SECURITY.md](SECURITY.md) for responsible disclosure and operational requirements.

## Scaling

Local direct transfers do not consume server payload bandwidth. Each active pair still uses two signaling WebSockets and short-lived Redis state.

For production growth:

- Run multiple stateless application replicas behind Caddy or a managed load balancer.
- Share one highly available Redis deployment; no WebSocket stickiness is required because routing uses Redis Pub/Sub.
- Keep Redis private, monitor memory, latency, Pub/Sub delivery, lock contention, and `noeviction` write failures.
- Apply infrastructure-level bandwidth quotas, DDoS protection, health checks, structured alerts, and secret rotation.
- Do not expose application or Redis container ports directly to the internet.

The included single-host Compose stack runs two application replicas by default. It is portable and suitable for an MVP, but one host and one Redis instance are not multi-region high availability.

## Browser and network limitations

- WebRTC needs a secure context outside localhost.
- `deviceMemory`, Wake Lock, directory selection, and candidate addresses are browser-dependent hints or capabilities.
- iOS and Android may suspend background pages despite active network activity.
- Folder receiving requires the File System Access directory picker available in current Chromium browsers.
- Browser Downloads require sufficient origin-private staging quota to guarantee that partial files are never exposed.
- A phone's storage provider, SD card, cloud-backed file, hotspot radio, battery saver, VPN, or institutional firewall can be the throughput bottleneck.
- Speed-test Mbps must be divided by eight for the theoretical MB/s ceiling, before protocol overhead. On different networks, the slower sender upload, receiver download, direct-path packet loss, RTT, NAT, and Wi-Fi uplink determine throughput.
- Direct-only mode cannot connect two peers when symmetric NAT or firewall policy prevents every host/server-reflexive candidate pair. Re-enable a properly operated TURN service only when that product trade-off is accepted.

## Troubleshooting

### File selection does not start a room

- Choose at most 100 files.
- Avoid directory paths longer than 1024 characters or path segments longer than 255 characters.
- Keep the signaling service reachable and check the visible error message.

### Transfer pauses when the screen is hidden

This is intentional. Mobile browsers may suspend worker and storage work without notice. The app holds both peers at a verified offset and resumes when the page becomes visible.

### Receiver reports insufficient temporary storage

The app must stage the complete file privately before exposing it. Free origin storage, clear abandoned site data, receive a smaller transfer, or choose a different browser/device with more available site quota.

### Direct internet speed is low

- Check the route label first.
- Compare the sender's upload and receiver's download in Mbps, then divide the slower result by eight before comparing it with the app's MB/s.
- On a local path, use 5 GHz Wi-Fi where possible and keep both devices close to the access point.
- Prefer locally stored source files over cloud-backed or SD-card providers.
- Disable VPN, data saver, and battery saver for a controlled comparison.

### Docker application is unhealthy

```bash
docker compose ps
docker compose logs --tail=100 app caddy redis
```

Common causes are a missing `PUBLIC_URL`, an unavailable Redis service, invalid origin configuration, or exhausted host file-descriptor limits.

## Production acceptance checklist

- Verify QR, link, and manual-code pairing.
- Verify sender denial and mismatched share-link key rejection.
- Verify direct local and direct internet labels with controlled networks.
- Transfer files in both directions on desktop and mobile browsers.
- Transfer a nested folder and confirm its tree is preserved.
- Pause from either device, resume, stop, and confirm partial data is discarded.
- Change networks mid-transfer and confirm receiver-offset recovery.
- Corrupt a test frame and confirm SHA-256 failure prevents finalization.
- Test insufficient quota before sending a large file.
- Verify signaling-server bandwidth remains independent of file size.
- Run `pnpm verify`, build the containers, and check `/api/health`.

## License

No license has been declared yet. Add one before public redistribution.
