# Graph Report - TransferAnywhere  (2026-08-09)

## Corpus Check
- 57 files · ~37,861 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 700 nodes · 1187 edges · 33 communities (28 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9560e987`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- RoomRegistry
- PeerTransfer
- App.tsx
- dependencies
- webrtc.ts
- Compose App Service
- devDependencies
- file-selection.ts
- protocol/src/index.ts
- Graphify
- pairing-crypto.ts
- rooms.ts
- package.json
- HashClient
- MemoryRoomStore
- store.ts
- protocol/package.json
- rooms.test.ts
- RedisRoomStore
- compilerOptions
- server/src/index.ts
- compilerOptions
- server/tsconfig.json
- protocol/tsconfig.json
- pnpm Workspace Packages
- TransferAnywhere Favicon
- hash.worker.ts
- vite-env.d.ts
- Bounded Transfer Backpressure
- SignalingClient

## God Nodes (most connected - your core abstractions)
1. `PeerTransfer` - 61 edges
2. `RoomRegistry` - 40 edges
3. `PeerEvents` - 21 edges
4. `RoomStore` - 20 edges
5. `RedisRoomStore` - 18 edges
6. `MemoryRoomStore` - 18 edges
7. `App()` - 16 edges
8. `HashClient` - 14 edges
9. `TransactionalSink` - 14 edges
10. `compilerOptions` - 14 edges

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

## Communities (33 total, 5 thin omitted)

### Community 0 - "RoomRegistry"
Cohesion: 0.11
Nodes (10): shutdown(), randomToken(), RoomRegistry, send(), RoomRole, RoomStore, RoutedEvent, SocketEndpoint (+2 more)

### Community 1 - "PeerTransfer"
Cohesion: 0.10
Nodes (3): ReceiveSink, PeerEvents, PeerTransfer

### Community 2 - "App.tsx"
Cohesion: 0.06
Nodes (29): App(), DisplayFile, FileList, Home(), JoinRequest, Mode, pairingFromLocation(), RUNNING_PAUSE_STATE (+21 more)

### Community 3 - "dependencies"
Cohesion: 0.05
Nodes (42): dependencies, fastify, @fastify/cors, @fastify/helmet, @fastify/static, @fastify/websocket, ioredis, @transfer/protocol (+34 more)

### Community 4 - "webrtc.ts"
Cohesion: 0.08
Nodes (27): FileReadWindow, FileSliceSource, FileWindowReader, byteRange(), slice(), RateSample, TransferRateEstimator, CandidateStats (+19 more)

### Community 5 - "Compose App Service"
Cohesion: 0.07
Nodes (39): Transfer Anywhere Favicon, React main.tsx Entrypoint, Transfer Anywhere HTML Shell, Current AWS Deployment, Single-Host MVP Capacity, Remote State and Secrets, AWS Horizontal Scaling Guidance, Compose App Service (+31 more)

### Community 6 - "devDependencies"
Cohesion: 0.05
Nodes (37): dependencies, hash-wasm, lucide-react, qrcode, react, react-dom, @transfer/protocol, devDependencies (+29 more)

### Community 7 - "file-selection.ts"
Cohesion: 0.13
Nodes (19): DroppedItem, FileSelectionError, filesFromDrop(), IterableDirectoryHandle, LegacyDirectoryEntry, legacyEntries(), LegacyEntry, legacyFile() (+11 more)

### Community 8 - "protocol/src/index.ts"
Cohesion: 0.07
Nodes (32): ClientMessage, clientMessageSchema, deviceName, encryptedSignal, IceAccess, iceAccessSchema, IceServerConfig, iceServerSchema (+24 more)

### Community 9 - "Graphify"
Cohesion: 0.07
Nodes (35): Filesystem Watch, URL Ingestion, Graph Export Formats, Token Reduction Benchmark, Extraction Confidence Taxonomy, Deterministic Node IDs, Semantic Hyperedges, Semantic Extraction Contract (+27 more)

### Community 10 - "pairing-crypto.ts"
Cohesion: 0.13
Nodes (10): decoder, deriveAesKey(), encoder, fromBase64Url(), orderedKeys(), PairingKeyAgreement, PairingSession, PairRole (+2 more)

### Community 11 - "rooms.ts"
Cohesion: 0.24
Nodes (8): config, parsed, schema, CurrentPeer, Role, SocketContext, StoredPendingPeer, createIceServers()

### Community 12 - "package.json"
Cohesion: 0.07
Nodes (28): eslint, @eslint/js, globals, devDependencies, eslint, @eslint/js, globals, prettier (+20 more)

### Community 13 - "HashClient"
Cohesion: 0.10
Nodes (8): HashBatch, HashBatcher, HashClient, HashUpdateTarget, FakeWorker, WorkerRequest, WorkerReply, WorkerResult

### Community 15 - "store.ts"
Cohesion: 0.17
Nodes (9): endpointSchema, EventHandler, key, parseRoutedEvent(), parseStoredRoom(), peerSchema, pendingPeerSchema, roomSchema (+1 more)

### Community 16 - "protocol/package.json"
Cohesion: 0.09
Nodes (21): dependencies, zod, devDependencies, tsup, typescript, vitest, exports, tsup (+13 more)

### Community 17 - "rooms.test.ts"
Cohesion: 0.22
Nodes (5): asSocket(), PUBLIC_KEY_A, PUBLIC_KEY_B, send(), TestSocket

### Community 19 - "compilerOptions"
Cohesion: 0.11
Nodes (17): DOM, DOM.Iterable, ES2023, compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, ignoreDeprecations (+9 more)

### Community 20 - "server/src/index.ts"
Cohesion: 0.29
Nodes (4): app, rooms, signalingConnectionsByIp, createRoomStore()

### Community 21 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, jsx, module, moduleResolution, noEmit, types, extends, include (+4 more)

### Community 23 - "server/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, src, ../../tsconfig.base.json (+1 more)

### Community 26 - "protocol/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, module, moduleResolution, extends, include, src, ../../tsconfig.base.json

### Community 29 - "pnpm Workspace Packages"
Cohesion: 0.50
Nodes (4): Allowed Dependency Builds, Minimum Release Age Exclusions, pnpm Workspace Packages, Local Development Workflow

### Community 30 - "TransferAnywhere Favicon"
Cohesion: 0.67
Nodes (3): TransferAnywhere Favicon, Teal Rounded Square Background, White Lightning Bolt Symbol

### Community 36 - "SignalingClient"
Cohesion: 0.14
Nodes (5): MessageHandler, SignalingClient, StatusHandler, FakeWebSocket, SocketEvent

## Knowledge Gaps
- **217 isolated node(s):** `name`, `version`, `private`, `type`, `dev` (+212 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `PeerTransfer` connect `PeerTransfer` to `App.tsx`, `webrtc.ts`, `HashClient`?**
  _High betweenness centrality (0.120) - this node is a cross-community bridge._
- **Why does `RoomRegistry` connect `RoomRegistry` to `rooms.test.ts`, `rooms.ts`, `server/src/index.ts`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Why does `App()` connect `App.tsx` to `PeerTransfer`, `pairing-crypto.ts`, `devDependencies`, `file-selection.ts`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _217 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `RoomRegistry` be split into smaller, more focused modules?**
  _Cohesion score 0.1121099947117927 - nodes in this community are weakly interconnected._
- **Should `PeerTransfer` be split into smaller, more focused modules?**
  _Cohesion score 0.09722222222222222 - nodes in this community are weakly interconnected._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05989110707803993 - nodes in this community are weakly interconnected._