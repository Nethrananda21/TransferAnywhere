# Graph Report - TransferAnywhere  (2026-08-04)

## Corpus Check
- 69 files · ~44,718 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 859 nodes · 1417 edges · 37 communities (34 shown, 3 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 18 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9560e987`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- RoomRegistry
- PeerTransfer
- storage.ts
- dependencies
- FileWindowReader
- Compose App Service
- devDependencies
- App.tsx
- protocol/src/index.ts
- Graphify
- webrtc.ts
- relay/package.json
- package.json
- HashClient
- MemoryRoomStore
- relay/src/index.ts
- protocol/package.json
- relay-auth/package.json
- RedisRoomStore
- compilerOptions
- run-relay-benchmark.mjs
- compilerOptions
- relay/tsconfig.json
- server/tsconfig.json
- relay-auth/tsconfig.json
- download-sw.js
- protocol/tsconfig.json
- relay-peer.mjs
- relay-auth/src/index.ts
- pnpm Workspace Packages
- TransferAnywhere Favicon
- hash.worker.ts
- vite-env.d.ts
- Bounded Transfer Backpressure
- SignalingClient

## God Nodes (most connected - your core abstractions)
1. `PeerTransfer` - 67 edges
2. `RoomRegistry` - 42 edges
3. `PeerEvents` - 21 edges
4. `RoomStore` - 20 edges
5. `RedisRoomStore` - 18 edges
6. `MemoryRoomStore` - 18 edges
7. `App()` - 15 edges
8. `TransactionalSink` - 14 edges
9. `compilerOptions` - 14 edges
10. `Graphify` - 14 edges

## Surprising Connections (you probably didn't know these)
- `Project Graphify-First Rules` --semantically_similar_to--> `Existing Graph Fast Path`  [INFERRED] [semantically similar]
  AGENTS.md → .codex/skills/graphify/SKILL.md
- `Transfer Anywhere Security Model` --semantically_similar_to--> `Plaintext-Free Service Boundary`  [INFERRED] [semantically similar]
  README.md → SECURITY.md
- `Compose Caddy Service` --implements--> `Caddy HTTPS Reverse Proxy`  [INFERRED]
  docker-compose.yml → README.md
- `Transfer Anywhere HTML Shell` --conceptually_related_to--> `Transfer Anywhere`  [INFERRED]
  apps/web/index.html → README.md
- `Compose coturn Service` --implements--> `TURN Relay Fallback`  [INFERRED]
  docker-compose.yml → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Extraction Pipeline** — _codex_skills_graphify_skill_corpus_detection_gate, _codex_skills_graphify_skill_structural_semantic_extraction, _codex_skills_graphify_skill_graph_build_and_analysis, _codex_skills_graphify_skill_manifest_and_cost_tracking [EXTRACTED 1.00]
- **Transfer Anywhere Transport Paths** — readme_direct_first_webrtc, readme_turn_fallback, readme_wss_relay [EXTRACTED 1.00]
- **Docker Compose Production Stack** — docker_compose_app_service, docker_compose_relay_service, docker_compose_redis_service, docker_compose_caddy_service, docker_compose_turn_service [EXTRACTED 1.00]
- **Favicon Visual Composition** — apps_web_public_favicon_favicon_icon, apps_web_public_favicon_teal_rounded_square, apps_web_public_favicon_white_lightning_bolt [EXTRACTED 1.00]

## Communities (37 total, 3 thin omitted)

### Community 0 - "RoomRegistry"
Cohesion: 0.07
Nodes (29): config, parsed, schema, app, rooms, shutdown(), signalingConnectionsByIp, CurrentPeer (+21 more)

### Community 1 - "PeerTransfer"
Cohesion: 0.09
Nodes (3): ReceiveSink, PeerEvents, PeerTransfer

### Community 2 - "storage.ts"
Cohesion: 0.07
Nodes (20): activeDownloadWorker(), cleanupStaleTransfers(), createDownloadStream(), createReceiveSink(), downloadBufferLimit(), DownloadMessage, DownloadStarter, IterableDirectoryHandle (+12 more)

### Community 3 - "dependencies"
Cohesion: 0.04
Nodes (44): dependencies, fastify, @fastify/cors, @fastify/helmet, @fastify/static, @fastify/websocket, ioredis, @transfer/protocol (+36 more)

### Community 4 - "FileWindowReader"
Cohesion: 0.33
Nodes (5): FileReadWindow, FileSliceSource, FileWindowReader, byteRange(), slice()

### Community 5 - "Compose App Service"
Cohesion: 0.07
Nodes (39): Transfer Anywhere Favicon, React main.tsx Entrypoint, Transfer Anywhere HTML Shell, Current AWS Deployment, Single-Host MVP Capacity, Remote State and Secrets, AWS Horizontal Scaling Guidance, Compose App Service (+31 more)

### Community 6 - "devDependencies"
Cohesion: 0.05
Nodes (37): dependencies, hash-wasm, lucide-react, qrcode, react, react-dom, @transfer/protocol, devDependencies (+29 more)

### Community 7 - "App.tsx"
Cohesion: 0.07
Nodes (36): App(), FileList(), Home(), JoinRequest, Mode, pairingFromLocation(), RUNNING_PAUSE_STATE, TransferOverview() (+28 more)

### Community 8 - "protocol/src/index.ts"
Cohesion: 0.07
Nodes (33): ClientMessage, clientMessageSchema, deviceName, encryptedSignal, IceAccess, iceAccessSchema, IceServerConfig, iceServerSchema (+25 more)

### Community 9 - "Graphify"
Cohesion: 0.07
Nodes (35): Filesystem Watch, URL Ingestion, Graph Export Formats, Token Reduction Benchmark, Extraction Confidence Taxonomy, Deterministic Node IDs, Semantic Hyperedges, Semantic Extraction Contract (+27 more)

### Community 10 - "webrtc.ts"
Cohesion: 0.05
Nodes (35): decoder, deriveAesKey(), encoder, orderedKeys(), PairingKeyAgreement, PairingSession, PairRole, SignalCipher (+27 more)

### Community 11 - "relay/package.json"
Cohesion: 0.07
Nodes (28): dependencies, @transfer/relay-auth, ws, devDependencies, tsup, tsx, @types/node, @types/ws (+20 more)

### Community 12 - "package.json"
Cohesion: 0.07
Nodes (28): eslint, @eslint/js, globals, devDependencies, eslint, @eslint/js, globals, prettier (+20 more)

### Community 13 - "HashClient"
Cohesion: 0.11
Nodes (8): HashBatch, HashBatcher, HashClient, HashUpdateTarget, FakeWorker, WorkerRequest, WorkerReply, WorkerResult

### Community 14 - "MemoryRoomStore"
Cohesion: 0.08
Nodes (6): asSocket(), PUBLIC_KEY_A, PUBLIC_KEY_B, send(), TestSocket, MemoryRoomStore

### Community 15 - "relay/src/index.ts"
Cohesion: 0.11
Nodes (14): RelayHub, RelayHubOptions, RelayPair, RelayPeer, waitForControl(), allowedOrigins, hub, maxConnections (+6 more)

### Community 16 - "protocol/package.json"
Cohesion: 0.09
Nodes (21): dependencies, zod, devDependencies, tsup, typescript, vitest, exports, tsup (+13 more)

### Community 17 - "relay-auth/package.json"
Cohesion: 0.10
Nodes (20): devDependencies, tsup, @types/node, typescript, vitest, exports, tsup, @types/node (+12 more)

### Community 18 - "RedisRoomStore"
Cohesion: 0.11
Nodes (3): parseRoutedEvent(), parseStoredRoom(), RedisRoomStore

### Community 19 - "compilerOptions"
Cohesion: 0.11
Nodes (17): DOM, DOM.Iterable, ES2023, compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, ignoreDeprecations (+9 more)

### Community 20 - "run-relay-benchmark.mjs"
Cohesion: 0.15
Nodes (7): key, observe(), options, receiverInbox, runDirection(), senderInbox, shared

### Community 21 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, jsx, module, moduleResolution, noEmit, types, extends, include (+4 more)

### Community 22 - "relay/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, node, src (+1 more)

### Community 23 - "server/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, node, src (+1 more)

### Community 24 - "relay-auth/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, node, src (+1 more)

### Community 25 - "download-sw.js"
Cohesion: 0.39
Nodes (5): cancel(), downloads, finish(), handlePortMessage(), pull()

### Community 26 - "protocol/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, module, moduleResolution, extends, include, src, ../../tsconfig.base.json

### Community 27 - "relay-peer.mjs"
Cohesion: 0.36
Nodes (7): config, delay(), input, receive(), send(), socket, write()

### Community 28 - "relay-auth/src/index.ts"
Cohesion: 0.48
Nodes (5): RelayRole, RelayTicket, signature(), signRelayTicket(), verifyRelayTicket()

### Community 29 - "pnpm Workspace Packages"
Cohesion: 0.50
Nodes (4): Allowed Dependency Builds, Minimum Release Age Exclusions, pnpm Workspace Packages, Local Development Workflow

### Community 30 - "TransferAnywhere Favicon"
Cohesion: 0.67
Nodes (3): TransferAnywhere Favicon, Teal Rounded Square Background, White Lightning Bolt Symbol

### Community 36 - "SignalingClient"
Cohesion: 0.25
Nodes (3): MessageHandler, SignalingClient, StatusHandler

## Knowledge Gaps
- **283 isolated node(s):** `name`, `version`, `private`, `type`, `dev` (+278 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `PeerTransfer` connect `PeerTransfer` to `webrtc.ts`, `HashClient`, `App.tsx`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **Why does `App()` connect `App.tsx` to `PeerTransfer`, `webrtc.ts`, `storage.ts`, `devDependencies`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Why does `RoomRegistry` connect `RoomRegistry` to `MemoryRoomStore`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _283 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `RoomRegistry` be split into smaller, more focused modules?**
  _Cohesion score 0.06715506715506715 - nodes in this community are weakly interconnected._
- **Should `PeerTransfer` be split into smaller, more focused modules?**
  _Cohesion score 0.08985507246376812 - nodes in this community are weakly interconnected._
- **Should `storage.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._