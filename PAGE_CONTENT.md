# AllFileGo Page Content

## Shared wording

AllFileGo

How it works

Security

Compatibility

Send files

About

Privacy

Terms

Direct browser file transfer without cloud file storage.

## Homepage

Direct by default

# Send files. Skip the cloud.

Device-to-device file transfer in your browser. No account, prior upload, or installation required.

- Uses local network when available
- SHA-256 verified
- Bounded memory use

### Send files

Drop files or a folder here

Drop to start

Any file type, up to 100 files.

- Choose files
- Choose folder

Nothing leaves this device until you approve a receiver.

### Receive files

Join with a room code

Device name

000 000

Connect

### Direct file transfer

## The server coordinates. Your browsers transfer.

AllFileGo uses its service for short-lived connection signaling. File contents travel over the WebRTC path selected between the two approved browsers and are verified before the receiver finalizes them.

### Select and pair

Choose files, then share the QR code, private link, or six-digit room code.

### Approve the receiver

Compare the security code and approve the requesting device before data moves.

### Transfer and verify

Files stream in bounded chunks and are committed only after SHA-256 verification.

### Choose a transfer guide

- Browser-to-browser transfer — How direct pairing and transfer work
- Same Wi-Fi transfer — Understand local routes and speed
- Sending large files — Storage, verification, and interruption handling
- Transfer without cloud storage — Know where your file data travels

### What can limit a transfer

Both devices must stay connected. Some restrictive networks cannot form a direct path, and mobile browsers may suspend background tabs. Speed is bounded by the slower device, network route, browser, and storage path.

Review browser compatibility

## Transfer-session wording

### Service state

- Service ready
- Connecting
- Preparing transfer controls
- Direct and encrypted peer-to-peer. TURN relay is currently disabled.

### Pairing and approval

- Creating a private room
- Share this private transfer
- Scan the QR code
- Copy private link
- Copy room code
- Pairing must begin within 10 minutes
- Connection request received
- Compare the security code
- Approve receiver
- Deny receiver
- Waiting for sender approval
- Confirm that the same code appears on the sending device

### Transfer state

- Waiting for a receiver
- Connecting to the approved receiver
- Waiting for the other device
- Connected to the other device
- Transfer active
- Paused
- Resume transfer
- Paused on other device
- Other device is in background
- Recovering connection
- Stop transfer
- Transfer stopped
- Transfer interrupted
- Finished
- All files received and verified
- Receiver-confirmed transfer progress
- Measuring…
- Partially received data was discarded.

### Connection wording

- Checking file route
- Local network (file data stays local)
- Direct connection (internet may be used)
- Internet relay (data usage applies)

### Direct-route assistance

Direct route needs help

- The other device suggests an encrypted relay
- The direct transfer stopped making progress
- The direct connection could not be established reliably

A TURN relay can pass restrictive networks. File data remains end-to-end encrypted and is not stored, but it will travel through our relay and use internet data on both devices.

- Keep trying direct
- Try encrypted relay

### Destination and completion wording

- Receive through browser Downloads
- Choose destination folder
- Choose where to save the files
- Files are saved only after verification
- Complete and verified
- Download
- Close transfer

## Browser-to-browser file transfer

Browser-to-browser transfer

# Send files directly from one browser to another

AllFileGo connects two modern browsers with WebRTC. Its server coordinates the connection. File contents travel over the peer-to-peer path selected by the browsers and are never uploaded to AllFileGo storage.

### Three-step transfer

## Pair the devices, approve the receiver, then transfer.

### Share

Use the QR code, private link, or six-digit room code.

### Approve

Compare the security code and accept the requesting device.

### Transfer

Files stream through the WebRTC route and are verified on receipt.

### How a transfer starts

Choose files or a folder on the sending device. AllFileGo creates a six-digit room code, QR code, and private share link. The receiver joins, and the sender must approve that device before file details or data are sent.

Both browser tabs must remain available until the transfer completes. Mobile operating systems can suspend background tabs, so keeping the transfer visible is the most reliable option.

### What direct means

On the same LAN, WebRTC can select a private network candidate so file data stays on that local path. Across different networks, the browsers may still connect directly over the internet. The application server handles signaling on both routes and never carries file payloads.

- No account or installation
- Sender approval before transfer
- Streaming SHA-256 integrity verification
- Pause, resume, stop, and reconnect handling

### Related information

- Compare browser, cloud, and app-based file transfer
- Transfer files across the same Wi-Fi or LAN
- How AllFileGo protects a transfer
- How AllFileGo works

## File transfer comparison

File transfer comparison

# Compare browser, cloud, and app-based file transfer

