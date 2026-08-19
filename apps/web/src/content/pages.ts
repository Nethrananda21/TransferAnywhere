export type ContentSection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
};

export type ContentPage = {
  slug: string;
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  introduction: string;
  sections: ContentSection[];
  related: string[];
};

export const pages: ContentPage[] = [
  {
    slug: "browser-to-browser-file-transfer",
    title: "Browser-to-Browser File Transfer Without Upload | AllFileGo",
    description:
      "Send files from one browser to another with a QR code, private link, sender approval, WebRTC, and no AllFileGo cloud copy.",
    eyebrow: "Browser-to-browser transfer",
    heading: "Transfer files directly between browsers",
    introduction:
      "AllFileGo connects a sender and receiver through WebRTC. The service coordinates pairing and connection setup, but file contents travel between the approved browsers instead of being uploaded to AllFileGo storage.",
    sections: [
      {
        heading: "How to send a file browser to browser",
        paragraphs: [
          "Choose files or a folder on the sending device. AllFileGo creates a QR code, private share link, and six-digit room code. Open one of them on the receiving device, compare the security code, then approve the receiver on the sender.",
          "File names and file data are released only after approval. The receiver chooses browser Downloads or, where the browser supports it, a destination folder.",
        ],
        bullets: [
          "Open AllFileGo on the sending device and select up to 100 files",
          "Share the QR code, private link, or room code",
          "Compare the security code shown on both devices",
          "Approve the receiver and keep both tabs available until verification finishes",
        ],
      },
      {
        heading: "Same network and different-network transfers",
        paragraphs: [
          "On the same Wi-Fi, LAN, or hotspot, WebRTC can select a private route and keep file data on that network. Across different networks, it can establish a direct internet route using the sender's upload and the receiver's download connection.",
          "AllFileGo currently uses direct connections only. If a firewall, VPN, carrier network, or symmetric NAT blocks every direct route, the transfer will fail instead of silently sending the file through a relay server.",
        ],
      },
      {
        heading: "What the browsers must keep available",
        paragraphs: [
          "This is a live transfer. The sender cannot close the page and leave a download link for later. Both devices need a current browser, enough local storage, and a stable connection until the receiver verifies the final byte.",
          "Mobile systems can suspend background pages even while a connection is active. AllFileGo holds the transfer when the page becomes hidden and resumes from receiver-confirmed progress when the session remains recoverable.",
        ],
        bullets: [
          "No account or installation",
          "Sender approval before transfer",
          "Pause, resume, stop, and short reconnect recovery",
          "SHA-256 verification before a file is finalized",
        ],
      },
      {
        heading: "When a stored link is a better choice",
        paragraphs: [
          "Use a temporary upload or cloud drive when the recipient needs to download later, when the sender cannot stay online, or when the networks cannot form a direct WebRTC route. Browser-to-browser transfer is best for a live handoff between two available devices.",
        ],
      },
    ],
    related: [
      "file-transfer-comparison",
      "local-file-transfer",
      "security",
      "how-it-works",
    ],
  },
  {
    slug: "file-transfer-comparison",
    title: "File Transfer Comparison: Direct vs Cloud | AllFileGo",
    description:
      "Compare AllFileGo, WeTransfer, Send Anywhere, and Google Drive by transfer path, limits, privacy, setup, compatibility, and recovery.",
    eyebrow: "File transfer comparison",
    heading: "Compare browser, cloud, and app-based file transfer",
    introduction:
      "AllFileGo is a live browser-to-browser transfer tool. WeTransfer, Send Anywhere, and Google Drive use different combinations of direct transfer, temporary server storage, cloud storage, web access, and native apps. Start with one question: must the recipient download now, or should the file remain available later?",
    sections: [
      {
        heading: "Choose by when the recipient is available",
        paragraphs: [
          "Choose a live direct transfer when both devices are available at the same time and you do not want the transfer service to retain a file copy. Choose a stored link when the recipient needs to download later or retry after the sender has gone offline.",
        ],
        bullets: [
          "Live browser transfer: both devices participate until completion",
          "Temporary transfer link: the service retains a time-limited copy",
          "Cloud drive: the file stays in account storage until the owner removes it",
        ],
      },
      {
        heading: "Compare the transfer path and the size limit",
        paragraphs: [
          "A large advertised file limit does not tell you whether the file is sent live, uploaded first, retained after delivery, or tied to account storage. Those differences affect privacy, retry behavior, and whether the sender must remain online.",
          "Speed is not ranked. Results depend on sender upload, receiver download, local Wi-Fi, route latency, browser processing, device storage, and the provider's infrastructure.",
        ],
      },
      {
        heading: "Compare browser-to-browser tools carefully",
        paragraphs: [
          "PairDrop, ToffeeShare, FilePizza, and similar tools are closer technical alternatives to AllFileGo than a cloud drive. Their important differences are pairing method, whether a relay may carry file bytes, how multiple files are packaged, whether the receiver approves first, and what recovery is available after interruption.",
          "AllFileGo uses an explicit room or private link, sender approval, a matching security code, direct-only file transport, receiver-confirmed progress, and SHA-256 verification before finalization.",
        ],
      },
      {
        heading: "Check current limits before a large transfer",
        paragraphs: [
          "Provider limits and retention policies change. The comparison shows a review date and links to first-party documentation. Check those sources before relying on a plan limit or retention window for an important transfer.",
        ],
      },
    ],
    related: [
      "browser-to-browser-file-transfer",
      "file-transfer-without-cloud",
      "send-large-files",
      "browser-compatibility",
    ],
  },
  {
    slug: "local-file-transfer",
    title: "Local File Transfer on the Same Wi-Fi or LAN | AllFileGo",
    description:
      "Transfer files between devices on the same Wi-Fi, LAN, or hotspot, understand the route label, and diagnose slow or blocked local transfers.",
    eyebrow: "Local network transfer",
    heading: "Transfer files across the same Wi-Fi or LAN",
    introduction:
      "When two devices can reach each other on the same Wi-Fi, LAN, or hotspot, AllFileGo can move file data directly across that network. The transfer screen labels the route after the browsers select and verify it.",
    sections: [
      {
        heading: "How to start a local file transfer",
        paragraphs: [
          "Connect both devices to the same network, open AllFileGo on the sender, select the files, then open the QR code, private link, or room code on the receiver. Approve the receiver and check the route label once WebRTC connects.",
          "Manual pairing avoids exposing every device on a shared network. Being on the same Wi-Fi does not make another device an approved receiver.",
        ],
      },
      {
        heading: "Why the same Wi-Fi name is not enough",
        paragraphs: [
          "Guest, hostel, college, hotel, and company networks often use client isolation. Two devices can reach the internet through the same access point while being blocked from reaching each other. VPNs, private-relay features, mesh segmentation, and hotspot policy can also change the route.",
          "When a private candidate is confirmed, AllFileGo shows “Local network (file data stays local).” A generic direct label means the browsers connected without a relay, but available browser statistics do not prove that the path stayed inside the LAN.",
        ],
      },
      {
        heading: "What controls local transfer speed",
        paragraphs: [
          "An internet speed test measures traffic to a remote test server, not traffic between your devices. Local speed depends on Wi-Fi band, signal quality, radio congestion, access-point forwarding, device CPU, browser implementation, source read speed, and receiver write speed.",
          "A phone hotspot may forward traffic between two clients over the same radio, so results can differ from a dedicated router. Direction can matter too: a phone reading from cloud-backed storage or an SD card may send more slowly than it receives.",
        ],
      },
      {
        heading: "How to diagnose a slow local transfer",
        paragraphs: [
          "Check the route label first. Then run a controlled test with both devices awake, close to the access point, out of battery-saver mode, and using files stored locally on each device. If possible, compare both transfer directions and try a private home network or hotspot to rule out client isolation.",
        ],
        bullets: [
          "Prefer 5 GHz or 6 GHz Wi-Fi at short range when both devices support it",
          "Keep the transfer page visible on phones and tablets",
          "Avoid VPN, data-saver, and battery-saver modes during the test",
          "Use local device storage instead of a cloud-backed file provider",
        ],
      },
    ],
    related: [
      "browser-compatibility",
      "browser-to-browser-file-transfer",
      "how-it-works",
    ],
  },
  {
    slug: "send-large-files",
    title: "Send Large Files Directly Without Cloud Upload | AllFileGo",
    description:
      "Send large files directly between browsers with bounded-memory streaming, interruption recovery, SHA-256 verification, and no cloud upload.",
    eyebrow: "Large file transfer",
    heading: "Send large files directly between devices",
    introduction:
      "AllFileGo streams bounded chunks through WebRTC instead of loading the whole file into memory or uploading it to a transfer server. There is no fixed AllFileGo byte cap, but the browser, device storage, network, and 100-file selection limit still set practical limits.",
    sections: [
      {
        heading: "Prepare both devices before sending",
        paragraphs: [
          "A large browser transfer is a live session. Keep the sender and receiver online, awake, and connected until verification finishes. Confirm that the receiving device has enough free space, and use a destination folder when the browser offers one.",
          "If the receiver uses browser Downloads, AllFileGo stages the complete file in origin-private browser storage before publishing it. The browser therefore needs enough temporary site quota as well as space in Downloads.",
        ],
        bullets: [
          "Keep both devices awake and the browser available",
          "Use a locally stored source instead of a cloud-backed file provider",
          "Choose a destination folder where the browser supports it",
          "Leave room for temporary staging when using browser Downloads",
        ],
      },
      {
        heading: "How bounded streaming protects low-memory devices",
        paragraphs: [
          "The sender reads a limited window, queues bounded DataChannel data, and waits for receiver credit before advancing. The receiver writes and hashes the stream incrementally. File size does not become browser memory use, although browser storage and operating-system limits still apply.",
          "The slowest stage sets the ceiling: source reads, sender upload, Wi-Fi or internet route, receiver processing, and destination writes all contribute.",
        ],
      },
      {
        heading: "What pause and recovery can restore",
        paragraphs: [
          "Pause stops new sender data and receiver commit work after the bounded in-flight queue settles. A short network change can recover from the receiver's confirmed offset while the transfer session remains open.",
          "Closing or reloading either page ends the live session. AllFileGo does not create a permanent resume link or retain file data for a later download.",
        ],
      },
      {
        heading: "Incomplete files are not published",
        paragraphs: [
          "Received bytes stay in private staging while the file is incomplete. AllFileGo finalizes the file only after the declared byte length arrives, the SHA-256 digest matches the sender manifest, and the destination closes successfully.",
          "Stopping the session, running out of storage, or failing integrity checks removes the incomplete staging data instead of presenting a partial file as a successful download.",
        ],
      },
      {
        heading: "When a cloud transfer is more practical",
        paragraphs: [
          "Use a stored transfer link or cloud drive when the receiver cannot be online now, when you need one file to remain available to several people, or when restrictive networks cannot establish a direct route.",
        ],
      },
    ],
    related: [
      "browser-compatibility",
      "security",
      "file-transfer-without-cloud",
    ],
  },
  {
    slug: "file-transfer-without-cloud",
    title: "File Transfer Without Cloud Storage or Upload | AllFileGo",
    description:
      "Transfer files without a cloud copy and understand what AllFileGo signaling processes, what remains on the devices, and what metadata WebRTC exposes.",
    eyebrow: "File privacy",
    heading: "Transfer files without a cloud copy",
    introduction:
      "AllFileGo does not accept file uploads. Its service exchanges the short-lived messages needed to pair two browsers and negotiate WebRTC; file contents use the resulting browser-to-browser DataChannel.",
    sections: [
      {
        heading: "The signaling server coordinates the connection",
        paragraphs: [
          "Browsers still need a rendezvous point. AllFileGo creates the room, forwards approval requests, exchanges public pairing material, and carries encrypted connection negotiation. STUN helps the browsers discover reachable network candidates. Neither service is a file-storage path.",
          "The signaling store holds short-lived room state, session references, device labels supplied during pairing, and encrypted signaling envelopes. It does not store file payloads, filenames, or a downloadable file copy.",
        ],
      },
      {
        heading: "What remains on the sending and receiving devices",
        paragraphs: [
          "The sender's browser reads selected files only after a receiver is approved. File names, relative folder paths, byte lengths, hashes, and file bytes then travel over the approved WebRTC connection.",
          "The receiver may stage incoming bytes in origin-private browser storage until verification completes. That staging is local to the receiving device, is not AllFileGo cloud storage, and is removed when a transfer stops or fails.",
        ],
      },
      {
        heading: "What a direct transfer still reveals",
        paragraphs: [
          "WebRTC encrypts DataChannel contents, but it does not make the transfer anonymous. The service, peer browsers, hosting providers, and network operators can observe some combination of IP addresses, timing, candidate information, and encrypted traffic volume.",
          "An approved receiver gets the complete file and can retain or forward it. Direct transport protects the path; it cannot control what an approved recipient does afterward.",
        ],
      },
      {
        heading: "The direct-only trade-off",
        paragraphs: [
          "AllFileGo currently refuses TURN relay routes. That keeps file payloads away from AllFileGo relay infrastructure, but some firewall, carrier, VPN, or NAT combinations cannot connect. In those cases the transfer fails instead of switching to a server-carried data path.",
        ],
      },
    ],
    related: [
      "file-transfer-comparison",
      "privacy",
      "security",
      "how-it-works",
    ],
  },
  {
    slug: "browser-compatibility",
    title: "Browser Compatibility for WebRTC File Transfer | AllFileGo",
    description:
      "Check Chrome, Edge, Firefox, and Safari support for WebRTC file transfer, folder selection, receiving destinations, storage, and background use.",
    eyebrow: "Compatibility",
    heading: "Browser support and practical limitations",
    introduction:
      "Current Chrome, Edge, Firefox, and Safari releases support WebRTC DataChannels and ordinary file selection. Folder selection, receiving destinations, temporary storage, and background execution still depend on the browser and operating system.",
    sections: [
      {
        heading: "Core transfer and optional file-system controls",
        paragraphs: [
          "WebRTC DataChannels and ordinary file inputs work across current major browsers. Selecting a folder to send is also available in current releases, although older mobile versions and operating-system file providers can behave differently.",
          "Choosing a writable destination folder is a separate capability. Chromium-based browsers can expose it on supported desktop platforms. Firefox, Safari, and many mobile environments use browser Downloads instead.",
        ],
        bullets: [
          "WebRTC file transfer: available in current major browsers",
          "File and folder selection: available in current releases, with platform differences",
          "Writable destination folder: limited to browsers and platforms that expose the picker",
          "Browser Downloads: requires enough origin-private staging quota",
        ],
      },
      {
        heading: "How browser Downloads affects large files",
        paragraphs: [
          "AllFileGo stages a complete file privately before starting a normal browser download. This prevents an incomplete file from appearing as finished, but it means the browser needs enough site storage for the full file.",
          "A writable destination folder gives clearer placement and preserves folder structure without zipping. The transfer still remains staged until its length and SHA-256 digest are verified.",
        ],
      },
      {
        heading: "Why mobile and background behavior differs",
        paragraphs: [
          "Browsers can throttle timers or suspend pages that are hidden, backgrounded, low on memory, or affected by battery-saving policy. Mobile operating systems are especially aggressive. AllFileGo holds a transfer when the page is hidden because continuing storage and hashing work would be unreliable.",
          "A normal browser download can continue after it enters the browser's native download manager. A live peer-to-peer transfer still depends on the page, JavaScript workers, WebRTC connection, and browser storage until verification finishes.",
        ],
      },
      {
        heading: "Choose the browser for the receiving task",
        paragraphs: [
          "Use a current browser on both devices. For a large folder on desktop, a Chromium-based browser with destination-folder access is usually the most practical receiver. For ordinary files in Firefox or Safari, receive through browser Downloads and confirm that enough temporary site storage is available.",
        ],
      },
    ],
    related: ["send-large-files", "local-file-transfer", "how-it-works"],
  },
  {
    slug: "how-it-works",
    title: "How Browser-to-Browser File Transfer Works | AllFileGo",
    description:
      "See how AllFileGo uses room pairing, sender approval, ICE and STUN, WebRTC DataChannels, recovery, and SHA-256 verification.",
    eyebrow: "Architecture",
    heading: "How AllFileGo works",
    introduction:
      "AllFileGo separates connection coordination from file transport. The service introduces and pairs the browsers; the approved browsers send the files over a direct WebRTC connection.",
    sections: [
      {
        heading: "1. The sender creates a short-lived room",
        paragraphs: [
          "Selecting files creates a room with a QR code, private link, and six-digit code. The code locates the room; it is not the only authorization factor. Pairing must begin within the room's expiry window.",
          "A receiver joins with its device label and ephemeral public key. The service forwards the request, but the sender does not release file metadata or bytes yet.",
        ],
      },
      {
        heading: "2. Both devices verify the pairing",
        paragraphs: [
          "The browsers derive a shared pairing secret and display the same security code. The sender compares that code, recognizes the device, and approves or denies the request.",
          "After approval, direction-bound encryption keys protect signaling messages. Replayed or reordered encrypted envelopes are rejected.",
        ],
      },
      {
        heading: "3. ICE and STUN find a direct route",
        paragraphs: [
          "The browsers exchange ICE candidates and use STUN to learn reachable network addresses. STUN helps connection discovery; it does not carry file payloads. ICE tests candidate pairs and selects a working direct route.",
          "A private candidate can keep the file on the LAN. A server-reflexive candidate can connect across the internet. TURN is currently disabled, so a transfer that cannot establish a direct route stops rather than relaying through AllFileGo infrastructure.",
        ],
      },
      {
        heading: "4. DataChannels stream and verify the files",
        paragraphs: [
          "Binary chunks travel over reliable WebRTC DataChannels with bounded application queues. Separate control messages coordinate readiness, pause, resume, cancellation, receiver credit, confirmed offsets, recovery, and integrity results.",
          "The receiver writes and hashes the stream incrementally. It finalizes a file only after the expected length arrives and the SHA-256 digest matches. Sender progress follows receiver-confirmed bytes rather than data merely queued in the browser.",
        ],
      },
      {
        heading: "5. Short interruptions recover from confirmed progress",
        paragraphs: [
          "If the route changes or a DataChannel closes, AllFileGo first attempts ICE recovery and can replace the peer connection while the session remains open. The sender resumes from the receiver's committed offset, so confirmed destination bytes are not written twice.",
          "Closing or reloading a page ends the live transfer. The service does not retain file data for a later restart.",
        ],
      },
    ],
    related: [
      "security",
      "browser-to-browser-file-transfer",
      "local-file-transfer",
    ],
  },
  {
    slug: "security",
    title: "Browser File Transfer Security | AllFileGo",
    description:
      "Review AllFileGo room pairing, sender approval, encrypted signaling, WebRTC transport, SHA-256 verification, and security limitations.",
    eyebrow: "Security model",
    heading: "How AllFileGo protects a transfer",
    introduction:
      "AllFileGo combines explicit sender approval, a shared security-code check, encrypted signaling, WebRTC transport encryption, strict protocol limits, and receiver-side integrity verification.",
    sections: [
      {
        heading: "A room code is an address, not a password",
        paragraphs: [
          "A six-digit code is short enough to enter manually, so AllFileGo does not treat knowledge of that code as proof of identity. A joining device must request access, both devices display a security code derived from the pairing exchange, and the sender must approve the request.",
          "Compare the full security code on both screens and deny unexpected devices. File names and file bytes are withheld until approval.",
        ],
      },
      {
        heading: "Pairing and signaling protection",
        paragraphs: [
          "The browsers use P-256 ECDH and HKDF-SHA-256 to derive separate AES-256-GCM signaling keys for each direction. Monotonic nonces reject replayed or reordered encrypted signaling envelopes.",
          "The service still handles public pairing material, encrypted signaling payloads, room state, and connection metadata. A compromised HTTPS origin, browser, operating system, or extension remains inside the trusted computing base.",
        ],
      },
      {
        heading: "Encryption protects the path",
        paragraphs: [
          "WebRTC DataChannels are encrypted with DTLS. AllFileGo accepts only expected protocol message types and applies limits to strings, counts, frame sizes, queues, rooms, and signaling rates.",
          "Transport encryption prevents passive network observers from reading file contents. It does not hide that a connection exists, and it does not make either participating device anonymous.",
        ],
      },
      {
        heading: "SHA-256 verifies the received bytes",
        paragraphs: [
          "The receiver compares the declared byte length and streaming SHA-256 digest with the sender manifest before finalizing a file. This detects incomplete or altered transfer data and prevents a partial file from being presented as complete.",
          "The sender also supplies the expected digest. This check is not a malware scan, digital signature, or proof that the sender is trustworthy. Do not open an unexpected file merely because its transfer verified successfully.",
        ],
      },
      {
        heading: "What remains outside the protocol",
        paragraphs: [
          "An approved receiver can save, copy, or forward the file. AllFileGo cannot revoke a completed download. Device compromise, malicious files, unsafe browser extensions, and a compromised web origin are not solved by peer-to-peer transport.",
        ],
      },
    ],
    related: ["privacy", "how-it-works", "file-transfer-without-cloud"],
  },
  {
    slug: "privacy",
    title: "File Transfer Privacy and Data Handling | AllFileGo",
    description:
      "Learn what AllFileGo processes, what never reaches its servers, how receiving browsers stage files, and what metadata direct WebRTC exposes.",
    eyebrow: "Privacy",
    heading: "What AllFileGo processes during a transfer",
    introduction:
      "AllFileGo coordinates a short-lived connection without receiving file payloads. The service still processes operational metadata needed to create rooms, prevent abuse, pair devices, and maintain the connection.",
    sections: [
      {
        heading: "File contents do not reach AllFileGo servers",
        paragraphs: [
          "Selected files remain under the sender's browser control until approval. File payloads, filenames, relative folder paths, and integrity results travel over the approved WebRTC connection and are not written to the signaling database or server volumes.",
          "AllFileGo currently rejects relay routes, so file data either uses a direct browser connection or the transfer does not proceed.",
        ],
      },
      {
        heading: "Short-lived connection data is processed",
        paragraphs: [
          "Room state can include session references, device labels, approval status, public pairing material, encrypted signaling envelopes, and expiry times. Pairing must begin within 10 minutes; active state is refreshed only while the participating browsers remain connected.",
          "Hosting and network infrastructure may process IP addresses, timestamps, request paths, user-agent information, connection failures, and traffic measurements for delivery, rate limiting, abuse prevention, and operational security.",
        ],
      },
      {
        heading: "Receiving uses private storage on the device",
        paragraphs: [
          "The receiver stages incomplete bytes in the browser's origin-private file system. That storage belongs to the receiving browser profile and is not visible as a completed download. It is removed after cancellation or failure and published only after verification.",
          "A completed file is controlled by the receiver and its chosen destination. Clearing browser site data can also remove abandoned origin-private staging data.",
        ],
      },
      {
        heading: "Direct transfers expose connection metadata",
        paragraphs: [
          "Peer browsers exchange the network candidate information needed by WebRTC. Network operators can observe connection timing and encrypted traffic volume even though they cannot read DataChannel contents from the transport alone.",
          "AllFileGo does not require an account and the current site does not load third-party product analytics. Ephemeral receive URLs are excluded from sitemaps and served with noindex, no-store, and no-referrer controls.",
        ],
      },
    ],
    related: ["security", "file-transfer-without-cloud", "about"],
  },
  {
    slug: "about",
    title: "About AllFileGo",
    description:
      "Learn why AllFileGo focuses on direct browser file transfer, sender approval, bounded memory, verified completion, and honest network limits.",
    eyebrow: "About",
    heading: "A focused tool for live device-to-device transfer",
    introduction:
      "AllFileGo was built for one job: move files between two available devices without an account, app installation, dashboard, or AllFileGo cloud copy.",
    sections: [
      {
        heading: "Why the product uses the browser",
        paragraphs: [
          "A modern browser already provides file selection, WebRTC, encrypted transport, storage, and cross-platform reach. Using those capabilities keeps the same transfer flow available on Windows, macOS, Linux, Android, and iOS without installing a separate client.",
          "Browser APIs also impose real limits. Background pages may be suspended, receiving destinations differ, and direct connectivity can fail on restrictive networks. AllFileGo reports those constraints instead of hiding them behind a generic success promise.",
        ],
      },
      {
        heading: "What the product prioritizes",
        paragraphs: [
          "The transfer engine is designed around completion reliability, bounded memory, receiver-confirmed progress, accurate route labels, sender approval, and clear failure messages.",
        ],
        bullets: [
          "Direct browser transport with no silent relay fallback",
          "Explicit receiver approval and matching security code",
          "Transactional receiving so partial files are not published",
          "Pause, stop, and short network-interruption recovery",
          "Documented security, privacy, storage, and browser limits",
        ],
      },
      {
        heading: "When another tool fits better",
        paragraphs: [
          "Use AllFileGo for a live handoff between two available devices. Use backup, synchronization, long-term hosting, or a stored download-link service when files must remain available after the sender leaves.",
          "The product stays focused on transfer and omits accounts, messaging, social discovery, public rooms, dashboards, and cloud file storage.",
        ],
      },
      {
        heading: "How product claims are handled",
        paragraphs: [
          "Route labels come from WebRTC connection statistics. Completion follows receiver-confirmed byte counts and SHA-256 verification. Browser and network limitations are documented on dedicated pages and should be checked before an important transfer.",
        ],
      },
    ],
    related: ["how-it-works", "security", "privacy"],
  },
  {
    slug: "terms",
    title: "Terms of Use | AllFileGo",
    description:
      "Read the AllFileGo terms covering lawful file sharing, sender and receiver responsibilities, prohibited abuse, availability, and direct-transfer limits.",
    eyebrow: "Terms",
    heading: "Terms of use",
    introduction:
      "These terms apply when you access or use AllFileGo. Use the service only for files you are authorized to possess and share, and only in ways that respect applicable law and other people's rights.",
    sections: [
      {
        heading: "Permitted use",
        paragraphs: [
          "You may use AllFileGo for personal or lawful organizational file transfers. You are responsible for the files you select, the device you approve, and any permissions needed to possess, transmit, receive, or retain the material.",
        ],
      },
      {
        heading: "Prohibited use",
        paragraphs: [
          "Do not use AllFileGo to distribute unlawful, infringing, deceptive, abusive, or malicious material. Do not probe another person's room, attempt unauthorized access, interfere with transfers, evade rate or capacity controls, introduce malware, or disrupt the service or its infrastructure.",
        ],
      },
      {
        heading: "Sender and receiver responsibilities",
        paragraphs: [
          "The sender must review the selected files, compare the security code, and approve only the intended receiver. The receiver must decide whether to accept and open the files and must choose a safe destination.",
          "AllFileGo does not inspect file contents for malware, legality, accuracy, or ownership. A successful integrity check means the received bytes match the sender manifest; it does not certify that a file is safe or trustworthy.",
        ],
      },
      {
        heading: "Service availability and direct connectivity",
        paragraphs: [
          "AllFileGo is provided as available. Direct browser connectivity depends on devices, browsers, storage, operating systems, internet providers, Wi-Fi policy, NAT, firewalls, and conditions outside AllFileGo's control. No guarantee is made that every device pair, network, file, or transfer will connect, recover, or complete.",
        ],
      },
      {
        heading: "Files, privacy, and completed transfers",
        paragraphs: [
          "File payloads do not pass through AllFileGo servers in the current direct-only service, but connection metadata is processed as described on the privacy page. Once a receiver saves a file, that copy is outside AllFileGo's control.",
        ],
      },
      {
        heading: "Changes to the service or terms",
        paragraphs: [
          "Features, limits, availability, and these terms may change as the service develops. Material changes should be reflected on this page. Continued use after an update means you accept the revised terms.",
        ],
      },
    ],
    related: ["privacy", "security", "about"],
  },
];

export const pageBySlug = new Map(pages.map((page) => [page.slug, page]));

export function pageLabel(slug: string): string {
  return pageBySlug.get(slug)?.heading ?? slug.replaceAll("-", " ");
}
