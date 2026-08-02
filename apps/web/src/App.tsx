import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  CheckCircle2,
  File,
  FolderDown,
  Gauge,
  Link2,
  LockKeyhole,
  Pause,
  Play,
  QrCode,
  Send,
  ShieldCheck,
  Square,
  UploadCloud,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import QRCode from "qrcode";
import type {
  IceServerConfig,
  ServerMessage,
  TransferManifest,
} from "@transfer/protocol";
import {
  defaultDeviceName,
  formatBytes,
  formatRate,
  validRoomCode,
} from "./lib/format.js";
import { SignalingClient } from "./lib/signaling.js";
import {
  cleanupStaleTransfers,
  createReceiveSink,
  startBrowserDownload,
  type SavedFile,
} from "./lib/storage.js";
import { useTransferLifecycle } from "./lib/use-transfer-lifecycle.js";
import {
  PeerTransfer,
  type SignalData,
  type TransferPauseState,
  type TransferProgress,
  type TransportKind,
} from "./lib/webrtc.js";

type Mode = "home" | "send" | "receive";
type JoinRequest = { requestId: string; deviceName: string; phrase: string };
const RUNNING_PAUSE_STATE: TransferPauseState = {
  paused: false,
  local: false,
  remote: false,
  localReason: undefined,
  remoteReason: undefined,
};

function codeFromPath(): string {
  const match = location.pathname.match(/^\/receive\/(\d{6})\/?$/);
  return match?.[1] ?? "";
}

