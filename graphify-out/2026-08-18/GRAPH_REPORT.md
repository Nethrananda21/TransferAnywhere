# Graph Report - TransferAnywhere  (2026-08-18)

## Corpus Check
- 162 files · ~125,272 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2771 nodes · 3682 edges · 182 communities (152 shown, 30 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 29 edges (avg confidence: 0.66)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `916a7f20`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- RoomRegistry
- PeerEvents
- file-selection.ts
- dependencies
- webrtc.ts
- Compose App Service
- dependencies
- storage.ts
- protocol/src/index.ts
- Graphify
- pairing-crypto.ts
- []
- package.json
- HashClient
- MemoryRoomStore
- rooms.ts
- protocol/package.json
- rooms.test.ts
- store.ts
- compilerOptions
- App.tsx
- compilerOptions
- server/src/index.ts
- server/tsconfig.json
- TransactionalSink
- protocol/tsconfig.json
- FileWindowReader
- gray
- pnpm Workspace Packages
- TransferAnywhere Favicon
- hash.worker.ts
- TransferRateEstimator
- Bounded Transfer Backpressure
- env.d.ts
- SignalingClient
- BM25
- Tailwind CSS Utility Reference
- slide_search_core.py
- Brand Guidelines v1.0
- Design
- Canvas Design System
- spacing
- Form & Input Components
- Tailwind CSS Responsive Design
- Typography Specifications
- Logo Usage Rules
- Component Specifications
- shadcn/ui Accessibility Patterns
- TestTailwindConfigGenerator
- AllFileGo Page Details
- html-token-validator.py
- radius
- Asset Approval Checklist
- Logo AI Prompt Engineering
- Color Palette Management
- CIP Deliverable Guide
- BM25
- States and Variants
- UI Styling Skill
- Workflow
- Design System
- Tailwind CSS Customization
- input
- PeerTransfer
- padding-y
- Routing by Task Type
- generate-slide.py
- shadcn/ui Theming & Customization
- TailwindConfigGenerator
- .resume
- Asset Organization Guide
- Primary Color Meanings
- Core Logo Types
- color
- main
- md
- Brand Consistency Checklist
- CIP Mockup Prompt Engineering
- Color Semantics
- fetch-background.py
- TestShadcnInstaller
- Design Principles
- Design Principles
- icon/generate.py
- fontSize
- .add_components
- CIP Design Reference
- Icon Design Reference
- Copywriting Formulas
- Copywriting Formulas
- Banner Design - Multi-Format Creative Banner System
- Messaging Framework
- Brand Voice Framework
- extract-colors.cjs
- validate-asset.cjs
- Layout Patterns
- Tailwind Integration
- Layout Patterns
- ShadcnInstaller
- destructive
- .close
- RoomStore
- update.md
- Logo Design Reference
- Token Architecture
- design-tokens-starter.json
- Primitive Tokens
- validate-tokens.cjs
- card
- test_tailwind_config_gen.py
- Core Visual Elements
- inject-brand-context.cjs
- CIP Design Style Guide
- embed-tokens.cjs
- primitive
- patch
- none
- .sendFiles
- Brand
- Slide Strategies
- logo/generate.py
- Component Tokens
- generate-tokens.cjs
- button
- Slide Strategies
- ._base_config
- sync-brand-to-tokens.cjs
- _run
- xl
- Protection is applied before, during, and after the transfer.
- ._generate_javascript
- Send files. Skip the cloud.
- Slides Reference
- HTML Slide Template
- HTML Slide Template
- Large files move as bounded chunks, not as one in-memory object.
- A focused transfer tool, with fewer moving parts.
- The server introduces the browsers. The file takes the direct path.
- shadow
- Slides
- Pair the devices, approve the receiver, then transfer.
- Use the service lawfully and verify the device you approve.
- Brand Guidelines Template
- Compare browser, cloud, and app-based file transfer
- radius
- lg
- Operational metadata and file contents are handled differently.
- Coordination reaches AllFileGo. File contents do not.
- Same Wi-Fi helps only when the network allows devices to reach each other.
- Browser support and practical limitations
- Transfer-session wording
- PAGE_CONTENT.md
- $type
- test_sync_brand_to_tokens.py
- main
- destructive-foreground
- muted
- primary-foreground
- secondary-foreground
- ring
- .__init__
- slides-create.md
- create.md
- .test_add_components_no_config
- .test_add_components_dry_run
- .test_list_installed_no_config
- .test_init_dry_run
- .test_add_components_no_components
- .test_recommend_plugins
- .test_recommend_plugins_nextjs
- .test_init_default_typescript
- .test_generate_javascript_config
- .test_generate_config_with_colors
- .test_validate_config_valid
- .test_write_config_invalid_path
- .test_full_configuration_typescript
- .test_base_config_structure
- .test_default_content_paths_react

## God Nodes (most connected - your core abstractions)
1. `PeerTransfer` - 87 edges
2. `TailwindConfigGenerator` - 58 edges
3. `RoomRegistry` - 42 edges
4. `TestTailwindConfigGenerator` - 35 edges
5. `ShadcnInstaller` - 34 edges
6. `TestShadcnInstaller` - 26 edges
7. `PeerEvents` - 26 edges
8. `AllFileGo Page Details` - 22 edges
9. `RoomStore` - 20 edges
10. `SignalingClient` - 19 edges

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

## Communities (182 total, 30 thin omitted)

### Community 0 - "RoomRegistry"
Cohesion: 0.25
Nodes (4): RoomRegistry, RoomRole, StoredPeer, StoredRoom

### Community 2 - "file-selection.ts"
Cohesion: 0.13
Nodes (19): DroppedItem, FileSelectionError, filesFromDrop(), IterableDirectoryHandle, LegacyDirectoryEntry, legacyEntries(), LegacyEntry, legacyFile() (+11 more)

### Community 3 - "dependencies"
Cohesion: 0.05
Nodes (42): dependencies, fastify, @fastify/cors, @fastify/helmet, @fastify/static, @fastify/websocket, ioredis, @transfer/protocol (+34 more)

### Community 4 - "webrtc.ts"
Cohesion: 0.07
Nodes (32): AuxiliaryLane, CancelMessage, CandidatePairStats, CandidateStats, canReuseConnectedTransport(), chooseDataLaneCount(), chooseTransferTuning(), classifyTransport() (+24 more)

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

### Community 11 - "[]"
Cohesion: 0.11
Nodes (14): [], string, ComparisonCell, ComparisonProvider, comparisonProviders, comparisonReviewedAt, ComparisonRow, comparisonRows (+6 more)

### Community 12 - "package.json"
Cohesion: 0.07
Nodes (28): eslint, @eslint/js, globals, devDependencies, eslint, @eslint/js, globals, prettier (+20 more)

### Community 13 - "HashClient"
Cohesion: 0.10
Nodes (8): HashBatch, HashBatcher, HashClient, HashUpdateTarget, FakeWorker, WorkerRequest, WorkerReply, WorkerResult

### Community 15 - "rooms.ts"
Cohesion: 0.20
Nodes (12): config, parsed, schema, CurrentPeer, IceFactories, Role, SocketContext, StoredPendingPeer (+4 more)

### Community 16 - "protocol/package.json"
Cohesion: 0.09
Nodes (21): dependencies, zod, devDependencies, tsup, typescript, vitest, exports, tsup (+13 more)

### Community 17 - "rooms.test.ts"
Cohesion: 0.22
Nodes (5): asSocket(), PUBLIC_KEY_A, PUBLIC_KEY_B, send(), TestSocket

### Community 18 - "store.ts"
Cohesion: 0.08
Nodes (11): endpointSchema, EventHandler, key, parseRoutedEvent(), parseStoredRoom(), peerSchema, pendingPeerSchema, RedisRoomStore (+3 more)

### Community 19 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, ignoreDeprecations, isolatedModules, lib, noImplicitOverride (+9 more)

### Community 20 - "App.tsx"
Cohesion: 0.11
Nodes (19): DisplayFile, FileList, Home(), JoinRequest, Mode, pairingFromLocation(), RelayPrompt, RUNNING_PAUSE_STATE (+11 more)

### Community 21 - "compilerOptions"
Cohesion: 0.08
Nodes (25): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, isolatedModules, jsx, lib, module (+17 more)

### Community 22 - "server/src/index.ts"
Cohesion: 0.08
Nodes (21): ConcurrentPollError, HttpSignalingConnection, PollResult, SignalingBacklogError, textEncoder, app, httpSignalingCleanup, httpSignalingConnections (+13 more)

### Community 23 - "server/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, types, extends, include, src, ../../tsconfig.base.json (+1 more)

### Community 26 - "protocol/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, module, moduleResolution, extends, include, src, ../../tsconfig.base.json

### Community 27 - "FileWindowReader"
Cohesion: 0.33
Nodes (5): FileReadWindow, FileSliceSource, FileWindowReader, byteRange(), slice()

### Community 28 - "gray"
Cohesion: 0.05
Nodes (53): $type, $value, $type, $value, $type, $value, $type, $value (+45 more)

### Community 29 - "pnpm Workspace Packages"
Cohesion: 0.50
Nodes (4): Allowed Dependency Builds, Minimum Release Age Exclusions, pnpm Workspace Packages, Local Development Workflow

### Community 30 - "TransferAnywhere Favicon"
Cohesion: 0.67
Nodes (3): TransferAnywhere Favicon, Teal Rounded Square Background, White Lightning Bolt Symbol

### Community 36 - "SignalingClient"
Cohesion: 0.10
Nodes (9): WebSocket, MessageHandler, PollResponse, randomSessionId(), SignalingClient, StatusHandler, FakeWebSocket, SocketEvent (+1 more)

### Community 37 - "BM25"
Cohesion: 0.07
Nodes (42): BM25, detect_domain(), get_cip_brief(), _load_csv(), Load CSV and return list of dicts, Core search function using BM25, Auto-detect the most relevant domain from query, Main search function with auto-domain detection (+34 more)

### Community 40 - "Tailwind CSS Utility Reference"
Cohesion: 0.05
Nodes (43): Arbitrary Values, Aspect Ratio, Background Colors, Border Color, Border Radius, Border Style, Border Width, Borders (+35 more)

### Community 41 - "slide_search_core.py"
Cohesion: 0.09
Nodes (36): format_context(), format_result(), main(), Format a single search result for display, Format contextual recommendations for display., BM25, calculate_pattern_break(), detect_domain() (+28 more)

### Community 42 - "Brand Guidelines v1.0"
Cohesion: 0.05
Nodes (37): 1. Color Palette, 2. Typography, 3. Logo Usage, 4. Voice & Tone, 5. Imagery Guidelines, 6. Design Components, Accessibility, AI Image Generation (+29 more)

### Community 43 - "Design"
Cohesion: 0.06
Nodes (35): Banner Design (Built-in), Banner: Design Rules, Banner: Quick Size Reference, Banner: Top Art Styles, Banner: Workflow, CIP Design (Built-in), CIP: Generate Brief, CIP: Generate Mockups (+27 more)

### Community 44 - "Canvas Design System"
Cohesion: 0.06
Nodes (35): 1. Visual Communication First, 2. Minimal Text Integration, 3. Expert Craftsmanship, 4. Systematic Patterns, Analog Meditation, Approach, Canvas Boundaries, Canvas Design System (+27 more)

### Community 45 - "spacing"
Cohesion: 0.06
Nodes (34): $type, $value, $type, $value, $type, $value, $type, $value (+26 more)

### Community 46 - "Form & Input Components"
Cohesion: 0.06
Nodes (32): Accordion, Alert, Alert Dialog, Avatar, Badge, Button, Card, Checkbox (+24 more)

### Community 47 - "Tailwind CSS Responsive Design"
Cohesion: 0.06
Nodes (32): 1. Mobile-First Design, 2. Consistent Breakpoint Usage, 3. Test at Breakpoint Boundaries, 4. Use Container for Content Width, 5. Progressive Enhancement, 6. Avoid Too Many Breakpoints, Best Practices, Breakpoint System (+24 more)

### Community 48 - "Typography Specifications"
Cohesion: 0.06
Nodes (30): Accessibility, Base System, Best Practices, Clean & Modern, Common Font Pairings, Contrast Requirements, CSS Implementation, Editorial (+22 more)

### Community 49 - "Logo Usage Rules"
Cohesion: 0.07
Nodes (28): Absolute Don'ts, Approved Backgrounds, Before Using Logo, Clear Space, Co-branding, Color Rules, Color Usage, Color Variants (+20 more)

### Community 50 - "Component Specifications"
Cohesion: 0.07
Nodes (28): Alert, Anatomy, Anatomy, Anatomy, Anatomy, Anatomy, Badge, Button (+20 more)

### Community 51 - "shadcn/ui Accessibility Patterns"
Cohesion: 0.07
Nodes (28): Accordion, Alert, ARIA Labels, Checkbox and Radio, Color Contrast, Command Palette Navigation, Component-Specific Patterns, Dialog/Modal Navigation (+20 more)

### Community 52 - "TestTailwindConfigGenerator"
Cohesion: 0.07
Nodes (15): Test adding colors multiple times., Test adding full color palette., Test adding custom breakpoints., Test TailwindConfigGenerator class., Test generating TypeScript configuration., Test generating config with plugins., Test validating config with no content paths., Test validating config with empty theme extensions. (+7 more)

### Community 53 - "AllFileGo Page Details"
Cohesion: 0.07
Nodes (26): About page, AllFileGo Page Details, Browser compatibility page, Browser-to-browser file transfer page, Connection classifications, Direct connection, Homepage, How it works page (+18 more)

### Community 54 - "html-token-validator.py"
Cohesion: 0.14
Nodes (24): get_context(), is_allowed_exception(), is_allowed_rgba(), is_inside_block(), load_css_variables(), main(), print_result(), print_summary() (+16 more)

### Community 55 - "radius"
Cohesion: 0.29
Nodes (8): $type, $value, $type, $value, radius, default, full, default

### Community 56 - "Asset Approval Checklist"
Cohesion: 0.08
Nodes (25): Accessibility, Archival, Asset Approval Checklist, Automation Support, Color Compliance, Common Issues & Fixes, Content Accessibility, Content Quality (+17 more)

### Community 57 - "Logo AI Prompt Engineering"
Cohesion: 0.08
Nodes (25): Common Pitfalls, Core Prompt Structure, Detailed Brief, Eco/Sustainable, Effective Keywords by Style, Fashion Brand, Healthcare, Industry-Specific Prompts (+17 more)

### Community 58 - "Color Palette Management"
Cohesion: 0.08
Nodes (24): Accessibility Requirements, Brand Compliance Validation, Checking Contrast, Color Documentation Format, Color Extraction, Color Palette Examples, Color Palette Management, Color System Structure (+16 more)

### Community 59 - "CIP Deliverable Guide"
Cohesion: 0.08
Nodes (24): Apparel, Business Card, Car/Sedan, CIP Deliverable Guide, Core Identity, Digital Assets, Email Signature, Envelope (+16 more)

### Community 60 - "BM25"
Cohesion: 0.12
Nodes (19): BM25, detect_domain(), _load_csv(), Load CSV and return list of dicts, Core search function using BM25, Auto-detect the most relevant domain from query, Main search function with auto-domain detection, Search across all domains and combine results (+11 more)

### Community 61 - "States and Variants"
Cohesion: 0.08
Nodes (24): Accessibility, Accessibility Requirements, ARIA States, Color Contrast, Color Variants, Disabled States, Error Messages, Error States (+16 more)

### Community 62 - "UI Styling Skill"
Cohesion: 0.08
Nodes (24): Accessibility Patterns, Alternative: Tailwind-Only Setup, Best Practices, Common Patterns, Component Layer: shadcn/ui, Component Library Guide, Component + Styling Setup, Core Stack (+16 more)

### Community 63 - "Workflow"
Cohesion: 0.08
Nodes (23): Art Direction Styles (Reuse from Banner), Color & Contrast, Design Best Practices, HTML Design Rules, HTML Template Structure, Option A: Chrome Headless CLI (Recommended — zero dependencies), Option B: chrome-devtools skill, Option C: Playwright script (+15 more)

### Community 64 - "Design System"
Cohesion: 0.09
Nodes (22): Best Practices, Chart.js Integration, Command, Component Spec Pattern, Contextual Decision Flow, Decision System CSVs, Design System, Integration (+14 more)

### Community 65 - "Tailwind CSS Customization"
Cohesion: 0.09
Nodes (22): @apply Directive, Best Practices, Color Customization, Complete Tailwind Config, Configuration Examples, Content Configuration, Custom Color Palette, Custom Font Sizes (+14 more)

### Community 66 - "input"
Cohesion: 0.29
Nodes (8): padding-x, input, $type, $value, focus-ring, padding-x, $type, $value

### Community 67 - "PeerTransfer"
Cohesion: 0.11
Nodes (4): App(), ReceiveSink, isValidProgressAck(), PeerTransfer

### Community 68 - "padding-y"
Cohesion: 0.67
Nodes (4): padding-y, padding-y, $type, $value

### Community 69 - "Routing by Task Type"
Cohesion: 0.10
Nodes (19): Banner Design Tasks, Brand Identity Tasks, Component Creation, Corporate Identity Program Tasks, Design Routing Guide, Design System Migration, Icon Design Tasks, Implementation Tasks (+11 more)

### Community 70 - "generate-slide.py"
Cohesion: 0.15
Nodes (19): _e(), generate_chart_slide(), generate_cta_slide(), generate_deck(), generate_metrics_slide(), generate_problem_slide(), generate_solution_slide(), generate_testimonial_slide() (+11 more)

### Community 71 - "shadcn/ui Theming & Customization"
Cohesion: 0.10
Nodes (19): Base Color Presets, Best Practices, Color Customization, Color Format, Component Customization, CSS Variable System, Customize Styles, Customize Variants (+11 more)

### Community 72 - "TailwindConfigGenerator"
Cohesion: 0.10
Nodes (11): Generate Tailwind CSS configuration files., Add full color palette (50-950 shades) for a base color. Args: name: Color name…, TailwindConfigGenerator, Test adding custom fonts., Test adding custom spacing., Test that adding same plugin twice doesn't duplicate., Test initialization for JavaScript config., Test initialization with different frameworks. (+3 more)

### Community 73 - ".resume"
Cohesion: 0.26
Nodes (4): randomToken(), send(), RoutedEvent, SocketEndpoint

### Community 74 - "Asset Organization Guide"
Cohesion: 0.11
Nodes (18): Asset Entry (manifest.json), Asset Organization Guide, By Campaign, By Status, By Type, Cleanup Workflow, Components, Directory Structure (+10 more)

### Community 75 - "Primary Color Meanings"
Cohesion: 0.11
Nodes (18): Accessibility Considerations, Analogous, Black, Blue, Color Combinations by Industry, Color Harmony Types, Complementary, Green (+10 more)

### Community 76 - "Core Logo Types"
Cohesion: 0.11
Nodes (18): 1. Wordmark (Logotype), 2. Lettermark (Monogram), 3. Pictorial Mark (Brand Mark), 4. Abstract Mark, 5. Mascot, 6. Emblem, 7. Combination Mark, Aesthetic Styles (+10 more)

### Community 77 - "color"
Cohesion: 0.11
Nodes (19): $type, $value, background, foreground, muted-foreground, primary, primary-hover, secondary (+11 more)

### Community 78 - "main"
Cohesion: 0.11
Nodes (10): main(), Add custom font families. Args: fonts: Dict of font_type: [font_names] e.g.,…, Add custom spacing values. Args: spacing: Dict of name: value e.g., {'18':…, Add custom breakpoints. Args: breakpoints: Dict of name: width e.g., {'3xl':…, Add plugin requirements. Args: plugins: List of plugin names e.g.,…, Get plugin recommendations based on configuration. Returns: List of recommended…, Generate configuration file content. Returns: Configuration file as string, Write configuration to file. Returns: Tuple of (success, message) (+2 more)

### Community 79 - "md"
Cohesion: 0.67
Nodes (4): $type, $value, md, md

### Community 80 - "Brand Consistency Checklist"
Cohesion: 0.11
Nodes (17): Audit Frequency, Brand Consistency Checklist, Channel Audit, Collateral, Colors, Common Issues, Email, Imagery (+9 more)

### Community 81 - "CIP Mockup Prompt Engineering"
Cohesion: 0.11
Nodes (17): Apparel (Polo/T-Shirt), Base Prompt Structure, Business Card, CIP Mockup Prompt Engineering, Context Modifiers, Corporate Minimal, Deliverable-Specific Modifiers, Letterhead (+9 more)

### Community 82 - "Color Semantics"
Cohesion: 0.11
Nodes (17): Accent, Applying Semantic Tokens, Background & Foreground, Border & Ring, Color Semantics, Dark Mode Overrides, Destructive, Interactive States (+9 more)

### Community 83 - "fetch-background.py"
Cohesion: 0.17
Nodes (17): generate_css_for_background(), get_background_image(), get_curated_images(), get_overlay_css(), get_pexels_search_url(), load_backgrounds_config(), load_brand_colors(), main() (+9 more)

### Community 84 - "TestShadcnInstaller"
Cohesion: 0.12
Nodes (10): Test ShadcnInstaller class., Test adding all components without config., Test adding all components in dry run mode., Create temporary project structure., Test listing installed components when none exist., Test listing installed components when they exist., Test checking for existing shadcn config., Test getting installed components without config. (+2 more)

### Community 85 - "Design Principles"
Cohesion: 0.12
Nodes (15): 22 Art Direction Styles, Banner Sizes & Art Direction Styles Reference, Complete Banner Sizes, CTA Rules, Design Principles, Pinterest Research Queries, Print, Print Specs (+7 more)

### Community 86 - "Design Principles"
Cohesion: 0.12
Nodes (15): 22 Art Direction Styles, Banner Sizes & Art Direction Styles Reference, Complete Banner Sizes, CTA Rules, Design Principles, Pinterest Research Queries, Print, Print Specs (+7 more)

### Community 87 - "icon/generate.py"
Cohesion: 0.20
Nodes (15): apply_color(), apply_viewbox_size(), extract_svgs(), generate_batch(), generate_icon(), generate_sizes(), load_env(), main() (+7 more)

### Community 88 - "fontSize"
Cohesion: 0.12
Nodes (16): $type, $value, $type, $value, $type, $value, $type, $value (+8 more)

### Community 89 - ".add_components"
Cohesion: 0.17
Nodes (8): main(), Add all available shadcn/ui components. Args: overwrite: If True, overwrite…, List installed components. Returns: Tuple of (success, message with component…, Check if shadcn is initialized in project. Returns: True if components.json…, Get list of already installed components. Returns: List of installed component…, Read shadcn version from project package.json; fall back to a pinned default., Add shadcn/ui components. Args: components: List of component names to add…, Tests for shadcn_add.py

### Community 90 - "CIP Design Reference"
Cohesion: 0.13
Nodes (14): CIP Brief (Start Here), CIP Design Reference, Commands, Deliverable Categories, Design Styles, Detailed References, Generate Mockups, HTML Presentation Features (+6 more)

### Community 91 - "Icon Design Reference"
Cohesion: 0.13
Nodes (14): Available Styles, CLI Options, Commands, Generate Batch Variations, Generate Multiple Sizes, Generate Single Icon, Icon Categories, Icon Design Reference (+6 more)

### Community 92 - "Copywriting Formulas"
Cohesion: 0.13
Nodes (14): AIDA (Attention-Interest-Desire-Action), Before-After-Bridge, Contrast Patterns, Copywriting Formulas, Core Formulas, Cost of Inaction, FAB (Features-Advantages-Benefits), Formula-to-Slide Mapping (+6 more)

### Community 93 - "Copywriting Formulas"
Cohesion: 0.13
Nodes (14): AIDA (Attention-Interest-Desire-Action), Before-After-Bridge, Contrast Patterns, Copywriting Formulas, Core Formulas, Cost of Inaction, FAB (Features-Advantages-Benefits), Formula-to-Slide Mapping (+6 more)

### Community 94 - "Banner Design - Multi-Format Creative Banner System"
Cohesion: 0.14
Nodes (13): Art Direction Styles (Top 10), Banner Design - Multi-Format Creative Banner System, Banner Size Quick Reference, Design Rules, Prerequisites, Security, Step 1: Gather Requirements (AskUserQuestion), Step 2: Research & Art Direction (+5 more)

### Community 95 - "Messaging Framework"
Cohesion: 0.14
Nodes (13): Core Statements, Elevator Pitches, Framework Structure, Message Architecture, Message by Audience, Message Testing, Messaging Framework, Mission Statement (+5 more)

### Community 96 - "Brand Voice Framework"
Cohesion: 0.14
Nodes (13): Brand Voice Framework, Character Spectrum, Emotion Spectrum, Language Spectrum, Step 1: Define Personality Traits, Step 2: Create Voice Chart, Step 3: Context Adaptation, Tone Spectrum (+5 more)

### Community 97 - "extract-colors.cjs"
Cohesion: 0.22
Nodes (11): calculateCompliance(), colorDistance(), displayPalette(), extractHexColors(), findNearestBrandColor(), fs, generateImageMagickCommand(), hexToRgb() (+3 more)

### Community 98 - "validate-asset.cjs"
Cohesion: 0.25
Nodes (13): checkManifest(), formatBytes(), formatOutput(), fs, main(), parseFilename(), path, RULES (+5 more)

### Community 99 - "Layout Patterns"
Cohesion: 0.14
Nodes (13): Card Styles, Component Variants, CSS Structures, Feature Grid (3 columns), Layout Decision Flow, Layout Patterns, Layout Selection by Use Case, Metric Styles (+5 more)

### Community 100 - "Tailwind Integration"
Cohesion: 0.14
Nodes (13): Animation Tokens, Base Layer, Button Example, Component Classes, CSS Variables Setup, Dark Mode Toggle, HSL Format Benefits, shadcn/ui Alignment (+5 more)

### Community 101 - "Layout Patterns"
Cohesion: 0.14
Nodes (13): Card Styles, Component Variants, CSS Structures, Feature Grid (3 columns), Layout Decision Flow, Layout Patterns, Layout Selection by Use Case, Metric Styles (+5 more)

### Community 102 - "ShadcnInstaller"
Cohesion: 0.14
Nodes (8): Handle shadcn/ui component installation., ShadcnInstaller, Test adding components that are already installed., Test initialization with default project root., Test initialization with custom project root., Test checking for non-existent shadcn config., Test getting installed components when none exist., Test getting installed components when files exist.

### Community 103 - "destructive"
Cohesion: 0.67
Nodes (3): destructive, $type, $value

### Community 106 - "update.md"
Cohesion: 0.15
Nodes (12): Color Presets, Examples, Files Modified, Important, Overview, Skills Used, Step 1: Gather Brand Input, Step 2: Update Brand Guidelines (+4 more)

### Community 107 - "Logo Design Reference"
Cohesion: 0.15
Nodes (12): Available Styles, Color Psychology, Commands, Design Brief (Start Here), Detailed References, Generate Logo, Industry Defaults, Logo Design Reference (+4 more)

### Community 108 - "Token Architecture"
Cohesion: 0.15
Nodes (12): Categories, Dark Mode, File Organization, Layer 1: Primitive Tokens, Layer 2: Semantic Tokens, Layer 3: Component Tokens, Layer Overview, Migration from Flat Tokens (+4 more)

### Community 109 - "design-tokens-starter.json"
Cohesion: 0.15
Nodes (12): component, $type, $value, dark, semantic, $schema, $type, $value (+4 more)

### Community 110 - "Primitive Tokens"
Cohesion: 0.17
Nodes (11): Border Radius, Color Scales, Gray Scale, Motion / Duration, Primary Colors (Blue), Primitive Tokens, Shadows, Spacing Scale (+3 more)

### Community 111 - "validate-tokens.cjs"
Cohesion: 0.24
Nodes (11): extensions, formatReport(), fs, getFiles(), main(), parseArgs(), path, patterns (+3 more)

### Community 112 - "card"
Cohesion: 0.20
Nodes (12): $type, $value, bg, bg, padding, shadow, card, bg (+4 more)

### Community 113 - "test_tailwind_config_gen.py"
Cohesion: 0.20
Nodes (8): Tests for tailwind_config_gen.py, Reduce a generated TS/JS config to a bare assignable object so it can be handed…, Regression guard for the missing-comma bug between the ``theme`` block and…, The property preceding ``plugins`` must end with a comma (pure-Python check, so…, The emitted config parses as valid JS via ``node --check``., _strip_to_object(), TestGeneratedConfigIsValidJs, parametrize

### Community 114 - "Core Visual Elements"
Cohesion: 0.18
Nodes (10): Color Palette, Colors, Core Visual Elements, Logo, Logo, Quick Checks, Typography, Typography (+2 more)

### Community 115 - "inject-brand-context.cjs"
Cohesion: 0.31
Nodes (10): extractColorsFromTable(), extractCoreAttributes(), extractHexColors(), extractImageStyle(), extractTypography(), extractVoice(), fs, generatePromptAddition() (+2 more)

### Community 116 - "CIP Design Style Guide"
Cohesion: 0.18
Nodes (10): Bold Dynamic, CIP Design Style Guide, Classic Traditional, Color Psychology, Corporate Minimal, Fresh Modern, Luxury Premium, Modern Tech (+2 more)

### Community 117 - "embed-tokens.cjs"
Cohesion: 0.20
Nodes (9): args, extractTokens(), fs, minimal, MINIMAL_TOKENS, path, projectRoot, tokensPath (+1 more)

### Community 118 - "primitive"
Cohesion: 0.18
Nodes (11): fast, normal, slow, $type, $value, $type, $value, primitive (+3 more)

### Community 119 - "patch"
Cohesion: 0.18
Nodes (6): Test adding components with overwrite flag., Test successful component addition., Test component addition with subprocess error., Test component addition when npx is not found., Test successful addition of all components., patch

### Community 120 - "none"
Cohesion: 0.67
Nodes (4): $type, $value, none, none

### Community 122 - "Brand"
Cohesion: 0.20
Nodes (9): Brand, Brand Sync Workflow, Quick Start, References, Routing, Scripts, Subcommands, Templates (+1 more)

### Community 123 - "Slide Strategies"
Cohesion: 0.20
Nodes (9): Common Structures, Duarte Sparkline Pattern, Matching Strategy to Context, Product Demo (6 slides), Sales Pitch (9 slides), Search Commands, Slide Strategies, Strategy Selection (+1 more)

### Community 124 - "logo/generate.py"
Cohesion: 0.29
Nodes (9): enhance_prompt(), generate_batch(), generate_logo(), load_env(), main(), Enhance the logo prompt with style and industry modifiers, Generate a logo using Gemini models with image generation Args: aspect_ratio:…, Generate multiple logo variants with different styles (+1 more)

### Community 125 - "Component Tokens"
Cohesion: 0.20
Nodes (9): Alert Tokens, Badge Tokens, Button Tokens, Card Tokens, Component Tokens, Dialog/Modal Tokens, Input Tokens, Table Tokens (+1 more)

### Community 126 - "generate-tokens.cjs"
Cohesion: 0.36
Nodes (9): flattenTokens(), fs, generateCSS(), generateTailwind(), main(), parseArgs(), path, resolveReference() (+1 more)

### Community 127 - "button"
Cohesion: 0.20
Nodes (10): fg, font-size, hover-bg, button, $type, $value, $type, $value (+2 more)

### Community 128 - "Slide Strategies"
Cohesion: 0.20
Nodes (9): Common Structures, Duarte Sparkline Pattern, Matching Strategy to Context, Product Demo (6 slides), Sales Pitch (9 slides), Search Commands, Slide Strategies, Strategy Selection (+1 more)

### Community 129 - "._base_config"
Cohesion: 0.22
Nodes (6): Path, Initialize generator. Args: typescript: If True, generate .ts config, else .js…, Determine default output path., Create base configuration structure., Get default content paths for framework., Any

### Community 130 - "sync-brand-to-tokens.cjs"
Cohesion: 0.33
Nodes (8): adjustBrightness(), { execFileSync }, extractColorsFromMarkdown(), fs, generateColorScale(), main(), path, updateDesignTokens()

### Community 131 - "_run"
Cohesion: 0.28
Nodes (8): Path, Regression tests for validate-tokens.cjs. The validator used to skip any line…, A hardcoded hex on the same line as a var() token is still a violation., A line that references only tokens produces no false positives., _run(), test_flags_hardcoded_hex_sharing_line_with_token(), test_token_only_line_reports_no_violation(), CompletedProcess

### Community 132 - "xl"
Cohesion: 0.67
Nodes (4): xl, xl, $type, $value

### Community 134 - "Protection is applied before, during, and after the transfer."
Cohesion: 0.17
Nodes (12): Before file data moves, During and after transfer, Encrypted transport, How AllFileGo protects a transfer, Privacy, Protection is applied before, during, and after the transfer., Related information, Security-code check (+4 more)

### Community 135 - "._generate_javascript"
Cohesion: 0.29
Nodes (4): Generate TypeScript configuration., Generate JavaScript configuration., Format plugins array for config. Validates each plugin name against a strict…, Add indentation to JSON string.

### Community 136 - "Send files. Skip the cloud."
Cohesion: 0.18
Nodes (11): Approve the receiver, Browser-to-browser file transfer, Choose a transfer guide, Direct file transfer, Receive files, Select and pair, Send files, Send files. Skip the cloud. (+3 more)

### Community 137 - "Slides Reference"
Cohesion: 0.29
Nodes (6): Key Features, Knowledge Base, Slides Reference, Usage, When to Use, Workflow

### Community 138 - "HTML Slide Template"
Cohesion: 0.29
Nodes (6): Animation Classes, Background Images, Base Structure, Chart.js Integration, CSS Variables Reference, HTML Slide Template

### Community 139 - "HTML Slide Template"
Cohesion: 0.29
Nodes (6): Animation Classes, Background Images, Base Structure, Chart.js Integration, CSS Variables Reference, HTML Slide Template

### Community 140 - "Large files move as bounded chunks, not as one in-memory object."
Cohesion: 0.18
Nodes (11): Completion is transactional, File transfer without cloud storage, Large files move as bounded chunks, not as one in-memory object., Read, Related information, Send large files without uploading them first, Streaming pipeline, Transfer (+3 more)

### Community 141 - "A focused transfer tool, with fewer moving parts."
Cohesion: 0.20
Nodes (10): A focused transfer tool, with fewer moving parts., Approval required, Bounded memory, Direct-first, Honest limits, Move files without an account or cloud upload, Product principles, Related information (+2 more)

### Community 142 - "The server introduces the browsers. The file takes the direct path."
Cohesion: 0.20
Nodes (10): AllFileGo server, Connection map, From connection to completion, From selection to approval, How AllFileGo works, Receiver browser, Related information, Security (+2 more)

### Community 143 - "shadow"
Cohesion: 0.47
Nodes (6): sm, shadow, sm, sm, $type, $value

### Community 144 - "Slides"
Cohesion: 0.33
Nodes (5): References (Knowledge Base), Routing, Slides, Subcommands, When to Use

### Community 145 - "Pair the devices, approve the receiver, then transfer."
Cohesion: 0.20
Nodes (10): Approve, File transfer comparison, How a transfer starts, Pair the devices, approve the receiver, then transfer., Related information, Send files directly from one browser to another, Share, Three-step transfer (+2 more)

### Community 146 - "Use the service lawfully and verify the device you approve."
Cohesion: 0.20
Nodes (10): At a glance, Expect network limits, Page not found, Protect the pairing, Related information, Service availability, Share only authorized files, Terms of use (+2 more)

### Community 148 - "Brand Guidelines Template"
Cohesion: 0.40
Nodes (4): Brand Guidelines Template, Document Structure, Extractable Fields, Usage

### Community 149 - "Compare browser, cloud, and app-based file transfer"
Cohesion: 0.29
Nodes (7): Choose by transfer method, Compare browser, cloud, and app-based file transfer, Compare the transfer path, limits, privacy, setup, compatibility, and recovery., Decision table, How to read the comparison, Local file transfer, Related information

### Community 150 - "radius"
Cohesion: 0.60
Nodes (5): radius, radius, radius, $type, $value

### Community 151 - "lg"
Cohesion: 0.60
Nodes (5): lg, $type, $value, lg, lg

### Community 152 - "Operational metadata and file contents are handled differently."
Cohesion: 0.22
Nodes (9): About, Connection metadata, File contents, File data and room state, Network metadata, Operational metadata and file contents are handled differently., Processing boundary, Related information (+1 more)

### Community 153 - "Coordination reaches AllFileGo. File contents do not."
Cohesion: 0.22
Nodes (9): AllFileGo service, Approved browsers, Browser compatibility, Coordination reaches AllFileGo. File contents do not., Data boundary, Move files without placing a copy in cloud storage, Related information, What peer-to-peer does not hide (+1 more)

### Community 154 - "Same Wi-Fi helps only when the network allows devices to reach each other."
Cohesion: 0.22
Nodes (9): Direct internet, How AllFileGo reports the path, Large file transfer, Local network, Related information, Route comparison, Same Wi-Fi helps only when the network allows devices to reach each other., Transfer files across the same Wi-Fi or LAN (+1 more)

### Community 155 - "Browser support and practical limitations"
Cohesion: 0.29
Nodes (7): Browser support and practical limitations, Capability matrix, Capability overview, Core transfer works broadly. File-system controls remain browser-specific., How AllFileGo works, Related information, Why the tab should stay visible

### Community 156 - "Transfer-session wording"
Cohesion: 0.29
Nodes (7): Connection wording, Destination and completion wording, Direct-route assistance, Pairing and approval, Service state, Transfer-session wording, Transfer state

### Community 157 - "PAGE_CONTENT.md"
Cohesion: 0.40
Nodes (4): AllFileGo Page Content, Homepage, Shared wording, That page does not exist

### Community 158 - "$type"
Cohesion: 0.60
Nodes (5): $type, $value, border, border, border

### Community 161 - "destructive-foreground"
Cohesion: 0.67
Nodes (3): destructive-foreground, $type, $value

### Community 162 - "muted"
Cohesion: 0.67
Nodes (3): muted, $type, $value

### Community 163 - "primary-foreground"
Cohesion: 0.67
Nodes (3): primary-foreground, $type, $value

### Community 164 - "secondary-foreground"
Cohesion: 0.67
Nodes (3): secondary-foreground, $type, $value

### Community 165 - "ring"
Cohesion: 0.67
Nodes (3): ring, $type, $value

## Knowledge Gaps
- **1266 isolated node(s):** `fs`, `path`, `fs`, `path`, `fs` (+1261 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **30 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `PeerTransfer` connect `PeerTransfer` to `PeerEvents`, `webrtc.ts`, `.close`, `HashClient`, `App.tsx`, `.sendFiles`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `RoomRegistry` connect `RoomRegistry` to `.resume`, `RoomStore`, `rooms.ts`, `rooms.test.ts`, `server/src/index.ts`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Why does `App()` connect `PeerTransfer` to `PeerEvents`, `file-selection.ts`, `dependencies`, `storage.ts`, `pairing-crypto.ts`, `App.tsx`?**
  _High betweenness centrality (0.010) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `TailwindConfigGenerator` (e.g. with `TestGeneratedConfigIsValidJs` and `TestTailwindConfigGenerator`) actually correct?**
  _`TailwindConfigGenerator` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `fs`, `path`, `fs` to the rest of the system?**
  _1266 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `file-selection.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12923076923076923 - nodes in this community are weakly interconnected._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.046511627906976744 - nodes in this community are weakly interconnected._