AllFileGo is a live browser-to-browser transfer tool. WeTransfer, Send Anywhere, and Google Drive use different combinations of direct transfer, temporary server storage, cloud storage, web access, and native apps. The right choice depends on whether both devices are online together and whether a cloud copy is acceptable.

### Decision table

## Compare the transfer path, limits, privacy, setup, compatibility, and recovery.

No service is best for every transfer. Use this table to choose between a live direct transfer and a stored cloud link.

| Decision factor | AllFileGo | WeTransfer | Send Anywhere | Google Drive |
| --- | --- | --- | --- | --- |
| Transfer speed | ↔ Direct browser path; uses the local network when WebRTC selects a local route. | Upload, then download; internet upload and download speeds set the pace. | Transfer-mode dependent; key transfers are live, while other modes may use server storage. | Upload, then download; a cloud upload completes before recipient download. |
| File size | No fixed service byte cap; browser, destination, network, and a 100-file cap apply. | Free: 3 GB total; up to 10 transfers or 3 GB in a rolling 30-day window. | Depends on method; key: 50 GB, free link or device transfer: 10 GB. | Up to 5 TB per file; storage quota applies and personal accounts include 15 GB free. |
| Privacy | ◉ No AllFileGo cloud copy; file payloads stay on the browser-to-browser path. | Encrypted cloud copy; encrypted in transit and at rest and stored in the EU or US. | Depends on method; key transfers are not stored while other modes may store files temporarily. | Cloud stored; kept in the sender's Google Account until removed. |
| Setup | ⚡ Browser, no account; both devices open the site and the sender approves the receiver. | Web or mobile app; the free plan uses an account and recipients open a link. | Web or app; links work in browsers and mobile key transfers require the app. | Google Account to upload; shared-link access follows the owner's permission settings. |
| Device compatibility | ▣ Modern browsers; desktop and mobile browsers with file-system controls that vary. | Web plus mobile apps; browser transfers plus Android and iOS apps. | Web plus native apps; desktop and mobile support varies by transfer method. | Web plus native apps; web, desktop, Android, and iOS apps. |
| Reliability | Live recovery; pause, resume, and bounded reconnect while both tabs stay available. | Stored download window; recipients can retry while the cloud transfer remains active. | Depends on method; key transfer is live and free links remain available up to 48 hours. | Persistent cloud file; recipients can retry while the file and permission remain available. |

Speed is not ranked: no shared benchmark can represent every device and network. AllFileGo speed is bounded by the slower device, browser, storage path, and negotiated route.

Facts reviewed 18 August 2026. Plans and product behavior can change.

### Choose by transfer method

Choose AllFileGo when the sender and receiver can stay online together and you do not want AllFileGo to store a cloud copy. A stored-link service is often a better fit when the recipient needs to download later or the two networks cannot establish a direct WebRTC route.

- Direct and live: both devices participate at the same time
- Temporary upload: the service stores a time-limited download copy
- Cloud drive: the file remains in account storage until it is removed

### How to read the comparison

The table uses current public product documentation and factual transfer behavior rather than assigning a universal winner. Speed is not ranked because results depend on the sender upload, receiver download, local Wi-Fi, route latency, browser, device, storage, and service infrastructure.

Plan limits and product behavior can change. The review date and source links appear beside the table so exact values can be checked before a large or sensitive transfer.

### Related information

- Send files directly from one browser to another
- Move files without placing a copy in cloud storage
- Send large files without uploading them first
- Browser support and practical limitations

## Local file transfer

Local network transfer

# Transfer files across the same Wi-Fi or LAN

When both devices can reach each other on the local network, WebRTC normally selects a local candidate pair. File payloads then travel between the browsers across that network instead of through AllFileGo infrastructure.

### Route comparison

## Same Wi-Fi helps only when the network allows devices to reach each other.

### Local network

File data moves between the two browsers through the LAN or hotspot.

Usually the lowest latency

### Direct internet

If a private route is unavailable, WebRTC may establish a direct public route.

Limited by upload and path quality

Common blockers: guest-network isolation, managed Wi-Fi policy, weak signal, congestion, and battery-saving modes.

### What controls local speed

A fast internet speed test does not measure device-to-device Wi-Fi capacity. Local performance depends on signal quality, access-point client isolation, radio congestion, device CPU, browser implementation, storage speed, and whether the hotspot permits clients to communicate directly.

For a controlled test, keep both devices awake, use a current browser, avoid battery-saver mode, and place them near the access point. A managed hostel, college, or guest network may block local clients even when both devices show the same Wi-Fi name.

### How AllFileGo reports the path

The transfer screen labels a verified private-network route as local. A generic direct route is labeled separately because browsers do not expose enough information to promise that every direct candidate remains inside the LAN.

### Related information

