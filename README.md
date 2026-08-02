# Transfer Anywhere

Fast, private browser-to-browser file transfer with a direct-LAN-first WebRTC data path.

[Live application](https://3-108-133-93.sslip.io)

Transfer Anywhere lets a sender select one or more files and share them using a QR code, link, or six-digit room code. After the sender approves the receiving device, file bytes stream directly between the two browsers over an encrypted WebRTC DataChannel.

The application server handles pairing and WebRTC signaling only. It has no file-upload endpoint and never receives or stores file contents.

## Features

- No accounts, login, installation, or cloud storage.
- Native file selection and drag-and-drop on desktop and mobile.
- QR code, shareable link, and six-digit room code pairing.
- Sender approval with a matching phrase on both devices.
- Direct LAN path preferred when both devices can reach each other locally.
- Direct internet connection when LAN routing is unavailable.
- Encrypted TURN relay fallback for restrictive networks.
- Ordered, backpressured, chunked WebRTC transfer.
- Streaming SHA-256 calculation in a Web Worker on both devices.
- Browser Downloads is the default receiver destination.
- Optional folder selection in browsers that support the File System Access API.
- Pause, resume, and stop controls synchronized between both devices.
- Network-change recovery with repeated ICE restart and offset-safe DataChannel rebuilds.
- Incomplete and integrity-failed files are discarded.
- Screen Wake Lock support and automatic background pause/resume.
- Responsive UI with clear route, progress, speed, and connection labels.
- Adaptive memory and CPU settings for low-end devices.

## How a transfer works

1. The sender selects one or more files.
2. The signaling server creates a short-lived room and returns a QR code, link, and six-digit code.
3. The receiver joins the room.
4. Both devices show the same verification phrase and the sender approves or denies the request.
5. The browsers exchange SDP and ICE candidates through the signaling WebSocket.
6. ICE selects a direct local path, a direct internet path, or TURN as a fallback.
7. File chunks travel only through the encrypted WebRTC DataChannel.
8. The receiver streams chunks into origin-private temporary storage instead of accumulating the file in RAM.
9. Both devices independently calculate SHA-256 while streaming.
10. Only after the complete byte count and SHA-256 digest match is the file exposed to the browser's normal download system or copied to an optional chosen folder.

## Architecture

```text
                         HTTPS / WebSocket signaling
                    room, approval, SDP, ICE candidates
              +---------------------------------------------+
              |                                             |
              v                                             v
      +----------------+                           +----------------+
      | Sender browser |                           |Receiver browser|
      +----------------+                           +----------------+
              |                                             |
              +========= WebRTC DataChannels ===============+
                 control channel + binary transfer channel
                    direct LAN preferred, TURN fallback

                         +-----------------------+
                         | Fastify signaling app |
                         +-----------------------+
                              |             |
                              v             v
                      +-------------+  +----------+
                      | Redis rooms |  |  coturn  |
                      +-------------+  +----------+
```

The Fastify application serves the web client, creates short-lived TURN credentials, validates signaling messages, and coordinates rooms. Redis stores only temporary room allocation and rate-limit state. Caddy terminates HTTPS. coturn relays encrypted WebRTC packets only when the browsers cannot establish a direct route.

### Data-channel separation

Two ordered channels keep transfer control independent from large binary frames:

- `control-v1`: manifests, receiver-confirmed progress, ready acknowledgements, pause state, completion hashes, verification results, and cancellation.
- `transfer-v2`: framed binary file chunks.

The explicit `file-start` / `file-ready` handshake prevents binary data from arriving before the receiver has prepared temporary storage.

## Connection route labels

The selected ICE candidate pair is read from WebRTC statistics after connection:

| Label                                      | Meaning                                                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `Local network - no file data online`      | The selected remote candidate has a private, link-local, or local mDNS address. File data stays on the local/private route. |
| `Direct connection - internet may be used` | The devices are connected without TURN, but the browser cannot prove that the path is local.                                |
| `Internet relay - data usage applies`      | The selected candidate is a TURN relay. Encrypted file data consumes internet and relay bandwidth.                          |
| `Checking file route`                      | The browser has not exposed enough selected-candidate information yet.                                                      |

A shared Wi-Fi name does not guarantee a fast local path. Campus, hostel, hotel, and guest networks commonly enable client isolation, traffic shaping, or VLAN separation. A private 5 GHz hotspot or router is usually the most reliable workaround.

## Reliability and integrity

### Transactional receiving

Incoming bytes are written to an Origin Private File System (OPFS) staging directory. A user-visible file is not created while the transfer is partial.

- `Stop`, connection failure, storage failure, or hash mismatch aborts the writable stream and removes incomplete staging data.
- Completion requires the exact declared byte count.
- Sender and receiver SHA-256 digests must match.
- Browser download or optional folder publication happens only after verification.
- A visible Download link remains available if a browser blocks an automatic multi-file download.

This design keeps large transfers disk-backed and avoids holding the complete file in memory.

### Pause and background handling

Pause is cooperative and synchronized across the control channel. The sender stops reading new file chunks and stops feeding the DataChannel, so pausing does not build an unbounded queue.

While a transfer is active, the app requests a Screen Wake Lock where supported. If the page becomes hidden, it sends a background-pause state; returning to the page resumes the same in-memory session. Browsers and mobile operating systems may still suspend a background page, so both pages should remain visible for the most reliable transfer.

Pause/resume does not survive a full page reload because the browser no longer has the sender's original `File` handles.

### Network handoff recovery

When Wi-Fi, hotspot, Ethernet, or mobile data changes during an active transfer, the application treats the interruption as recoverable:

- Signaling sockets reconnect with bounded exponential backoff and resume their authenticated in-memory room sessions.
- The sender retries standards-based WebRTC ICE restarts after signaling returns.
- The server keeps a disconnected peer's room slot for the configured reconnect grace period instead of ending the transfer immediately.
- If SCTP/DataChannels have closed, the sender creates a new peer connection and both channels with a generation-tagged SDP offer.
- The receiver reports the exact number of bytes already committed to temporary storage.
- The sender locally rehashes the retained prefix, resumes network transmission at that committed offset, and still verifies SHA-256 across the complete file.

The default recovery window is two minutes. If the network remains unavailable beyond that window, the transfer ends and incomplete receiver data is discarded.

## Performance design

- File slices are read only when the DataChannel queue is below its high-water mark.
- SHA-256 runs in a Web Worker so hashing does not block React or user input.
- Hash-worker buffers are transferred rather than cloned.
- The receiver hashes directly from the WebRTC frame after the storage write, avoiding an extra payload copy.
- Storage writes and hashing are sequenced to bound the number of live chunks.
- Progress rendering is throttled to reduce main-thread work.
- Sender progress advances only from validated, monotonic receiver acknowledgements after storage and hashing complete. Both devices therefore report the same committed byte position instead of the sender's WebRTC queue depth.
- The displayed speed is a five-second rolling rate over receiver-confirmed bytes. Connection setup, destination preparation, pauses, stalls, and recovery are not averaged into current throughput.
- Speed is shown in both bytes per second and network-standard megabits per second so it can be compared directly with an internet speed test.
- The signaling server handles no payload bytes, so local transfer throughput is not limited by server bandwidth.

Runtime tuning uses `navigator.deviceMemory` where available and `navigator.hardwareConcurrency` as an additional hint:

| Device profile                                  | Chunk cap | DataChannel high-water mark | Progress update interval |
| ----------------------------------------------- | --------: | --------------------------: | -----------------------: |
| Constrained: at most 2 GB RAM or 2 logical CPUs |    64 KiB |                       2 MiB |                   250 ms |
| Low-end: at most 4 GB RAM or 4 logical CPUs     |   256 KiB |                       4 MiB |                   180 ms |
| Balanced or browser hints unavailable           |   256 KiB |                       4 MiB |                   150 ms |
| Capable: at least 8 GB RAM and 8 logical CPUs   |   256 KiB |                       8 MiB |                   120 ms |

The effective chunk size is the smallest of the device cap, the route cap (256 KiB local, 128 KiB direct internet or TURN), and the SCTP `maxMessageSize` negotiated by the browsers.

## Technology stack

| Layer                        | Technology                                                     |
| ---------------------------- | -------------------------------------------------------------- |
| Web client                   | React 19, TypeScript, Vite                                     |
| Peer transport               | WebRTC DataChannels                                            |
| Hashing                      | `hash-wasm` SHA-256 in a Web Worker                            |
| Temporary receive storage    | OPFS / File System Access API                                  |
| Signaling API                | Node.js 22, Fastify, WebSocket                                 |
| Validation                   | Zod shared protocol schemas                                    |
| Room state and rate limiting | Redis                                                          |
| Relay fallback               | coturn                                                         |
| HTTPS reverse proxy          | Caddy                                                          |
| Packaging                    | Docker Compose                                                 |
| Tests                        | Vitest, TypeScript, ESLint, real-browser Playwright validation |

## Repository layout

```text
TransferAnywhere/
|-- apps/
|   |-- web/                 React receiver/sender application
|   `-- server/              Fastify signaling and ICE configuration
|-- packages/
|   `-- protocol/            Shared schemas and TypeScript message types
|-- deploy/
|   |-- Caddyfile            HTTPS reverse proxy configuration
|   `-- AWS_DEPLOYMENT.md    Current AWS operations notes
|-- docker-compose.yml       App, Redis, Caddy, and coturn stack
|-- Dockerfile               Multi-stage production application image
|-- .env.example             Deployment configuration template
`-- package.json             Workspace scripts
```

## Local development

### Requirements

- Node.js 22.12 or newer
- pnpm 11
- A current Chrome, Edge, Firefox, or Safari browser
- Docker only if you want to use Redis or run the complete container stack

Enable the pnpm version declared by the repository:

```bash
corepack enable
pnpm install
```

For development without Redis, use the in-memory room store.

PowerShell:

```powershell
$env:REDIS_URL = 'memory://'
pnpm dev
```

macOS or Linux:

```bash
REDIS_URL=memory:// pnpm dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` and `/ws` to the signaling service on port 3000.

`localhost` is considered a secure browser context. Accessing the development server from another device by LAN IP is not; use the HTTPS Docker deployment or another trusted HTTPS endpoint for cross-device testing.

The `memory://` room store is development-only. Production refuses to start with it.

## Portable Docker deployment

1. Copy the environment template.

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   macOS or Linux:

   ```bash
   cp .env.example .env
   ```

2. Update `.env` with your domain and public IPv4 address. Generate a unique TURN secret of at least 32 random bytes.

   PowerShell:

   ```powershell
   [Convert]::ToHexString(
     [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
   ).ToLower()
   ```

   macOS or Linux:

   ```bash
   openssl rand -hex 32
   ```

3. Point the domain's DNS record to the server.

4. Allow the required inbound ports.

   | Protocol    | Ports       | Purpose                                     |
   | ----------- | ----------- | ------------------------------------------- |
   | TCP         | 80, 443     | HTTP redirect and HTTPS application traffic |
   | UDP         | 443         | HTTP/3, optional but recommended            |
   | TCP and UDP | 3478        | TURN listener                               |
   | UDP         | 49160-49200 | TURN relay allocation range                 |

5. Build and start the stack.

   ```bash
   docker compose up -d --build
   docker compose ps
   ```

6. Verify the public health endpoint.

   ```bash
   curl https://transfer.example.com/api/health
   ```

   Expected shape:

   ```json
   { "status": "ok", "roomStore": "ok", "uptimeSeconds": 42 }
   ```

Caddy automatically obtains and renews the HTTPS certificate. The application container runs as a non-root user with a read-only filesystem. Redis is intentionally non-persistent because rooms are short-lived.

If local ports 80 or 443 are already occupied, set `HTTP_PORT` and `HTTPS_PORT` in `.env` to unused host ports. Public deployments should normally keep 80 and 443.

## Environment variables

| Variable                       | Required in production     | Default                                 | Description                                                                      |
| ------------------------------ | -------------------------- | --------------------------------------- | -------------------------------------------------------------------------------- |
| `DOMAIN`                       | Yes for Compose            | None                                    | Domain consumed by Caddy and coturn.                                             |
| `PUBLIC_URL`                   | Yes                        | `http://localhost:5173` outside Compose | Public browser origin used in share links.                                       |
| `ALLOWED_ORIGINS`              | Yes                        | Local development origins               | Comma-separated origins accepted by CORS and the signaling WebSocket.            |
| `REDIS_URL`                    | Yes                        | `redis://127.0.0.1:6379`                | Redis URL. `memory://` is permitted only outside production.                     |
| `STUN_URLS`                    | No                         | Google public STUN                      | Comma-separated STUN URLs.                                                       |
| `TURN_URLS`                    | Recommended                | Empty                                   | Comma-separated TURN URLs returned to browsers.                                  |
| `TURN_SECRET`                  | Required with TURN         | None                                    | Shared HMAC secret used for short-lived TURN credentials; minimum 24 characters. |
| `TURN_EXTERNAL_IP`             | Required for public coturn | None                                    | Public IPv4 address advertised by coturn.                                        |
| `TURN_MIN_PORT`                | No                         | `49160`                                 | First UDP relay allocation port exposed by coturn and the firewall.              |
| `TURN_MAX_PORT`                | No                         | `49599`                                 | Last UDP relay allocation port; widen with the firewall for more users.          |
| `ROOM_TTL_SECONDS`             | No                         | `600`                                   | Idle room lifetime; refreshed while an approved pair remains active.             |
| `JOIN_ATTEMPTS_PER_MINUTE`     | No                         | `20`                                    | Per-source room join rate limit, between 1 and 100.                              |
| `CREATE_ATTEMPTS_PER_MINUTE`   | No                         | `10`                                    | Per-source room creation rate limit, between 1 and 100.                          |
| `PEER_RECONNECT_GRACE_SECONDS` | No                         | `120`                                   | Peer recovery window in seconds, between 15 and 600.                             |
| `LOG_LEVEL`                    | No                         | `info`                                  | Fastify log level.                                                               |
| `HTTP_PORT`                    | No                         | `80`                                    | Host HTTP port published by Compose.                                             |
| `HTTPS_PORT`                   | No                         | `443`                                   | Host HTTPS and HTTP/3 port published by Compose.                                 |

Never commit `.env`. It is ignored by Git and should contain a deployment-specific TURN secret.

## Quality checks

Run the complete verification pipeline:

```bash
pnpm verify
```

This runs:

1. ESLint with zero warnings allowed.
2. Strict TypeScript checks for every workspace package.
3. Unit tests for the shared protocol, TURN credentials, transport classification, binary framing, transactional storage, and device-aware tuning.
4. Production builds for the protocol package, React client, and Fastify server.

Useful individual commands:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Security model

- WebRTC encrypts DataChannel traffic with DTLS, including traffic passing through TURN.
- The sender explicitly approves the receiver before the file manifest is disclosed.
- Pairing uses a short-lived room code plus a phrase shown on both devices.
- TURN credentials are HMAC-generated and expire shortly after issuance.
- Signaling input is schema-validated and WebSocket messages are capped at 96 KiB.
- Room creation and join attempts are rate-limited.
- CORS and WebSocket origins are restricted to configured application origins.
- Helmet supplies CSP and browser hardening headers.
- Rooms expire automatically and Redis stores no file content.
- The application has no HTTP upload route.

The six-digit code is convenient pairing, not a replacement for sender approval. Users should compare the phrase before approving an unfamiliar device.

## Operational notes

Inspect a running deployment:

```bash
docker compose ps
docker compose logs --tail=100 app caddy turn
```

Rebuild after a source change:

```bash
docker compose up -d --build
```

Current AWS maintenance information is documented separately in [`deploy/AWS_DEPLOYMENT.md`](deploy/AWS_DEPLOYMENT.md).

For this MVP, run one signaling application replica. Redis coordinates code allocation and rate limits, but active WebSocket room membership is held in the application process. Horizontal scaling requires sticky sessions or a shared signaling pub/sub layer.

TURN can relay encrypted packets but cannot read their contents. Relayed transfers consume server bandwidth and should have infrastructure-level monitoring and quotas before a large public launch.

## Browser and network limitations

- The application requires WebRTC, Web Workers, and browser storage APIs.
- Cross-device use requires a trusted HTTPS origin.
- Browser storage quota must be large enough for the receiving transfer.
- The browser's “Ask where to save each file” preference still takes precedence over its default Downloads folder.
- Browsers may require permission before allowing several automatic downloads. The completed-file Download links remain available.
- Mobile operating systems may suspend background tabs despite Wake Lock requests.
- Network switching is recoverable within the configured grace window, but browsers can still terminate a page or revoke file handles under severe memory or power pressure.
- VPNs, firewalls, client isolation, symmetric NAT, and managed Wi-Fi policies can prevent a direct path or limit speed.
- A full page reload cannot resume file bytes because browser `File` handles are not persisted.
- The current room model supports one sender and one approved receiver.

## Troubleshooting

### Receiver cannot connect

- Confirm both devices opened the same HTTPS origin.
- Check that the six-digit room has not expired.
- Verify `/api/health` returns `status: ok`.
- Inspect browser console and application logs.
- Confirm TCP/UDP 3478 and the UDP relay range are open when TURN is required.

### Transfer uses the internet on the same Wi-Fi

- Check the displayed route label. A direct route is not necessarily a local route.
- Disable VPNs temporarily.
- Guest, campus, and hostel Wi-Fi may isolate clients even under the same network name.
- Try a private 5 GHz phone hotspot or router.

### Transfer speed is low

- Prefer 5 GHz or 6 GHz Wi-Fi and keep devices near the access point.
- Keep both transfer pages visible and disable aggressive battery saving temporarily.
- Check whether the route label says `Internet relay - data usage applies`.
- Avoid managed Wi-Fi networks that shape peer-to-peer traffic.
- Compare with a private hotspot to separate application performance from network policy.
- On different networks, compare against the **sender's upload** speed, not only the receiver's download speed. Bandwidth is directional: a phone may download at 200 Mbps yet upload at only 10 Mbps, so a phone-to-PC transfer will be limited to roughly 10 Mbps even on a direct route.
- Speed tests normally display megabits per second (`Mbps`), while the app shows both `MB/s` and `Mbps`. Divide `Mbps` by eight to compare them: 10 Mbps is 1.25 MB/s and 20 Mbps is 2.5 MB/s before protocol overhead.
- A direct internet route is still constrained by the slowest direction of both access networks, their route between ISPs, latency, packet loss, and carrier traffic management. Direct means file bytes bypass this application's servers; it does not make devices on different networks behave like a local LAN.
- WebRTC DataChannels use congestion control. Increasing application buffers or chunk concurrency cannot exceed a slower uplink and can reduce reliability on constrained devices.
- A TURN route also crosses the relay region and consumes relay ingress and egress bandwidth.

### Scaling TURN

- Signaling is stateless apart from Redis room state, so multiple app containers can share Redis behind a WebSocket-capable load balancer.
- Set a larger `TURN_MIN_PORT` to `TURN_MAX_PORT` range and open exactly that UDP range in the firewall; each TURN allocation consumes a relay endpoint.
- Add regional coturn instances near users and include their URLs in `TURN_URLS`. Share the short-lived credential secret only across TURN instances in that deployment.
- Monitor relay bandwidth, allocation count, packet loss, and CPU. Scale TURN independently from signaling because file bytes never pass through the app containers.

### Download did not start automatically

- Click the Download link beside the verified file.
- Allow multiple downloads for the site when receiving a batch.
- Check the browser's download permissions and available disk space.

### Docker application is unhealthy

```bash
docker compose logs --tail=100 app
```

Common causes are a missing `PUBLIC_URL`, a `TURN_URLS` value without `TURN_SECRET`, a TURN secret shorter than 24 characters, or an unavailable Redis service.

## Production acceptance checklist

- Test 0-byte, 1-byte, chunk-boundary, multi-gigabyte, and multi-file transfers.
- Compare source and destination SHA-256 values.
- Test current Chrome, Edge, Firefox, desktop Safari, iOS Safari, and Android Chrome.
- Exercise direct LAN, direct internet, and forced TURN routes.
- Exercise pause/resume, stop, tab backgrounding, sender denial, room expiry, Wi-Fi interruption, storage quota exhaustion, duplicate names, and multi-download restrictions.
- Confirm no partial destination file appears after stop or failure.
- Confirm signaling-server bandwidth does not grow with transferred file size on direct routes.
- Load-test room creation and join rate limits separately from payload throughput.

## License

No license file is currently included. Add an explicit license before distributing or accepting external contributions.
