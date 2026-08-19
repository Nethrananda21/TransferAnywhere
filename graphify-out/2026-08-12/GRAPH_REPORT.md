# Graph Report - TransferAnywhere  (2026-08-12)

## Corpus Check
- 70 files · ~49,699 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 834 nodes · 1476 edges · 40 communities (31 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 12 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `916a7f20`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- RoomRegistry
- PeerTransfer
- file-selection.ts
- dependencies
- webrtc.ts
- Compose App Service
- dependencies
- storage.ts
- protocol/src/index.ts
- Graphify
- pairing-crypto.ts
- pages.ts
- package.json
- HashClient
- MemoryRoomStore
- store.ts
- protocol/package.json
- rooms.test.ts
- RedisRoomStore
- compilerOptions
- App.tsx
- compilerOptions
- server/src/index.ts
- server/tsconfig.json
- TransactionalSink
- protocol/tsconfig.json
- FileWindowReader
- parseRoutedEvent
- pnpm Workspace Packages
- TransferAnywhere Favicon
- hash.worker.ts
- TransferRateEstimator
- Bounded Transfer Backpressure
- env.d.ts
- SignalingClient
- FakeWebSocket

## God Nodes (most connected - your core abstractions)
1. `PeerTransfer` - 87 edges
2. `RoomRegistry` - 42 edges
3. `PeerEvents` - 26 edges
4. `RoomStore` - 20 edges
5. `SignalingClient` - 19 edges
6. `RedisRoomStore` - 18 edges
7. `MemoryRoomStore` - 18 edges
8. `App()` - 17 edges
9. `compilerOptions` - 16 edges
10. `HashClient` - 14 edges

## Surprising Connections (you probably didn't know these)
- `Project Graphify-First Rules` --semantically_similar_to--> `Existing Graph Fast Path`  [INFERRED] [semantically similar]
  AGENTS.md → .codex/skills/graphify/SKILL.md
- `Transfer Anywhere Security Model` --semantically_similar_to--> `Plaintext-Free Service Boundary`  [INFERRED] [semantically similar]
  README.md → SECURITY.md
- `Compose Caddy Service` --implements--> `Caddy HTTPS Reverse Proxy`  [INFERRED]
  docker-compose.yml → README.md
- `Compose coturn Service` --implements--> `TURN Relay Fallback`  [INFERRED]
  docker-compose.yml → README.md
- `Compose Relay Service` --implements--> `Ciphertext-Only WSS Relay`  [INFERRED]
  docker-compose.yml → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Extraction Pipeline** — _codex_skills_graphify_skill_corpus_detection_gate, _codex_skills_graphify_skill_structural_semantic_extraction, _codex_skills_graphify_skill_graph_build_and_analysis, _codex_skills_graphify_skill_manifest_and_cost_tracking [EXTRACTED 1.00]
- **Transfer Anywhere Transport Paths** — readme_direct_first_webrtc, readme_turn_fallback, readme_wss_relay [EXTRACTED 1.00]
- **Docker Compose Production Stack** — docker_compose_app_service, docker_compose_relay_service, docker_compose_redis_service, docker_compose_caddy_service, docker_compose_turn_service [EXTRACTED 1.00]
- **Favicon Visual Composition** — apps_web_public_favicon_favicon_icon, apps_web_public_favicon_teal_rounded_square, apps_web_public_favicon_white_lightning_bolt [EXTRACTED 1.00]

## Communities (40 total, 9 thin omitted)

### Community 0 - "RoomRegistry"
Cohesion: 0.11
Nodes (13): CurrentPeer, IceFactories, randomToken(), Role, RoomRegistry, send(), SocketContext, RoomRole (+5 more)

### Community 1 - "PeerTransfer"
Cohesion: 0.07
Nodes (3): ReceiveSink, PeerEvents, PeerTransfer

### Community 2 - "file-selection.ts"
Cohesion: 0.13
Nodes (19): DroppedItem, FileSelectionError, filesFromDrop(), IterableDirectoryHandle, LegacyDirectoryEntry, legacyEntries(), LegacyEntry, legacyFile() (+11 more)

### Community 3 - "dependencies"
Cohesion: 0.05
Nodes (42): dependencies, fastify, @fastify/cors, @fastify/helmet, @fastify/static, @fastify/websocket, ioredis, @transfer/protocol (+34 more)

### Community 4 - "webrtc.ts"
Cohesion: 0.07
Nodes (36): AuxiliaryLane, CancelMessage, CandidatePairStats, CandidateStats, canReuseConnectedTransport(), chooseDataLaneCount(), chooseTransferTuning(), classifyTransport() (+28 more)

### Community 5 - "Compose App Service"
Cohesion: 0.08
Nodes (36): Current AWS Deployment, Single-Host MVP Capacity, Remote State and Secrets, AWS Horizontal Scaling Guidance, Compose App Service, Compose Backend Network, Compose Caddy Service, Compose Persistent Volumes (+28 more)

### Community 6 - "dependencies"
Cohesion: 0.05
Nodes (39): dependencies, astro, @astrojs/react, @astrojs/sitemap, hash-wasm, lucide-react, qrcode, react (+31 more)

### Community 7 - "storage.ts"
Cohesion: 0.12
Nodes (9): cleanupStaleTransfers(), createReceiveSink(), IterableDirectoryHandle, RootProvider, SavedFile, startBrowserDownload(), MemoryDirectory, MemoryFileHandle (+1 more)

### Community 8 - "protocol/src/index.ts"
Cohesion: 0.06
Nodes (35): cancelTransferSchema, ClientMessage, clientMessageSchema, deviceName, encryptedSignal, IceAccess, iceAccessSchema, IceServerConfig (+27 more)

### Community 9 - "Graphify"
Cohesion: 0.07
Nodes (35): Filesystem Watch, URL Ingestion, Graph Export Formats, Token Reduction Benchmark, Extraction Confidence Taxonomy, Deterministic Node IDs, Semantic Hyperedges, Semantic Extraction Contract (+27 more)

### Community 10 - "pairing-crypto.ts"
Cohesion: 0.13
Nodes (10): decoder, deriveAesKey(), encoder, fromBase64Url(), orderedKeys(), PairingKeyAgreement, PairingSession, PairRole (+2 more)

### Community 11 - "pages.ts"
Cohesion: 0.13
Nodes (6): ContentPage, ContentSection, pageBySlug, pages, applicationSchema, breadcrumbSchema

### Community 12 - "package.json"
Cohesion: 0.07
Nodes (28): eslint, @eslint/js, globals, devDependencies, eslint, @eslint/js, globals, prettier (+20 more)

### Community 13 - "HashClient"
Cohesion: 0.10
Nodes (8): HashBatch, HashBatcher, HashClient, HashUpdateTarget, FakeWorker, WorkerRequest, WorkerReply, WorkerResult

### Community 15 - "store.ts"
Cohesion: 0.14
Nodes (11): createRoomStore(), endpointSchema, EventHandler, key, parseStoredRoom(), peerSchema, pendingPeerSchema, relaySchema (+3 more)

### Community 16 - "protocol/package.json"
Cohesion: 0.09
Nodes (21): dependencies, zod, devDependencies, tsup, typescript, vitest, exports, tsup (+13 more)

### Community 17 - "rooms.test.ts"
Cohesion: 0.22
Nodes (5): asSocket(), PUBLIC_KEY_A, PUBLIC_KEY_B, send(), TestSocket

### Community 19 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, ignoreDeprecations, isolatedModules, lib, noImplicitOverride (+9 more)

### Community 20 - "App.tsx"
Cohesion: 0.11
Nodes (20): App(), DisplayFile, FileList, Home(), JoinRequest, Mode, pairingFromLocation(), RelayPrompt (+12 more)

### Community 21 - "compilerOptions"
Cohesion: 0.08
Nodes (25): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, isolatedModules, jsx, lib, module (+17 more)

### Community 22 - "server/src/index.ts"
Cohesion: 0.06
Nodes (27): config, parsed, schema, ConcurrentPollError, HttpSignalingConnection, PollResult, SignalingBacklogError, textEncoder (+19 more)

### Community 23 - "server/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, src, ../../tsconfig.base.json (+1 more)

### Community 26 - "protocol/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, module, moduleResolution, extends, include, src, ../../tsconfig.base.json

### Community 27 - "FileWindowReader"
Cohesion: 0.33
Nodes (5): FileReadWindow, FileSliceSource, FileWindowReader, byteRange(), slice()

### Community 29 - "pnpm Workspace Packages"
Cohesion: 0.50
Nodes (4): Allowed Dependency Builds, Minimum Release Age Exclusions, pnpm Workspace Packages, Local Development Workflow

### Community 30 - "TransferAnywhere Favicon"
Cohesion: 0.67
Nodes (3): TransferAnywhere Favicon, Teal Rounded Square Background, White Lightning Bolt Symbol

### Community 36 - "SignalingClient"
Cohesion: 0.16
Nodes (8): WebSocket, MessageHandler, PollResponse, randomSessionId(), SignalingClient, StatusHandler, SocketEvent, TransportKind

## Knowledge Gaps
- **257 isolated node(s):** `name`, `version`, `private`, `type`, `dev` (+252 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `PeerTransfer` connect `PeerTransfer` to `HashClient`, `App.tsx`, `webrtc.ts`?**
  _High betweenness centrality (0.134) - this node is a cross-community bridge._
- **Why does `RoomRegistry` connect `RoomRegistry` to `rooms.test.ts`, `server/src/index.ts`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Why does `App()` connect `App.tsx` to `PeerTransfer`, `file-selection.ts`, `dependencies`, `storage.ts`, `pairing-crypto.ts`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _257 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `RoomRegistry` be split into smaller, more focused modules?**
  _Cohesion score 0.11018437225636524 - nodes in this community are weakly interconnected._
- **Should `PeerTransfer` be split into smaller, more focused modules?**
  _Cohesion score 0.07314524555903866 - nodes in this community are weakly interconnected._
- **Should `file-selection.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12923076923076923 - nodes in this community are weakly interconnected._