# Security policy

## Report a vulnerability

Do not publish exploitable details, secrets, room tokens, or user metadata in a public issue. Use the repository's private vulnerability-reporting channel when enabled, or contact the repository owner privately before disclosure.

Include the affected commit or deployment, browser and operating system, reproduction steps, impact, and whether the test used direct WebRTC or TURN. Do not access another person's room or files when testing.

## Security boundaries

Transfer Anywhere is designed so the signaling application, Redis, and TURN never receive plaintext file contents during normal operation. Browser-generated ephemeral keys protect signaling after sender approval. Direct and TURN WebRTC paths use DTLS.

The service necessarily processes connection metadata such as IP addresses, device labels supplied during pairing, room lifecycle, timing, selected route, and encrypted frame sizes. It does not provide anonymity.

The trusted computing base includes the browser, operating system, extensions, the JavaScript delivered by the HTTPS origin, and the user's verification of the displayed security code. A compromised web origin can serve malicious JavaScript and is therefore outside end-to-end protocol protection. The six-digit room code is an address, not a secret; sender approval and security-code comparison are required.

## Operational requirements

- Serve only through HTTPS/WSS and keep `ALLOWED_ORIGINS` exact.
- Generate a cryptographically random TURN secret; never commit `.env`.
- Restrict Redis and internal application ports to the private network.
- Keep dependencies, browsers, Caddy, Redis, coturn, and container hosts patched.
- Monitor rejected origins, rate and backlog closures, Redis write failures, TURN allocations, and bandwidth anomalies without logging tokens or signaling payloads.
- Run active security testing only against infrastructure you own or have explicit permission to test.
