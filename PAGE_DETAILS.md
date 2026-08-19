# AllFileGo Page Details

## Product identity

**Name:** AllFileGo

**Primary purpose:** Transfer files directly between two devices through modern web browsers.

**File handling:** File contents travel through the WebRTC connection selected between the approved browsers. The AllFileGo application server coordinates the connection and does not store file contents.

**Primary audience:** People who want to move files between phones, tablets, laptops, or desktop computers without creating an account, installing an application, or uploading the files to cloud storage first.

**Product behavior:**

- No account or login
- Sender approval before file information or content is released
- Six-digit room code, QR code, and private share link
- Direct browser-to-browser file transport
- Local-network transfer when WebRTC selects a private-network route
- Direct internet transfer when devices are on different networks and a direct route is available
- Receiver-confirmed progress
- SHA-256 integrity verification
- Bounded-memory streaming
- Pause, resume, stop, and connection-recovery support
- Incomplete received files are discarded
- Honest reporting of browser, network, and storage limitations

## Primary transfer flow

1. The sender selects one or more files or a folder.
2. AllFileGo creates a short-lived transfer room.
3. The sender receives a QR code, private share link, and six-digit room code.
4. The receiver opens the shared link or enters the room code.
5. Both devices display a security code derived from the pairing exchange.
6. The sender approves or denies the requesting device.
7. After approval, the receiver reviews the file manifest and chooses an available destination method.
8. The browsers establish a direct WebRTC connection.
9. File contents stream between the browsers.
10. Progress represents bytes confirmed by the receiver.
11. Each file is finalized only after its byte length and SHA-256 digest are verified.
12. A completed transfer confirms where the verified files were saved.

## Homepage

**Route:** `/`

**Document title:** `AllFileGo | Direct Browser File Transfer`

**Description:** Send files directly between devices in modern browsers with a QR code, private link, sender approval, and no cloud file storage.

**Primary message:** `Send files. Skip the cloud.`

**Supporting message:** Device-to-device file transfer in the browser without an account, prior upload, or installation.

**Trust statements:**

- Direct by default
- Uses the local network when available
- SHA-256 verified
- Bounded memory use
- Direct and encrypted peer-to-peer transfer
- TURN relay is currently disabled

**Sender actions:**

- Select one or more files
- Select a folder
- Drag and drop files or a folder

**Sender selection rules:**

- Any file type is accepted.
- A transfer can contain up to 100 files.
- Nothing leaves the sending device until a receiver is approved.

**Receiver inputs and actions:**

- Review or edit the detected device name
- Enter a six-digit room code
- Connect to the room

**Product explanation:**

- The server performs short-lived connection signaling.
- File contents travel over the WebRTC path selected between the approved browsers.
- Received files are verified before they are finalized.

**Process summary:**

- Select files and share the QR code, private link, or room code.
- Compare the security code and approve the receiver.
- Transfer bounded chunks and finalize only verified files.

**Transfer guides:**

- Browser-to-browser transfer
- Same Wi-Fi transfer
- Sending large files
- Transfer without cloud storage
- Browser compatibility

**Limitations disclosed on the page:**

- Both devices must stay connected.
- Some restrictive networks cannot form a direct path.
- Mobile browsers may suspend background tabs.
- Performance is bounded by the slower device, network route, browser, and storage path.

## Sender session

**Route:** `/send/{six-digit-room-code}`

**Purpose:** Allow the sender to share the room, approve the receiver, monitor the transfer, and control the session.

**Room creation state:**

- Reports that a private room is being created.
- Reports an error if room creation or signaling fails.

**Pairing information:**

- QR code containing the private pairing link
- Six-digit room code
- Private share link
- Notice that pairing must begin within 10 minutes
- Active transfers remain open after the initial pairing period

**Receiver approval information:**

- Requesting device name
- Shared security code
- Explanation that the sender should confirm the other device

**Approval actions:**

- Approve the receiver
- Deny the receiver

**Transfer information:**

- Connected device name
- Current connection classification
- Receiver-confirmed transferred bytes
- Total transfer size
- Completion percentage
- Current transfer rate
- Selected file names or relative paths
- Individual file sizes

**Transfer actions:**

- Pause the transfer
- Resume a user-paused transfer
- Stop the transfer
- Close the transfer session

**Transfer states:**

- Waiting for a receiver
- Connection request received
- Connecting to the approved receiver
- Waiting for the other device
- Transfer active
- Paused locally
- Paused on the other device
- Paused because the other page is in the background
- Recovering after a connection interruption
- Transfer stopped
- Transfer interrupted
- Transfer complete

**Completion statement:** `All files received and verified`

**Cancellation statement:** Partially received data was discarded.

## Receiver session

**Routes:**

- `/#room={six-digit-room-code}&key={pairing-public-key}` for a private share link
- `/receive/{six-digit-room-code}` for a room-code receive route

**Purpose:** Request access to a sender's room, verify the pairing, choose a destination, receive the files, and confirm completion.

**Join information:**