- Browser support and practical limitations
- Send files directly from one browser to another
- How AllFileGo works

## Large file transfer

Large file transfer

# Send large files without uploading them first

AllFileGo streams bounded chunks through WebRTC. It does not load the complete file into memory or keep a temporary server copy. The receiving browser and destination still determine the practical file-size limit.

### Streaming pipeline

## Large files move as bounded chunks, not as one in-memory object.

### Read

A bounded window is read from the source.

### Transfer

Backpressure limits queued DataChannel data.

### Write

The receiver stages bytes at the destination.

### Verify

Length and SHA-256 must match before completion.

### What a large transfer needs

The sender and receiver must remain online at the same time. This is a live transfer, not a stored download link. The slowest practical part of the path sets the transfer ceiling: sender read and upload capacity, network route, receiver processing, and destination write speed all matter.

- Keep both devices awake and the browser available
- Choose a destination folder where supported
- Allow the SHA-256 verification step to finish
- Use resume after a short network interruption instead of restarting

### Completion is transactional

Received data is staged while it is incomplete. AllFileGo finalizes a file only after all bytes arrive and its SHA-256 digest matches the sender manifest. A stopped or failed partial transfer is discarded rather than presented as a complete download.

### Related information

- Browser support and practical limitations
- How AllFileGo protects a transfer
- Move files without placing a copy in cloud storage

## File transfer without cloud storage

File privacy

# Move files without placing a copy in cloud storage

AllFileGo does not accept file uploads. Its server exchanges the short-lived messages browsers need to discover and negotiate a WebRTC connection; file contents use the resulting browser-to-browser DataChannel.

### Data boundary

## Coordination reaches AllFileGo. File contents do not.

### AllFileGo service

Signaling only

- Room state
- Approval requests
- Connection negotiation

### Approved browsers

File path

- Filenames and manifests
- File bytes
- Integrity results

### What the server processes

Coordination includes room state, approval requests, public pairing material, encrypted signaling payloads, and connection health. Rooms expire automatically. Filenames and file bytes are not stored in the signaling database.

### What peer-to-peer does not hide

Network participants and infrastructure providers can observe connection metadata such as IP addresses and traffic volume even though WebRTC encrypts DataChannel contents. An approved receiver receives and can keep the files.

AllFileGo currently uses direct connections only. Some restrictive NAT or firewall combinations can therefore prevent a connection rather than silently relaying file data through a server.

### Related information

- What AllFileGo processes
- How AllFileGo protects a transfer
- How AllFileGo works

## Browser compatibility

Compatibility

# Browser support and practical limitations

Current Chrome, Edge, Firefox, and Safari releases support WebRTC DataChannels. Folder APIs, destination selection, background execution, and large-file behavior still differ by browser and operating system.

### Capability matrix

## Core transfer works broadly. File-system controls remain browser-specific.

Scroll horizontally to compare all browsers.

| Capability | Chrome / Edge | Firefox | Safari |
| --- | --- | --- | --- |
| WebRTC file transfer | Supported | Supported | Supported |
| Choose destination folder | Platform dependent | Not generally available | Not generally available |
| Background continuity | Not guaranteed | Not guaranteed | Not guaranteed |
| Large-file handling | Destination dependent | Destination dependent | Destination dependent |

### Capability overview

Chrome and Edge can provide folder destinations through the File System Access API where the platform supports it. Firefox and Safari can receive ordinary files through browser downloads but may not expose the same transactional folder controls.

- File selection: supported in current major browsers
- WebRTC DataChannels: supported in current major browsers
- Direct folder destination: browser and platform dependent
- Background continuity: not guaranteed, especially on mobile

### Why the tab should stay visible

Browsers are allowed to throttle timers or suspend pages that are hidden, backgrounded, or affected by battery-saving policies. A normal browser download can continue in native browser code; a peer-to-peer web application still depends on its page and JavaScript execution context.

### Related information

- Send large files without uploading them first
- Transfer files across the same Wi-Fi or LAN
- How AllFileGo works

## How AllFileGo works

Architecture

# How AllFileGo works

AllFileGo uses its server to coordinate two browsers, then sends file contents over WebRTC. The server can connect and authenticate the browsers without receiving the files.

### Connection map

## The server introduces the browsers. The file takes the direct path.

### AllFileGo server

Coordination

Room, approval, ICE and SDP

Signaling

### Sender browser

Device A

### Receiver browser

Device B

Encrypted WebRTC file path

### From selection to approval

The sender selects files locally and creates a room. A receiver joins with the link, QR code, or six-digit code. Both sides derive pairing material, display a security code, and the sender explicitly approves or rejects the requesting device.

### From connection to completion