export function App() {
  const initialCode = codeFromPath();
  const [mode, setMode] = useState<Mode>(initialCode ? "receive" : "home");
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [roomCode, setRoomCode] = useState(initialCode);
  const [files, setFiles] = useState<File[]>([]);
  const [signalingConnected, setSignalingConnected] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [transport, setTransport] = useState<TransportKind>("unknown");
  const [request, setRequest] = useState<JoinRequest>();
  const [pairPhrase, setPairPhrase] = useState("");
  const [peerName, setPeerName] = useState("");
  const [manifest, setManifest] = useState<TransferManifest>();
  const [progress, setProgress] = useState<TransferProgress>();
  const [savedFiles, setSavedFiles] = useState<SavedFile[]>([]);
  const [qrData, setQrData] = useState("");
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [transferActive, setTransferActive] = useState(false);
  const [pauseState, setPauseState] =
    useState<TransferPauseState>(RUNNING_PAUSE_STATE);
  const [userPaused, setUserPaused] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [directToFolder, setDirectToFolder] = useState(false);
  const [dragging, setDragging] = useState(false);

  const messageHandlerRef = useRef<(message: ServerMessage) => void>(
    () => undefined,
  );
  const signalingRef = useRef<SignalingClient | undefined>(undefined);
  const peerRef = useRef<PeerTransfer | undefined>(undefined);
  const peerSetupRef = useRef<Promise<PeerTransfer> | undefined>(undefined);
  const pendingSignals = useRef<SignalData[]>([]);
  const filesRef = useRef<File[]>([]);
  const transferActiveRef = useRef(false);
  const pauseStateRef = useRef<TransferPauseState>(RUNNING_PAUSE_STATE);

  const lifecycle = useTransferLifecycle(transferActive, (hidden) => {
    peerRef.current?.setPaused("background", hidden);
  });

  if (!signalingRef.current) {
    signalingRef.current = new SignalingClient(
      (message) => messageHandlerRef.current(message),
      (connected) => {
        setSignalingConnected(connected);
        if (connected && transferActiveRef.current) peerRef.current?.recover();
      },
    );
  }

  const shareUrl = roomCode ? `${location.origin}/receive/${roomCode}` : "";
  const totalSelected = useMemo(
    () => files.reduce((total, file) => total + file.size, 0),
    [files],
  );
  const supportsTransfer =
    typeof RTCPeerConnection !== "undefined" &&
    typeof WebSocket !== "undefined";

  const setupPeer = async (
    role: "sender" | "receiver",
  ): Promise<PeerTransfer> => {
    if (peerRef.current) return peerRef.current;
    if (peerSetupRef.current) return peerSetupRef.current;
    peerSetupRef.current = (async () => {
      const response = await fetch("/api/ice");
      if (!response.ok)
        throw new Error("Could not load connectivity configuration");
      const { iceServers, reconnectGraceSeconds } = (await response.json()) as {
        iceServers: IceServerConfig[];
        reconnectGraceSeconds?: number;
      };
      const peer = new PeerTransfer(
        role,
        iceServers,
        {
          onSignal: (data) =>
            signalingRef.current!.send({ type: "signal", data }),
          onRecoveryRequest: () =>
            signalingRef.current!.send({ type: "request-recovery" }),
          onStatus: (next) => {
            setStatus(
              next === "connected"
                ? "Secure connection ready"
                : next === "disconnected" || next === "failed"
                  ? "Restoring after network change…"
                  : "Connecting devices…",
            );
          },
          onTransport: setTransport,
          onManifest: (next) => {
            setManifest(next);
            setStatus("Files are ready to receive");
          },
          onProgress: (next) => {
            setProgress(next);
            if (!pauseStateRef.current.paused) setStatus("Transferring");
          },
          onFinalizing: () => setStatus("Verifying and saving complete file…"),
          onFileSaved: (saved) => {
            setSavedFiles((current) => [...current, saved]);
            if (saved.url) startBrowserDownload(saved);
          },
          onActiveChange: (active) => {
            transferActiveRef.current = active;
            setTransferActive(active);
            if (!active) setUserPaused(false);
          },
          onPauseChange: (next) => {
            pauseStateRef.current = next;
            setPauseState(next);
            if (next.paused) {
              setStatus(
                next.remote && !next.local
                  ? next.remoteReason === "background"
                    ? "Other device is in the background"
                    : "Paused on the other device"
                  : next.localReason === "background"
                    ? "Paused while this page is in the background"
                    : "Transfer paused",
              );
            } else if (transferActiveRef.current) setStatus("Transferring");
          },
          onCancelled: (reason) => {
            transferActiveRef.current = false;
            setTransferActive(false);
            setCancelled(true);
            setStatus(reason);
          },
          onComplete: () => {
            setComplete(true);
            transferActiveRef.current = false;
            setTransferActive(false);
            setStatus("Transfer complete");
          },
          onError: (message) => {
            setError(message);
            setStatus("Transfer interrupted");
          },
        },
        reconnectGraceSeconds,
      );
      peerRef.current = peer;
      for (const signal of pendingSignals.current.splice(0))
        await peer.handleSignal(signal);
      return peer;
    })();
    return peerSetupRef.current;
  };

  messageHandlerRef.current = (message) => {
    switch (message.type) {
      case "room-created":
        setRoomCode(message.code);
        setStatus("Waiting for a receiver");
        history.replaceState(null, "", `/send/${message.code}`);
        break;
      case "join-pending":
        setPairPhrase(message.phrase);
        setStatus("Waiting for sender approval");
        break;
      case "join-request":
        setRequest({
          requestId: message.requestId,
          deviceName: message.deviceName,
          phrase: message.phrase,
        });
        setStatus("Receiver is asking to connect");
        break;
      case "peer-approved":
        setRequest(undefined);
        setPeerName(message.peerName);
        setStatus("Connecting devices…");
        void setupPeer(message.role)
          .then((peer) =>
            message.role === "sender"
              ? peer.startSender(filesRef.current)
              : undefined,
          )
          .catch((reason: unknown) =>
            setError(
              reason instanceof Error
                ? reason.message
                : "Could not start peer connection",
            ),
          );
        break;
      case "signal": {
        const signal = message.data as SignalData;
        if (peerRef.current) void peerRef.current.handleSignal(signal);
        else pendingSignals.current.push(signal);
        break;
      }
      case "peer-left":
      case "join-rejected":
        peerRef.current?.cancel(message.reason);
        setError(message.reason);
        setStatus("Session ended");
        break;
      case "error":
        if (message.code === "PEER_OFFLINE" && transferActiveRef.current) {
          setStatus("Waiting for the other device to reconnect…");
          peerRef.current?.recover();
        } else setError(message.message);
        break;
      case "resumed":
        setStatus(
          message.peerConnected
            ? "Session restored"
            : "Waiting for the other device",
        );
        if (message.peerConnected) peerRef.current?.recover();
        break;
      case "peer-online":
        setStatus("Other device reconnected. Restoring transfer…");
        peerRef.current?.recover();
        break;
      case "recovery-requested":
        setStatus("Other device requested reconnection");
        peerRef.current?.recover(true);
        break;
      case "pong":
        break;
    }
  };

  useEffect(() => {
    let active = true;
    void cleanupStaleTransfers().catch(() => undefined);
    void signalingRef.current?.connect().catch(() => {
      if (active) setError("The signaling service is unavailable");
    });
    return () => {
      active = false;
      peerRef.current?.close();
      signalingRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!shareUrl) return;
    void QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#102a28", light: "#ffffff" },
    }).then(setQrData);
  }, [shareUrl]);

  useEffect(() => {
    const preventClose = (event: BeforeUnloadEvent) => {
      if (progress && !complete && !cancelled) event.preventDefault();
    };
    window.addEventListener("beforeunload", preventClose);
    return () => window.removeEventListener("beforeunload", preventClose);
  }, [progress, complete, cancelled]);

  const beginSend = async (selected: File[]) => {
    if (selected.length === 0) return;
    if (selected.length > 100) {
      setError("Choose 100 files or fewer per transfer");
      return;
    }
    filesRef.current = selected;
    setFiles(selected);
    setMode("send");
    setError("");
    setStatus("Creating secure room…");
    try {
      await signalingRef.current?.send({ type: "create-room", deviceName });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not create room",
      );
    }
  };

  const joinRoom = async () => {
    if (!validRoomCode(roomCode))
      return setError("Enter a six-digit room code");
    setMode("receive");
    setError("");
    setStatus("Requesting access…");
    history.replaceState(null, "", `/receive/${roomCode}`);
    try {
      await signalingRef.current?.send({
        type: "join-room",
        code: roomCode,
        deviceName,
      });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not join room",
      );
    }
  };

  const approve = (approved: boolean) => {
    if (!request) return;
    void signalingRef.current?.send({
      type: "approve-join",
      requestId: request.requestId,
      approved,
    });
    if (!approved) setRequest(undefined);
  };

  const receiveFiles = async (destination: "folder" | "browser") => {
    if (!manifest || !peerRef.current) return;
    setError("");
    try {
      const selected = await createReceiveSink(
        manifest.transferId,
        destination,
        manifest.totalBytes,
      );
      setDirectToFolder(selected.directToFolder);
      peerRef.current.accept(selected.sink);
      setStatus("Starting transfer…");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        setError(
          "No folder was selected. You can receive to your browser Downloads instead.",
        );
        return;
      }
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not prepare destination storage",
      );
    }
  };

  const togglePause = () => {
    if (!peerRef.current || !transferActive) return;
    const next = !userPaused;
    setUserPaused(next);
    peerRef.current.setPaused("user", next);
  };

  const stopTransfer = () => {
    if (!peerRef.current || !transferActive) return;
    const reason =
      mode === "send"
        ? "Transfer stopped by sender"
        : "Transfer stopped by receiver";
    peerRef.current.cancel(reason);
  };

  const goHome = () => {
    peerRef.current?.cancel("Session closed");
    location.href = "/";
  };

  if (!supportsTransfer) {
    return (
      <Shell connected={signalingConnected}>
        <section className="unsupported card">
          <WifiOff size={38} />
          <h1>This browser cannot create peer-to-peer transfers</h1>
          <p>
            Open this page in a current version of Chrome, Edge, Firefox, or
            Safari.
          </p>
        </section>
      </Shell>
    );
  }

  return (
    <Shell connected={signalingConnected}>
      {mode === "home" && (
        <Home
          roomCode={roomCode}
          setRoomCode={(value) =>
            setRoomCode(value.replace(/\D/g, "").slice(0, 6))
          }
          deviceName={deviceName}
          setDeviceName={setDeviceName}
          onFiles={(selected) => void beginSend(selected)}
          onJoin={() => void joinRoom()}
          dragging={dragging}
          setDragging={setDragging}
          error={error}
        />
      )}
      {mode === "send" && (
        <TransferShell
          title="Send files"
          onBack={goHome}
          status={status}
          error={error}
        >
          {!roomCode ? (
            <LoadingPanel label="Creating a private room…" />
          ) : (
            <>
              <section className="share-grid">
                <div className="qr-card card">
                  <div className="section-heading">
                    <QrCode size={19} /> Scan to connect
                  </div>
                  {qrData && (
                    <img
                      className="qr-image"
                      src={qrData}
                      alt={`QR code for room ${roomCode}`}
                    />
                  )}
                  <p>The receiver scans this with their camera.</p>
                </div>
                <div className="share-details card">
                  <span className="eyebrow">Room code</span>
                  <div
                    className="room-code"
                    aria-label={`Room code ${roomCode}`}
                  >
                    {roomCode.slice(0, 3)} {roomCode.slice(3)}
                  </div>
                  <p>Pair within 10 minutes; active transfers stay open.</p>
                  <button
                    className="button secondary"
                    onClick={() => void navigator.clipboard.writeText(shareUrl)}
                  >
                    <Link2 size={17} /> Copy share link
                  </button>
                </div>
              </section>
              {request && (
                <section className="approval card accent-card">
                  <div className="approval-icon">
                    <ShieldCheck size={25} />
                  </div>
                  <div>
                    <span className="eyebrow">Connection request</span>
                    <h2>Is this your other device?</h2>
                    <p>
                      <strong>{request.deviceName}</strong> is showing the
                      phrase:
                    </p>
                    <div className="phrase">{request.phrase}</div>
                  </div>
                  <div className="approval-actions">
                    <button
                      className="button secondary"
                      onClick={() => approve(false)}
                    >
                      <X size={17} /> Deny
                    </button>
                    <button
                      className="button primary"
                      onClick={() => approve(true)}
                    >
                      <Check size={17} /> Approve
                    </button>
                  </div>
                </section>
              )}
              <TransferOverview
                files={files.map((file) => ({
                  id: file.name,
                  name: file.name,
                  size: file.size,
                }))}
                totalBytes={totalSelected}
                progress={progress}
                complete={complete}
                transport={transport}
                peerName={peerName}
                sender
                active={transferActive}
                pauseState={pauseState}
                userPaused={userPaused}
                cancelled={cancelled}
                lifecycle={lifecycle}
                onTogglePause={togglePause}
                onStop={stopTransfer}
              />
            </>
          )}
        </TransferShell>
      )}
      {mode === "receive" && (
        <TransferShell
          title="Receive files"
          onBack={goHome}
          status={status}
          error={error}
        >
          {!pairPhrase && !peerName ? (
            <section className="join-card card">
              <div className="join-icon">
                <ArrowDownToLine size={28} />
              </div>
              <h1>Join a nearby transfer</h1>
              <p>
                The sender will approve this device before any file details are
                shared.
              </p>
              <label className="field-label" htmlFor="receiver-name">
                This device
              </label>
              <input
                id="receiver-name"
                className="text-input"
                value={deviceName}
                maxLength={48}
                onChange={(event) => setDeviceName(event.target.value)}
              />
              <label className="field-label" htmlFor="receiver-code">
                Six-digit room code
              </label>
              <input
                id="receiver-code"
                className="code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000 000"
                value={roomCode}
                onChange={(event) =>
                  setRoomCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
              />
              <button
                className="button primary wide"
                disabled={!validRoomCode(roomCode)}
                onClick={() => void joinRoom()}
              >
                Request to join <Send size={17} />
              </button>
            </section>
          ) : pairPhrase && !peerName ? (
            <section className="waiting card">
              <div className="pulse-ring">
                <LockKeyhole size={27} />
              </div>
              <span className="eyebrow">Confirm on the sender</span>
              <h1>{pairPhrase}</h1>
              <p>
                Check that this exact phrase appears on the sending device, then
                approve the request there.
              </p>
            </section>
          ) : manifest && !progress && !complete ? (
            <section className="manifest card">
              <div className="manifest-title">
                <div>
                  <span className="eyebrow">From {peerName}</span>
                  <h1>
                    {manifest.files.length}{" "}
                    {manifest.files.length === 1 ? "file" : "files"} ready
                  </h1>
                </div>
                <strong>{formatBytes(manifest.totalBytes)}</strong>
              </div>
              <FileList files={manifest.files} />
              <div className="storage-note">
                <ArrowDownToLine size={18} />
                <span>
                  Files stream through SHA-256 verification. Only complete,
                  verified files are finalized in your browser&apos;s normal
                  Downloads location.
                </span>
              </div>
              <div className="manifest-actions">
                <button
                  className="button primary wide"
                  onClick={() => void receiveFiles("browser")}
                >
                  Receive to Downloads <ArrowDownToLine size={18} />
                </button>
                {window.showDirectoryPicker && (
                  <button
                    className="button secondary wide"
                    onClick={() => void receiveFiles("folder")}
                  >
                    Choose another folder <FolderDown size={18} />
                  </button>
                )}
              </div>
            </section>
          ) : (
            <TransferOverview
              files={manifest?.files ?? []}
              totalBytes={manifest?.totalBytes ?? 0}
              progress={progress}
              complete={complete}
              transport={transport}
              peerName={peerName}
              savedFiles={savedFiles}
              directToFolder={directToFolder}
              active={transferActive}
              pauseState={pauseState}
              userPaused={userPaused}
              cancelled={cancelled}
              lifecycle={lifecycle}
              onTogglePause={togglePause}
              onStop={stopTransfer}
            />
          )}
        </TransferShell>
      )}
    </Shell>
  );
}