- Receiver device name
- Six-digit room code
- Notice that the sender must approve the device before file details are shared

**Join action:** Request to join the room.

**Pairing confirmation:**

- Displays the shared security code.
- Instructs the receiver to confirm that the exact code appears on the sending device.
- Instructs the receiver to wait for sender approval.

**Manifest information after approval:**

- Sender device name
- Number of files
- Total transfer size
- File names or preserved relative paths
- Individual file sizes

**Ordinary file destination actions:**

- Receive complete files through the browser's normal Downloads location
- Choose another destination folder when the browser supports folder access

**Folder destination behavior:**

- The receiver is asked to choose a destination.
- AllFileGo creates the selected source folder inside that destination.
- Nested folder structure is preserved.
- Only complete, verified files are saved.
- Current Chrome or Edge is required when the browser must create received folders directly.
- The transfer does not convert the folder into a ZIP archive.

**Transfer information and actions:**

- Connected sender name
- Connection classification
- Receiver-confirmed transferred bytes
- Total transfer size
- Completion percentage
- Current transfer rate
- File list
- Pause, resume, and stop actions

**Completion behavior:**

- Files written to a chosen folder are reported as saved directly to that folder.
- Files received through browser downloads are reported as complete and verified.
- A per-file download action remains available if the browser blocked an automatic download.
- A stopped or failed partial transfer is discarded rather than exposed as a completed file.

## Connection classifications

### Local network

**Label:** `Local network (file data stays local)`

**Meaning:** The selected file-transfer path uses a private or local network candidate.

### Direct connection

**Label:** `Direct connection (internet may be used)`

**Meaning:** The browsers are connected directly without TURN. The browser cannot prove that the selected route remains entirely inside the local network.

### Internet relay

**Label:** `Internet relay (data usage applies)`

**Meaning:** Encrypted file contents pass through a TURN relay because a direct path was unavailable. The current public product states that TURN relay is disabled.

### Route detection

**Label:** `Checking file route`

**Meaning:** The browser has not yet determined the selected transfer path.

## Transfer notices

**Lifecycle notice:** Both devices should remain awake and the transfer pages should remain visible. Browser or operating-system power management can suspend background work.

**Slow local-transfer notice:** Local performance can be reduced by signal strength, radio congestion, access-point isolation, device processing, storage performance, battery saving, or a phone sharing one radio between hotspot and transfer duties.

**Slow internet-transfer notice:** The slower sender upload or receiver download determines the theoretical ceiling. Speed-test values reported in Mbps must be divided by eight to estimate the maximum MB/s before protocol overhead.

**Mobile source notice:** Cloud-backed files, removable storage, and some document providers can limit read speed. Files stored in internal storage or Downloads may provide more consistent source reads.

## Unsupported-browser state

**Message:** The browser cannot create peer-to-peer transfers.

**Guidance:** Open AllFileGo in a current version of Chrome, Edge, Firefox, or Safari.

## Browser-to-browser file transfer page

**Route:** `/browser-to-browser-file-transfer`

**Document title:** `Browser-to-Browser File Transfer | AllFileGo`

**Purpose:** Explain how files move directly from one modern browser to another.

**Subjects covered:**

- File or folder selection
- Room creation
- QR code, private link, and six-digit code
- Sender approval before metadata or file contents are released
- Requirement for both browser sessions to remain available
- Local and cross-network direct WebRTC paths
- No account or installation
- SHA-256 verification
- Pause, resume, stop, and reconnect handling

**Related pages:** Local file transfer, Security, How it works.

## Local file transfer page

**Route:** `/local-file-transfer`

**Document title:** `Local File Transfer on the Same Wi-Fi | AllFileGo`

**Purpose:** Explain same-Wi-Fi and LAN transfers and the factors affecting local speed.

**Subjects covered:**

- Private-network WebRTC paths
- Difference between internet speed tests and local device-to-device capacity
- Signal quality
- Access-point client isolation
- Radio congestion
- Device processing and storage speed
- Hotspot client restrictions
- Managed hostel, college, and guest networks
- Meaning of local and generic direct route labels

**Related pages:** Browser compatibility, Browser-to-browser transfer, How it works.

## Large file transfer page

**Route:** `/send-large-files`

**Document title:** `Send Large Files Directly Between Devices | AllFileGo`

**Purpose:** Explain bounded-memory large-file transfer, reliability requirements, and transactional completion.

**Subjects covered:**

- Streaming instead of loading the complete file into memory
- No temporary server copy
- Requirement for simultaneous sender and receiver availability
- Sender read capacity
- Network capacity
- Receiver processing
- Destination write speed
- Folder destination support
- SHA-256 completion verification
- Resume after a short network interruption
- Discarding stopped or failed partial transfers

**Related pages:** Browser compatibility, Security, Transfer without cloud storage.

## Transfer without cloud storage page

**Route:** `/file-transfer-without-cloud`

**Document title:** `File Transfer Without Cloud Storage | AllFileGo`

**Purpose:** Explain the boundary between signaling and file transport.

**Subjects covered:**