The browsers negotiate a direct WebRTC connection through STUN-assisted ICE. File chunks travel over bounded DataChannels, while control messages coordinate pause, resume, cancellation, progress confirmation, recovery, and integrity results.

The receiver hashes the stream and commits a file only after its expected length and SHA-256 digest match. The sender treats receiver-confirmed bytes as durable progress rather than assuming that queued network data has already been saved.

### Related information

- How AllFileGo protects a transfer
- Send files directly from one browser to another
- Transfer files across the same Wi-Fi or LAN

## Security

Security model

# How AllFileGo protects a transfer

AllFileGo uses sender approval, authenticated pairing, encrypted WebRTC transport, strict message validation, and receiver-side integrity verification.

### Security layers

## Protection is applied before, during, and after the transfer.

### Short-lived rooms

Pairing state expires automatically.

### Sender approval

No file details are released first.

### Security-code check

Both devices can compare the pairing.

### Encrypted transport

WebRTC protects DataChannel traffic in transit.

### SHA-256 verification

Incomplete or mismatched files are not finalized.

### Before file data moves

Room codes identify short-lived sessions; they are not treated as the only authorization factor. The receiver requests access, both devices show a security code derived from their pairing exchange, and the sender must approve the request before metadata or file data is released.

### During and after transfer

WebRTC DataChannels use DTLS encryption in transit. Protocol messages are schema-validated and size-limited. On receipt, every file is checked against the sender-provided byte length and SHA-256 digest before finalization.

No web application can protect files after an approved receiver saves them. Users should compare the displayed security code and deny unexpected devices.

### Related information

- What AllFileGo processes
- How AllFileGo works
- Move files without placing a copy in cloud storage

## Privacy

Privacy

# What AllFileGo processes

AllFileGo coordinates transfers without receiving file contents. It processes the operational information needed to create, protect, and maintain a short-lived room.

### Processing boundary

## Operational metadata and file contents are handled differently.

### Connection metadata

Processed for operation

Short-lived room state, signaling, request information, and security telemetry needed to run the service.

### File contents

Not accepted by the server

Selected file payloads remain in the participating browsers and use their negotiated WebRTC path.

### File data and room state

Selected files remain under browser control until an approved transfer begins. File payloads are not written to AllFileGo servers. Short-lived room and signaling state expires and is used only to connect the participating browsers.

### Network metadata

Hosting and network infrastructure may process IP addresses, timestamps, request paths, user-agent information, and traffic measurements for delivery, abuse prevention, and operational security. Peer browsers can also learn the network candidate information required by WebRTC.

AllFileGo does not require an account. Ephemeral receive URLs are marked noindex, no-store, and no-referrer, and are excluded from sitemaps and product analytics.

### Related information

- How AllFileGo protects a transfer
- Move files without placing a copy in cloud storage
- Move files without an account or cloud upload

## About

About

# Move files without an account or cloud upload

AllFileGo moves files from one device to another without an account, installation, dashboard, or temporary cloud copy.

### Product principles

## A focused transfer tool, with fewer moving parts.

### Direct-first

File contents follow the browser-to-browser route.

### Approval required

The sender controls who can receive.

### Bounded memory

Streaming keeps large transfers practical.

### Honest limits

Routes and browser constraints are described plainly.

### What AllFileGo prioritizes

AllFileGo prioritizes completed transfers, bounded memory use, accurate route labels, sender approval, and clear failure messages. It does not include accounts, messaging, social features, or dashboards.

- Direct file transport by default
- Portable container deployment
- Mobile and desktop browser flow
- Documented security and browser limits

### Related information

- How AllFileGo works
- How AllFileGo protects a transfer
- What AllFileGo processes

## Terms

Terms

# Terms of use

Use AllFileGo only to transfer files you are authorized to possess and share. Do not use the service to violate law, privacy, intellectual-property rights, or the security of other people or systems.

### At a glance

## Use the service lawfully and verify the device you approve.

### Share only authorized files

You must have the right to possess and send the material.

### Protect the pairing

Compare the security code and reject unexpected requests.

### Expect network limits

Availability depends on browsers, devices, and network policy.

### Service availability

Direct browser connectivity depends on networks, devices, operating systems, and browser behavior outside AllFileGo's control. The service is provided without a guarantee that every device pair, network, file, or transfer will succeed.

### User responsibility

The sender decides what to share and must verify the receiver before approval. The receiver is responsible for choosing a safe destination and handling downloaded files appropriately. Automated abuse, disruption, probing, or attempts to bypass capacity and security controls are prohibited.

### Related information

- What AllFileGo processes
- How AllFileGo protects a transfer
- Move files without an account or cloud upload

## Page not found

404

# That page does not exist

The transfer tool and help pages are still available.

Open AllFileGo
