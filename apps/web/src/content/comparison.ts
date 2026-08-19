export type ComparisonProvider = {
  id: "allfilego" | "wetransfer" | "send-anywhere" | "google-drive";
  name: string;
};

export type ComparisonCell = {
  summary: string;
  detail: string;
  marker?: string;
};

export type ComparisonRow = {
  factor: string;
  question: string;
  values: Record<ComparisonProvider["id"], ComparisonCell>;
};

export const comparisonReviewedAt = "2026-08-18";

export const comparisonProviders: ComparisonProvider[] = [
  { id: "allfilego", name: "AllFileGo" },
  { id: "wetransfer", name: "WeTransfer" },
  { id: "send-anywhere", name: "Send Anywhere" },
  { id: "google-drive", name: "Google Drive" },
];

export const comparisonRows: ComparisonRow[] = [
  {
    factor: "Transfer speed",
    question: "What path does the file take?",
    values: {
      allfilego: {
        summary: "Direct browser path",
        detail: "Uses the local network when WebRTC selects a local route.",
        marker: "↔",
      },
      wetransfer: {
        summary: "Upload, then download",
        detail: "Internet upload and download speeds set the pace.",
      },
      "send-anywhere": {
        summary: "Transfer-mode dependent",
        detail: "Key transfers are live; other modes may use server storage.",
      },
      "google-drive": {
        summary: "Upload, then download",
        detail: "A cloud upload completes before recipient download.",
      },
    },
  },
  {
    factor: "File size",
    question: "What practical or plan limit applies?",
    values: {
      allfilego: {
        summary: "No fixed service byte cap",
        detail: "Browser, destination, network, and a 100-file cap apply.",
      },
      wetransfer: {
        summary: "Free: 3 GB total",
        detail: "Up to 10 transfers or 3 GB in a rolling 30-day window.",
      },
      "send-anywhere": {
        summary: "Depends on method",
        detail: "Key: 50 GB; free link or device transfer: 10 GB.",
      },
      "google-drive": {
        summary: "Up to 5 TB per file",
        detail: "Storage quota applies; personal accounts include 15 GB free.",
      },
    },
  },
  {
    factor: "Privacy",
    question: "Is a file copy stored by the service?",
    values: {
      allfilego: {
        summary: "No AllFileGo cloud copy",
        detail: "File payloads stay on the browser-to-browser path.",
        marker: "◉",
      },
      wetransfer: {
        summary: "Encrypted cloud copy",
        detail: "Encrypted in transit and at rest; stored in the EU or US.",
      },
      "send-anywhere": {
        summary: "Depends on method",
        detail:
          "Key transfers are not stored; other modes may store files temporarily.",
      },
      "google-drive": {
        summary: "Cloud stored",
        detail: "Stored in the sender's Google Account until removed.",
      },
    },
  },
  {
    factor: "Setup",
    question: "What must the sender and receiver configure?",
    values: {
      allfilego: {
        summary: "Browser, no account",
        detail: "Both devices open the site; the sender approves the receiver.",
        marker: "⚡",
      },
      wetransfer: {
        summary: "Web or mobile app",
        detail: "The free plan uses an account; recipients open a link.",
      },
      "send-anywhere": {
        summary: "Web or app",
        detail: "Links work in browsers; mobile key transfers require the app.",
      },
      "google-drive": {
        summary: "Google Account to upload",
        detail: "Shared-link access follows the owner's permission settings.",
      },
    },
  },
  {
    factor: "Device compatibility",
    question: "Which device types can participate?",
    values: {
      allfilego: {
        summary: "Modern browsers",
        detail: "Desktop and mobile browsers; file-system controls vary.",
        marker: "▣",
      },
      wetransfer: {
        summary: "Web plus mobile apps",
        detail: "Browser transfers plus Android and iOS apps.",
      },
      "send-anywhere": {
        summary: "Web plus native apps",
        detail: "Desktop and mobile support varies by transfer method.",
      },
      "google-drive": {
        summary: "Web plus native apps",
        detail: "Web, desktop, Android, and iOS apps.",
      },
    },
  },
  {
    factor: "Reliability",
    question: "What happens during a long or interrupted transfer?",
    values: {
      allfilego: {
        summary: "Live session recovery",
        detail:
          "Pause and short reconnect use receiver-confirmed offsets; both tabs stay open.",
      },
      wetransfer: {
        summary: "Stored download window",
        detail: "Recipients can retry while the cloud transfer remains active.",
      },
      "send-anywhere": {
        summary: "Depends on method",
        detail:
          "Key transfer is live; free links remain available up to 48 hours.",
      },
      "google-drive": {
        summary: "Persistent cloud file",
        detail:
          "Recipients can retry while the file and permission remain available.",
      },
    },
  },
];

export const comparisonSources = [
  {
    label: "AllFileGo architecture and transfer limits",
    href: "/how-it-works",
  },
  {
    label: "WeTransfer plan limits",
    href: "https://wetransfer.com/help-center/subscriptions/plan-limits",
  },
  {
    label: "WeTransfer file protection and storage",
    href: "https://wetransfer.com/help-center/security-privacy/how-do-we-protect-your-files",
  },
  {
    label: "Send Anywhere file-size limits",
    href: "https://support.send-anywhere.com/hc/en-us/articles/360005223534-File-size-that-can-be-transferred-at-one-time",
  },
  {
    label: "Send Anywhere retention by transfer method",
    href: "https://support.send-anywhere.com/hc/en-us/articles/360005222894-How-long-the-transferred-files-are-kept-on-the-server",
  },
  {
    label: "Google Drive file-size limits",
    href: "https://support.google.com/drive/answer/37603",
  },
  {
    label: "Google Account storage limits",
    href: "https://support.google.com/drive/answer/2375123",
  },
  {
    label: "PairDrop transfer methods",
    href: "https://github.com/schlagmichdoch/pairdrop",
  },
  {
    label: "ToffeeShare direct-transfer model",
    href: "https://web.toffeeshare.com/en/",
  },
  {
    label: "FilePizza browser-transfer model",
    href: "https://github.com/kern/filepizza",
  },
];