- No file-upload endpoint
- Short-lived room state
- Approval requests
- Public pairing material
- Encrypted signaling payloads
- Connection health
- Automatic room expiry
- No filename or file-byte storage in the signaling database
- WebRTC connection metadata limitations
- Direct-only connectivity and restrictive-network failures

**Related pages:** Privacy, Security, How it works.

## Browser compatibility page

**Route:** `/browser-compatibility`

**Document title:** `Browser Compatibility for Direct File Transfer | AllFileGo`

**Purpose:** Explain browser support and platform-dependent limitations.

**Subjects covered:**

- Current Chrome, Edge, Firefox, and Safari support targets
- File selection support
- WebRTC DataChannel support
- Browser-dependent folder destination support
- Chrome and Edge File System Access capabilities
- Browser-download behavior in Firefox and Safari
- Background throttling and suspension
- Difference between native browser downloads and page-dependent peer-to-peer transfers

**Related pages:** Large file transfer, Local file transfer, How it works.

## How it works page

**Route:** `/how-it-works`

**Document title:** `How AllFileGo Direct File Transfer Works`

**Purpose:** Describe the connection, approval, transfer, recovery, verification, and completion flow.

**Subjects covered:**

- Separation of connection coordination and file transport
- Room creation
- Receiver join methods
- Authenticated pairing material
- Shared security code
- Sender approval or rejection
- STUN-assisted ICE negotiation
- WebRTC DataChannels
- Pause, resume, cancellation, progress confirmation, and recovery messages
- Receiver-side hashing
- Byte-length and SHA-256 verification
- Receiver-confirmed durable progress

**Related pages:** Security, Browser-to-browser transfer, Local file transfer.

## Security page

**Route:** `/security`

**Document title:** `AllFileGo Security Model`

**Purpose:** Explain the independent controls protecting pairing, authorization, transport, protocol handling, and file integrity.

**Subjects covered:**

- Short-lived room identification
- Room codes are not the only authorization factor
- Receiver access request
- Shared security code
- Explicit sender approval
- DTLS encryption for WebRTC DataChannels
- Schema validation
- Message size limits
- Expected byte-length verification
- SHA-256 digest verification
- Limits after an approved receiver saves a file
- Guidance to deny unexpected devices

**Related pages:** Privacy, How it works, Transfer without cloud storage.

## Privacy page

**Route:** `/privacy`

**Document title:** `AllFileGo Privacy`

**Purpose:** Explain what the service processes, what it does not store, and the metadata limitations of peer-to-peer transfer.

**Subjects covered:**

- Files remain under browser control until approval
- File payloads are not written to AllFileGo servers
- Short-lived room and signaling state
- IP addresses, timestamps, request paths, user agents, and operational traffic measurements
- WebRTC candidate information visible to peers
- No account requirement
- Receive-route noindex, no-store, and no-referrer treatment
- Exclusion of ephemeral receive routes from sitemaps and product analytics

**Related pages:** Security, Transfer without cloud storage, About.

## About page

**Route:** `/about`

**Document title:** `About AllFileGo`

**Purpose:** Explain the product's focus and operating principles.

**Subjects covered:**

- Moving files from one device to another
- No account
- No installation
- No dashboard
- No temporary cloud copy
- Completed transfers
- Bounded memory use
- Accurate route labels
- Explicit receiver approval
- Clear failure states
- Portable container deployment
- Mobile and desktop browser use
- Documented security and browser limitations

**Related pages:** How it works, Security, Privacy.

## Terms page

**Route:** `/terms`

**Document title:** `AllFileGo Terms of Use`

**Purpose:** State acceptable use, availability limitations, and user responsibilities.

**Subjects covered:**

- Transfer only files the user is authorized to possess and share
- No unlawful, privacy-violating, rights-infringing, or harmful use
- No guarantee that every network, device, browser, file, or transfer will succeed
- Sender responsibility for selecting files and verifying the receiver
- Receiver responsibility for choosing a safe destination and handling files
- Prohibition of automated abuse, disruption, probing, and security-control bypass attempts

**Related pages:** Privacy, Security, About.

## Not-found page

**Route:** Any unpublished document route

**Document title:** `Page not found | AllFileGo`

**Message:** The requested page does not exist, but the transfer tool and help pages remain available.

**Available action:** Open AllFileGo.

**Indexing:** The document is marked `noindex` and returns a real HTTP 404 response.

## Published navigation destinations

- Homepage and transfer tool
- How it works
- Security
- Browser compatibility
- Browser-to-browser file transfer
- Local file transfer
- Large file transfer
- Transfer without cloud storage
- Privacy
- About
- Terms

## Search and sharing metadata

- The homepage has `WebSite` and `WebApplication` structured data.
- Published information pages have breadcrumb structured data.
- Published information pages have unique titles, descriptions, and canonical URLs.
- Published information pages are included in the generated sitemap.
- Receive-session routes are excluded from the sitemap.
- Receive-session routes use `noindex`, `no-store`, and `no-referrer` response policies.
- The not-found page is not indexable.