function Shell({
  connected,
  children,
}: {
  connected: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Transfer Anywhere home">
          <span className="brand-mark">
            <Zap size={17} fill="currentColor" />
          </span>
          <span>Transfer Anywhere</span>
        </a>
        <div
          className={`signal-pill ${connected ? "online" : ""}`}
          role="status"
        >
          <span />
          {connected ? "Service ready" : "Connecting"}
        </div>
      </header>
      <main>{children}</main>
      <footer>
        <LockKeyhole size={14} /> Peer-to-peer and encrypted. File contents
        never touch our server.
      </footer>
    </div>
  );
}

function Home(props: {
  roomCode: string;
  setRoomCode: (value: string) => void;
  deviceName: string;
  setDeviceName: (value: string) => void;
  onFiles: (files: File[]) => void;
  onJoin: () => void;
  dragging: boolean;
  setDragging: (value: boolean) => void;
  error: string;
}) {
  const dragDepth = useRef(0);

  const dragHasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    if (!dragHasFiles(event)) return;
    dragDepth.current += 1;
    props.setDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) props.setDragging(false);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = 0;
    props.setDragging(false);
    const dropped = [...event.dataTransfer.files];
    if (dropped.length > 0) props.onFiles(dropped);
  };

  return (
    <div className="home-layout">
      <section className="hero">
        <div className="hero-badge">
          <Wifi size={14} /> Direct by default
        </div>
        <h1>
          Send files.
          <br />
          Skip the cloud.
        </h1>
        <p>
          Fast device-to-device transfer in your browser. No account, upload, or
          installation required.
        </p>
        <div className="trust-row">
          <span>
            <Zap size={16} /> Local-first
          </span>
          <span>
            <ShieldCheck size={16} /> SHA-256 verified
          </span>
          <span>
            <Gauge size={16} /> Low-memory streaming
          </span>
        </div>
      </section>

      <section
        className="transfer-console card"
        aria-label="Start a file transfer"
      >
        <div
          className={`drop-zone ${props.dragging ? "dragging" : ""}`}
          onDragEnter={handleDragEnter}
          onDragOver={(event) => {
            event.preventDefault();
            if (dragHasFiles(event)) event.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="drop-icon">
            <UploadCloud size={25} />
          </div>
          <span className="eyebrow">Send files</span>
          <h2>
            {props.dragging ? "Drop to start" : "Drag and drop files here"}
          </h2>
          <p>Any file type, up to 100 files per transfer.</p>
          <label className="button primary native-file-picker">
            Choose files <UploadCloud size={17} />
            <input
              aria-label="Choose files to send"
              type="file"
              multiple
              onChange={(event) =>
                props.onFiles([...(event.target.files ?? [])])
              }
            />
          </label>
          <small>
            Nothing leaves this device until you approve a receiver.
          </small>
        </div>

        <div className="console-divider">
          <span>or receive</span>
        </div>

        <div className="receive-panel">
          <div className="receive-heading">
            <div className="receive-icon">
              <ArrowDownToLine size={19} />
            </div>
            <div>
              <span className="eyebrow">Receive files</span>
              <h2>Join with a room code</h2>
            </div>
          </div>
          <label className="field-label" htmlFor="home-device">
            Device name
          </label>
          <input
            id="home-device"
            className="text-input"
            value={props.deviceName}
            maxLength={48}
            onChange={(event) => props.setDeviceName(event.target.value)}
          />
          <div className="join-row">
            <input
              aria-label="Six-digit room code"
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000 000"
              value={props.roomCode}
              onChange={(event) => props.setRoomCode(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && props.onJoin()}
            />
            <button
              className="button dark"
              disabled={!validRoomCode(props.roomCode)}
              onClick={props.onJoin}
            >
              Connect <ArrowDownToLine size={17} />
            </button>
          </div>
          {props.error && <p className="inline-error">{props.error}</p>}
        </div>
      </section>
    </div>
  );
}

function TransferShell({
  title,
  onBack,
  status,
  error,
  children,
}: {
  title: string;
  onBack: () => void;
  status: string;
  error: string;
  children: React.ReactNode;
}) {
  return (
    <div className="transfer-page">
      <div className="page-heading">
        <button
          className="icon-button"
          onClick={onBack}
          aria-label="Close transfer"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <span className="eyebrow">{title}</span>
          <h1 aria-live="polite">{status}</h1>
        </div>
      </div>
      {error && (
        <div className="error-banner">
          <WifiOff size={18} />
          <span>{error}</span>
        </div>
      )}
      {children}
    </div>
  );
}

function LoadingPanel({ label }: { label: string }) {
  return (
    <section className="waiting card">
      <div className="spinner" />
      <h2>{label}</h2>
    </section>
  );
}

function TransferOverview(props: {
  files: { id: string; name: string; size: number }[];
  totalBytes: number;
  progress?: TransferProgress | undefined;
  complete: boolean;
  transport: TransportKind;
  peerName: string;
  sender?: boolean | undefined;
  savedFiles?: SavedFile[] | undefined;
  directToFolder?: boolean | undefined;
  active: boolean;
  pauseState: TransferPauseState;
  userPaused: boolean;
  cancelled: boolean;
  lifecycle: {
    backgrounded: boolean;
    screenAwake: boolean;
    wakeLockSupported: boolean;
  };
  onTogglePause: () => void;
  onStop: () => void;
}) {
  const percent = props.complete
    ? 100
    : props.progress && props.totalBytes
      ? Math.min(100, (props.progress.totalBytes / props.totalBytes) * 100)
      : 0;
  const route = {
    "local-direct": {
      label: "Local network — no file data online",
      detail:
        "The selected file-transfer path stays on a private or local network.",
    },
    direct: {
      label: "Direct connection — internet may be used",
      detail:
        "The browsers are connected directly without TURN, but the browser cannot prove whether this path stays local.",
    },
    relayed: {
      label: "Internet relay — data usage applies",
      detail:
        "The encrypted file transfer is passing through the TURN relay because a direct path was unavailable.",
    },
    unknown: {
      label: "Checking file route",
      detail:
        "The browser is still determining the selected file-transfer path.",
    },
  } satisfies Record<TransportKind, { label: string; detail: string }>;
  const transport = route[props.transport];
  const slowThreshold =
    props.transport === "relayed" ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
  const slowTransfer = Boolean(
    props.progress &&
    props.totalBytes >= 32 * 1024 * 1024 &&
    props.progress.totalBytes >= 16 * 1024 * 1024 &&
    props.progress.bytesPerSecond < slowThreshold,
  );
  const senderSourceAdvice = props.sender
    ? " If the sender is a phone, choose a file stored in Internal storage or Downloads; cloud-backed and SD-card providers can still limit source reads."
    : "";
  const speedAdvice =
    props.transport === "relayed"
      ? "This network blocked a direct path, so the encrypted file is using the internet relay. Divide a speed test's Mbps by 8 for the theoretical MB/s ceiling: 8 Mbps is at most 1 MB/s here before protocol overhead. The slower upload or download side sets the limit."
      : props.transport === "local-direct"
        ? "The local route is confirmed, so the server is not limiting it. Keep both screens active, disable battery or data saver, move the devices closer, and use a 5 GHz hotspot. A phone acting as both hotspot and transfer device can be limited by its shared radio."
        : "The browsers are connected directly. On different networks, the slower sender upload or receiver download sets the limit. Divide a speed test's Mbps by 8 for the theoretical MB/s ceiling: 8 Mbps is at most 1 MB/s here before protocol overhead.";
  return (
    <section className="overview card">
      <div className="overview-header">
        <div className={`large-status ${props.complete ? "complete" : ""}`}>
          {props.complete ? <CheckCircle2 size={27} /> : <Zap size={27} />}
        </div>
        <div>
          <span className="eyebrow">
            {props.complete
              ? "Finished"
              : props.peerName
                ? `Connected to ${props.peerName}`
                : "Waiting"}
          </span>
          <h2>
            {props.complete
              ? "Everything arrived safely"
              : props.progress
                ? `${Math.round(percent)}% received`
                : "Ready when the other device is"}
          </h2>
        </div>
        <div
          className={`route-pill ${props.transport}`}
          title={transport.detail}
          aria-label={`${transport.label}. ${transport.detail}`}
        >
          <Wifi size={15} />
          {transport.label}
        </div>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Receiver-confirmed transfer progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="progress-meta">
        <span>
          {formatBytes(
            props.progress?.totalBytes ??
              (props.complete ? props.totalBytes : 0),
          )}{" "}
          confirmed of {formatBytes(props.totalBytes)}
        </span>
        <strong>
          {props.progress?.bytesPerSecond
            ? formatRate(props.progress.bytesPerSecond)
            : props.progress
              ? "Measuring…"
              : "—"}
        </strong>
      </div>
      <FileList
        files={props.files}
        savedFiles={props.savedFiles}
        directToFolder={props.directToFolder}
      />
      {props.active && !props.complete && (
        <>
          <div className="transfer-actions">
            <button
              className="button secondary"
              disabled={props.pauseState.remote && !props.userPaused}
              onClick={props.onTogglePause}
            >
              {props.userPaused ? (
                <>
                  <Play size={17} /> Resume transfer
                </>
              ) : props.pauseState.remote ? (
                <>
                  <Pause size={17} />{" "}
                  {props.pauseState.remoteReason === "background"
                    ? "Other device is in background"
                    : "Paused on other device"}
                </>
              ) : (
                <>
                  <Pause size={17} /> Pause transfer
                </>
              )}
            </button>
            <button className="button danger" onClick={props.onStop}>
              <Square size={15} fill="currentColor" /> Stop transfer
            </button>
          </div>
          <div className="lifecycle-note">
            {props.lifecycle.screenAwake
              ? "Screen is being kept awake. Keep this page visible for uninterrupted browser transfers."
              : props.lifecycle.wakeLockSupported
                ? "Keep this page visible. Power-saving settings can release the screen lock and pause browser work."
                : "Keep this page and screen visible. This browser cannot prevent background suspension."}
          </div>
        </>
      )}
      {props.cancelled && (
        <div className="stopped-note">
          <Square size={15} fill="currentColor" /> Transfer stopped. Partially
          received data was discarded.
        </div>
      )}
      {slowTransfer && !props.complete && (
        <div className="network-note">
          <Gauge size={17} />{" "}
          <span>
            <strong>
              {props.transport === "local-direct"
                ? "Local transfer is slower than expected."
                : "About this internet speed."}
            </strong>{" "}
            {speedAdvice}
            {senderSourceAdvice}
          </span>
        </div>
      )}
      {props.complete && !props.sender && props.directToFolder && (
        <div className="success-note">
          <Check size={17} /> Saved directly to your chosen folder.
        </div>
      )}
      {props.complete && !props.sender && !props.directToFolder && (
        <div className="success-note">
          <Check size={17} /> Complete, verified files were sent to your browser
          Downloads. Use a file&apos;s Download button if your browser blocked
          an automatic download.
        </div>
      )}
    </section>
  );
}

function FileList({
  files,
  savedFiles = [],
  directToFolder = false,
}: {
  files: { id: string; name: string; size: number }[];
  savedFiles?: SavedFile[] | undefined;
  directToFolder?: boolean | undefined;
}) {
  return (
    <div className="file-list">
      {files.map((file) => {
        const saved = savedFiles.find((item) => item.fileId === file.id);
        return (
          <div className="file-row" key={file.id}>
            <div className="file-icon">
              <File size={19} />
            </div>
            <div className="file-name">
              <strong>{file.name}</strong>
              <span>{formatBytes(file.size)}</span>
            </div>
            {saved?.url ? (
              <a
                className="download-link"
                href={saved.url}
                download={saved.name}
              >
                <ArrowDownToLine size={16} /> Download
              </a>
            ) : saved || directToFolder ? (
              <CheckCircle2 className="file-check" size={19} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
