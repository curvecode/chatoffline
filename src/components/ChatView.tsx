import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bluetooth,
  Check,
  CheckCheck,
  Clock,
  Cloud,
  Copy,
  Info,
  KeyRound,
  Link2,
  Lock,
  Pencil,
  Radar,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { Translations } from '../i18n';
import {
  BROADCAST_CHANNEL_ID,
  SCHEMA_LIMITS,
  type ChatMessage,
  type PeerDevice,
} from '../types';
import { getPeerDisplayName } from '../lib/meshRouting';
import { formatSafetyCode } from '../lib/crypto';
import { getBleSessionStatus, type BluetoothDiagnostic } from '../lib/bluetooth';
import { buildRoomInviteUrl, formatRoomCodeDisplay } from '../lib/liveRelay';
import { SignalBars } from './SignalBars';
import { BleDiagnosticNotice } from './BleDiagnosticNotice';

interface ChatViewProps {
  t: Translations;
  selectedPeerId: string | null;
  peer: PeerDevice | null;
  allPeers: PeerDevice[];
  messages: ChatMessage[];
  bleRadioEnabled: boolean;
  isOnline: boolean;
  offlineOnlyMode: boolean;
  isVerifiedUser: boolean;
  bleDiagnostic: BluetoothDiagnostic | null;
  lastBleError: string | null;
  scanningBle: boolean;
  onScanRealBle: () => void;
  onOpenP2PModal: (tab?: 'firebase' | 'webrtc') => void;
  onCloseLiveRoom: (peerId: string) => void;
  onReconnectGatt: (peerId: string) => void;
  onSendMessage: (text: string) => void;
  onUpdateAlias: (peerId: string, alias: string) => void;
  onOpenSafetyModal: (peer: PeerDevice) => void;
  onTogglePeerPower: (peerId: string) => void;
  onToggleTrustedRelay: (peerId: string) => void;
  onFlushQueue: (peerId?: string) => void;
  onClearHistory: (peerId: string) => void;
  onDeleteDevice: (peerId: string) => void;
  onOpenMeshMap: (peerId?: string) => void;
  onBackMobile: () => void;
}

function formatMessageTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatView({
  t,
  selectedPeerId,
  peer,
  allPeers,
  messages,
  bleRadioEnabled,
  isOnline,
  offlineOnlyMode,
  isVerifiedUser,
  bleDiagnostic,
  lastBleError,
  scanningBle,
  onScanRealBle,
  onOpenP2PModal,
  onCloseLiveRoom,
  onReconnectGatt,
  onSendMessage,
  onUpdateAlias,
  onOpenSafetyModal,
  onTogglePeerPower,
  onToggleTrustedRelay,
  onFlushQueue,
  onClearHistory,
  onDeleteDevice,
  onOpenMeshMap,
  onBackMobile,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState('');
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [inspectedMsgId, setInspectedMsgId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedBannerKey, setCopiedBannerKey] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const submittedLockRef = useRef(false);

  const isBroadcast = selectedPeerId === BROADCAST_CHANNEL_ID;

  const copyRoomValue = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedBannerKey(key);
      setTimeout(() => setCopiedBannerKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  useEffect(() => {
    setEditingAlias(false);
    setConfirmClear(false);
    setInspectedMsgId(null);
    submittedLockRef.current = false;
    if (peer) {
      setAliasInput(peer.alias);
    }
  }, [selectedPeerId, peer?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedPeerId]);

  if (!selectedPeerId || (!isBroadcast && !peer)) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-[#0B0F17]">
        <div className="w-12 h-12 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-sky-600 dark:text-sky-400 mb-4">
          <Radio className="w-5 h-5" />
        </div>
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
          {t.chat.emptyTitle}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mt-2 leading-relaxed">
          {t.chat.emptyDesc}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenP2PModal('firebase')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Link2 className="w-4 h-4" />
            {t.chat.connectP2P}
          </button>
          <button
            type="button"
            onClick={onScanRealBle}
            disabled={scanningBle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Bluetooth className="w-4 h-4" />
            {scanningBle ? t.mesh.scanning : t.mesh.scanRealBle}
          </button>
          <button
            type="button"
            onClick={() => onOpenMeshMap()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Radar className="w-4 h-4" />
            {t.nav.mesh}
          </button>
        </div>
        <BleDiagnosticNotice
          diagnostic={bleDiagnostic}
          lastError={lastBleError}
          t={t}
          className="mt-6 max-w-md text-left"
        />
      </div>
    );
  }

  const reachableCount = allPeers.filter((p) => p.connectionState !== 'out-of-range').length;
  const isOutOfRange = !isBroadcast && peer ? peer.connectionState === 'out-of-range' : false;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittedLockRef.current) return;
    const cleaned = draft.trim();
    if (!cleaned) return;
    submittedLockRef.current = true;
    setDraft('');
    onSendMessage(cleaned.slice(0, SCHEMA_LIMITS.MESSAGE_TEXT_MAX));
  };

  const handleSaveAlias = () => {
    if (!peer) return;
    onUpdateAlias(peer.id, aliasInput.trim().slice(0, SCHEMA_LIMITS.ALIAS_MAX));
    setEditingAlias(false);
  };

  const isWebBle = !isBroadcast && peer?.source === 'web-bluetooth';
  const isFirebase = !isBroadcast && peer?.source === 'firebase-relay';
  const isWebRtc = !isBroadcast && peer?.source === 'webrtc-p2p';
  const isIpTransport = isFirebase || isWebRtc;
  const hideRssi = isWebBle || isIpTransport;
  const firebaseCanSend = Boolean(
    isFirebase && peer?.roomStatus === 'active' && isOnline && !offlineOnlyMode && isVerifiedUser,
  );
  const webrtcCanSend = Boolean(isWebRtc && peer?.webrtcState === 'open');
  const bleSession = isWebBle && peer ? getBleSessionStatus(peer.id) : null;
  const hasLiveUart = Boolean(isWebBle && (peer?.hasUartService || bleSession?.hasUartService));
  const discoveredServices =
    peer?.discoveredServices && peer.discoveredServices.length > 0
      ? peer.discoveredServices
      : bleSession?.discoveredServices ?? [];

  const retryableQueuedCount = messages.filter(
    (m) => (m.status === 'queued' && !m.awaitingPeerReceipt) || m.status === 'failed',
  ).length;
  const canRetryNow = isFirebase
    ? firebaseCanSend
    : isWebRtc
      ? webrtcCanSend
      : bleRadioEnabled && !isOutOfRange && (!isWebBle || hasLiveUart);

  const statusMeta = isBroadcast
    ? `${reachableCount}/${allPeers.length} ${t.status.connectable.toLowerCase()} · ${t.chat.e2eeShort}`
    : peer
      ? isFirebase
        ? peer.roomStatus === 'active'
          ? isOnline && !offlineOnlyMode && isVerifiedUser
            ? `${t.chat.firebaseActiveStatus} · ${t.chat.e2eeShort}`
            : t.status.offlineMode
          : peer.roomStatus === 'closed'
            ? t.chat.firebaseClosedStatus
            : t.chat.firebaseWaitingStatus
        : isWebRtc
          ? peer.webrtcState === 'open'
            ? `${t.chat.webrtcOpenStatus} · ${t.chat.e2eeShort}`
            : peer.webrtcState === 'connecting'
              ? t.chat.webrtcConnectingStatus
              : t.chat.webrtcClosedStatus
          : peer.source === 'web-bluetooth'
            ? !peer.poweredOn
              ? t.status.poweredOff
              : hasLiveUart
                ? `${t.chat.uartReadyStatus} · ${t.chat.e2eeShort}`
                : t.chat.noUartShortStatus
            : peer.connectionState === 'direct'
              ? `${t.status.direct} · ${peer.rssi} dBm · ${peer.distanceMeters}m · ${t.chat.e2eeShort}`
              : peer.connectionState === 'mesh'
                ? `${t.status.mesh} (${peer.hopCount} ${peer.hopCount === 1 ? t.status.hop : t.status.hops}) · ${peer.rssi} dBm · ${t.chat.e2eeShort}`
                : `${peer.poweredOn ? t.status.outOfRange : t.status.poweredOff} · ${peer.distanceMeters}m`
      : '';

  const statusTone = isBroadcast
    ? 'text-sky-700 dark:text-sky-400'
    : isFirebase
      ? firebaseCanSend
        ? 'text-emerald-700 dark:text-emerald-400'
        : peer?.roomStatus === 'closed'
          ? 'text-slate-500 dark:text-slate-400'
          : 'text-amber-700 dark:text-amber-400'
      : isWebRtc
        ? webrtcCanSend
          ? 'text-emerald-700 dark:text-emerald-400'
          : peer?.webrtcState === 'connecting'
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-slate-500 dark:text-slate-400'
        : peer?.source === 'web-bluetooth'
          ? !peer.poweredOn
            ? 'text-slate-500 dark:text-slate-400'
            : hasLiveUart
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-amber-700 dark:text-amber-400'
          : peer?.connectionState === 'direct'
            ? 'text-emerald-700 dark:text-emerald-400'
            : peer?.connectionState === 'mesh'
              ? 'text-sky-700 dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="flex-1 flex h-full min-w-0 bg-slate-50 dark:bg-[#0B0F17]">
      <div className="flex-1 flex flex-col h-full min-w-0">
        {/* Clean Minimalist Chat Header */}
        <header className="h-16 px-4 sm:px-6 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackMobile}
              aria-label={t.chat.backToList}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              {editingAlias && peer ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    maxLength={SCHEMA_LIMITS.ALIAS_MAX}
                    value={aliasInput}
                    onChange={(e) => setAliasInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveAlias();
                      if (e.key === 'Escape') setEditingAlias(false);
                    }}
                    placeholder={t.chat.aliasPlaceholder}
                    className="h-8 px-2.5 text-sm rounded-md bg-slate-100 dark:bg-[#0B0F17] border border-sky-600/50 text-slate-900 dark:text-slate-100 w-44 sm:w-56"
                  />
                  <button
                    type="button"
                    onClick={handleSaveAlias}
                    className="px-2.5 h-8 text-xs font-medium rounded-md bg-sky-600 hover:bg-sky-700 text-white whitespace-nowrap"
                  >
                    {t.chat.saveAlias}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingAlias(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label={t.chat.cancel}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isBroadcast ? t.sidebar.broadcastTitle : peer ? getPeerDisplayName(peer) : ''}
                  </h1>
                  {peer && (
                    <button
                      type="button"
                      onClick={() => {
                        setAliasInput(peer.alias);
                        setEditingAlias(true);
                      }}
                      title={t.chat.editAlias}
                      aria-label={t.chat.editAlias}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <div className={`flex items-center gap-1.5 text-xs truncate tabular-nums ${statusTone}`}>
                {peer &&
                  (isFirebase ? (
                    <Cloud className="w-3.5 h-3.5 shrink-0" />
                  ) : isWebRtc ? (
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                  ) : peer.source === 'web-bluetooth' ? (
                    hasLiveUart ? (
                      <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )
                  ) : (
                    <SignalBars rssi={peer.rssi} connectionState={peer.connectionState} />
                  ))}
                <span className="truncate">{statusMeta}</span>
                {peer && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>
                    <span className="hidden sm:inline font-mono text-[11px] text-slate-400 dark:text-slate-500">
                      {peer.deviceAddress}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {peer && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSafetyModal(peer)}
                  title={t.chat.verifyKey}
                  aria-label={t.chat.verifyKey}
                  className={`p-2 rounded-lg transition-colors ${
                    peer.verifiedFingerprint
                      ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMeshMap(peer.id)}
                  title={t.chat.openMesh}
                  aria-label={t.chat.openMesh}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Radar className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowInfoDrawer((v) => !v)}
                  title={t.chat.deviceInfo}
                  aria-label={t.chat.deviceInfo}
                  className={`p-2 rounded-lg transition-colors ${
                    showInfoDrawer
                      ? 'bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </header>

        {/* Contextual Routing Chain Strip (shown cleanly when multi-hop mesh route is active) */}
        {peer && !hideRssi && peer.connectionState === 'mesh' && peer.routePath.length > 2 && (
          <div className="px-4 sm:px-6 py-2 bg-sky-50/70 dark:bg-sky-500/5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-sky-800 dark:text-sky-300">
              <span className="font-medium shrink-0">{t.chat.routeLabel}:</span>
              <span className="truncate font-mono text-[11px]">
                {peer.routePath.join(' → ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenMeshMap(peer.id)}
              className="text-sky-700 dark:text-sky-400 hover:underline font-medium whitespace-nowrap shrink-0"
            >
              {t.chat.openMesh}
            </button>
          </div>
        )}

        {/* Firebase E2EE Live Room status banners */}
        {isFirebase && peer && peer.roomStatus === 'waiting' && peer.roomCode && (
          <div className="px-4 sm:px-6 py-2.5 bg-sky-50/80 dark:bg-sky-500/10 border-b border-sky-200/80 dark:border-sky-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-sky-900 dark:text-sky-200">
            <div className="flex items-start gap-2 min-w-0">
              <Cloud className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
              <div className="min-w-0">
                <span className="leading-snug">{t.chat.roomWaitingBanner} </span>
                <span className="font-mono font-semibold tracking-wider select-all">
                  {formatRoomCodeDisplay(peer.roomCode)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0">
              <button
                type="button"
                onClick={() => void copyRoomValue(formatRoomCodeDisplay(peer.roomCode!), 'code')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-300 dark:border-sky-500/30 text-sky-900 dark:text-sky-200 hover:bg-sky-100/80 dark:hover:bg-sky-500/20 font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                {copiedBannerKey === 'code' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedBannerKey === 'code' ? t.settings.copied : t.chat.copyRoomCode}
              </button>
              <button
                type="button"
                onClick={() => void copyRoomValue(buildRoomInviteUrl(peer.roomCode!), 'link')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                {copiedBannerKey === 'link' ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                {copiedBannerKey === 'link' ? t.settings.copied : t.chat.copyInviteLink}
              </button>
            </div>
          </div>
        )}

        {isFirebase && peer && peer.roomStatus === 'closed' && (
          <div className="px-4 sm:px-6 py-2.5 bg-slate-100 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="leading-snug">{t.chat.roomClosedBanner}</span>
            <button
              type="button"
              onClick={() => onOpenP2PModal('firebase')}
              className="font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              {t.chat.connectP2P}
            </button>
          </div>
        )}

        {isFirebase && peer && peer.roomStatus === 'active' && (!isOnline || offlineOnlyMode || !isVerifiedUser) && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50/80 dark:bg-amber-500/10 border-b border-amber-200/80 dark:border-amber-500/20 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="leading-snug">{t.chat.roomOfflineBanner}</span>
          </div>
        )}

        {/* WebRTC P2P disconnected banner */}
        {isWebRtc && peer && peer.webrtcState !== 'open' && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50/80 dark:bg-amber-500/10 border-b border-amber-200/80 dark:border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="leading-snug">{t.chat.webrtcClosedBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenP2PModal('webrtc')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <Wifi className="w-3 h-3" />
              {t.chat.reconnectWebRtc}
            </button>
          </div>
        )}

        {/* Honest Web Bluetooth GATT Capability Banner (hairline border, no left stripe) */}
        {bleRadioEnabled && isWebBle && peer && !hasLiveUart && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50/80 dark:bg-amber-500/10 border-b border-amber-200/80 dark:border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span className="leading-relaxed">
                {bleSession?.hasSession ? t.chat.noUartBanner : t.chat.noSessionBanner}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-5 sm:pl-0">
              <button
                type="button"
                onClick={() => onOpenP2PModal('firebase')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Link2 className="w-3 h-3" />
                {t.chat.connectP2P}
              </button>
              {bleSession?.hasSession && (
                <button
                  type="button"
                  onClick={() => onReconnectGatt(peer.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  {t.chat.reconnectGatt}
                </button>
              )}
              <button
                type="button"
                onClick={onScanRealBle}
                disabled={scanningBle}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 disabled:opacity-60 font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Bluetooth className="w-3 h-3" />
                {t.chat.rescanBle}
              </button>
            </div>
          </div>
        )}

        {/* Offline / Out-of-range Auto-Save Queue Banner (BLE / Mesh peers only) */}
        {!isIpTransport && (!bleRadioEnabled || (isOutOfRange && !isWebBle)) && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50/80 dark:bg-amber-500/10 border-b border-amber-200/80 dark:border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="leading-snug">
                {!bleRadioEnabled ? t.chat.radioOffBanner : t.chat.offlineQueueBanner}
              </span>
            </div>
            {peer && !peer.poweredOn && (
              <button
                type="button"
                onClick={() => onTogglePeerPower(peer.id)}
                className="font-medium text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0"
              >
                {t.chat.restoreLink}
              </button>
            )}
          </div>
        )}

        {/* Queued retry banner when peer IS reachable with un-uploaded messages */}
        {canRetryNow && retryableQueuedCount > 0 && (
          <div className="px-4 sm:px-6 py-2 bg-slate-100 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
            <span className="tabular-nums">
              {retryableQueuedCount} {t.status.queued.toLowerCase()}
            </span>
            <button
              type="button"
              onClick={() => onFlushQueue(peer?.id)}
              className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              {t.chat.retryQueueNow}
            </button>
          </div>
        )}

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-4">
          {/* Quiet E2EE / Broadcast thread intro */}
          <div className="max-w-lg mx-auto text-center py-2">
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Lock className="w-3 h-3 shrink-0" />
              <span>{isBroadcast ? t.chat.broadcastNotice : t.chat.startFirstMessage}</span>
            </p>
          </div>

          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const isOut = msg.direction === 'outgoing';
              const isInspected = inspectedMsgId === msg.id;

              const statusIcon =
                msg.status === 'failed' ? (
                  <AlertCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                ) : msg.status === 'queued' ? (
                  <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                ) : msg.status === 'relaying' ? (
                  <RefreshCw className="w-3 h-3 text-sky-600 dark:text-sky-400 animate-spin" />
                ) : msg.syncedToCloud || msg.status === 'synced' ? (
                  <Cloud className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                ) : msg.status === 'delivered' ? (
                  <CheckCheck className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                ) : (
                  <Check className="w-3 h-3 text-slate-400" />
                );

              const transportLabel =
                msg.transport === 'ble-direct'
                  ? t.chat.transportDirect
                  : msg.transport === 'ble-mesh'
                    ? `${t.chat.transportMesh} (${msg.hopCount} ${msg.hopCount === 1 ? t.status.hop : t.status.hops})`
                    : msg.transport === 'broadcast-channel'
                      ? t.chat.transportTab
                      : msg.transport === 'firebase-relay'
                        ? t.chat.transportFirebase
                        : msg.transport === 'webrtc-p2p'
                          ? t.chat.transportWebRtc
                          : t.chat.transportCloud;

              const stateText =
                msg.status === 'failed'
                  ? t.status.failed
                  : msg.status === 'queued'
                    ? msg.awaitingPeerReceipt
                      ? t.status.awaitingPeerReceipt
                      : t.status.queued
                    : msg.status === 'relaying'
                      ? t.status.relaying
                      : msg.syncedToCloud || msg.status === 'synced'
                        ? t.status.synced
                        : msg.status === 'delivered'
                          ? t.status.delivered
                          : t.chat.savedLocally;

              const stateColor =
                msg.status === 'failed'
                  ? 'text-rose-600 dark:text-rose-400'
                  : msg.status === 'queued'
                    ? 'text-amber-600 dark:text-amber-400'
                    : '';

              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                >
                  {!isOut && msg.senderLabel && isBroadcast && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 px-1">
                      {msg.senderLabel}
                    </span>
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[68%] px-4 py-2.5 rounded-2xl text-[15px] leading-relaxed break-words ${
                      isOut
                        ? msg.status === 'queued' || msg.status === 'failed'
                          ? 'bg-sky-600/75 dark:bg-sky-600/60 text-white rounded-br-sm border border-amber-300/60 dark:border-amber-400/40'
                          : 'bg-sky-600 text-white rounded-br-sm'
                        : 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-sm'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {isInspected && (
                      <div
                        className={`mt-2.5 pt-2.5 border-t text-[11px] font-mono space-y-1.5 ${
                          isOut
                            ? 'border-white/20 text-sky-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <div>
                          <span className="font-sans font-medium opacity-80">{t.chat.cipherLabel}: </span>
                          <span className="break-all select-all">{msg.ciphertext}</span>
                        </div>
                        <div>
                          <span className="font-sans font-medium opacity-80">{t.chat.ivLabel}: </span>
                          <span className="break-all select-all">{msg.iv}</span>
                        </div>
                        {msg.routePath.length > 0 && (
                          <div>
                            <span className="font-sans font-medium opacity-80">{t.chat.routeLabel}: </span>
                            <span>{msg.routePath.join(' → ')}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clean unboxed inline message metadata */}
                  <div
                    className={`flex flex-wrap items-center gap-1.5 mt-1 px-1 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums ${
                      isOut ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span className="font-mono">{formatMessageTime(msg.sentAtMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{transportLabel}</span>
                    {isOut && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 font-medium ${stateColor}`}>
                          {statusIcon}
                          <span>{stateText}</span>
                        </span>
                        {((msg.status === 'queued' && !msg.awaitingPeerReceipt) ||
                          msg.status === 'failed') &&
                          canRetryNow && (
                            <button
                              type="button"
                              onClick={() => onFlushQueue(peer?.id)}
                              className="text-sky-600 dark:text-sky-400 hover:underline font-medium whitespace-nowrap"
                            >
                              {t.chat.retryQueueNow}
                            </button>
                          )}
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setInspectedMsgId(isInspected ? null : msg.id)}
                      className="inline-flex items-center gap-0.5 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                    >
                      <KeyRound className="w-2.5 h-2.5" />
                      <span>{isInspected ? t.chat.hideCipher : t.chat.inspectCipher}</span>
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
          <div ref={endRef} />
        </div>

        {/* Message Composer */}
        <form
          onSubmit={handleSubmit}
          className="px-4 sm:px-6 py-3.5 bg-white dark:bg-[#111827] border-t border-slate-200 dark:border-slate-800 shrink-0"
        >
          <div className="flex items-end gap-2.5 max-w-4xl mx-auto">
            <textarea
              rows={1}
              value={draft}
              maxLength={SCHEMA_LIMITS.MESSAGE_TEXT_MAX}
              onChange={(e) => {
                submittedLockRef.current = false;
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  if (e.nativeEvent.isComposing || e.keyCode === 229 || e.repeat) {
                    return;
                  }
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={
                isBroadcast
                  ? t.chat.inputBroadcastPlaceholder
                  : isFirebase
                    ? firebaseCanSend
                      ? t.chat.inputPlaceholder
                      : t.chat.inputOfflinePlaceholder
                    : isWebRtc
                      ? webrtcCanSend
                        ? t.chat.inputPlaceholder
                        : t.chat.inputOfflinePlaceholder
                      : isOutOfRange || !bleRadioEnabled
                        ? t.chat.inputOfflinePlaceholder
                        : t.chat.inputPlaceholder
              }
              className="flex-1 resize-none min-h-[42px] max-h-32 px-3.5 py-2.5 text-sm rounded-xl bg-slate-100/90 dark:bg-[#0B0F17] border border-transparent focus:border-sky-600/50 dark:focus:border-sky-400/50 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 leading-snug"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t.chat.send}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Optional Minimalist Peer Inspector Drawer (slide-over on mobile, inline on md+) */}
      <AnimatePresence>
        {showInfoDrawer && peer && !isBroadcast && (
          <>
            <motion.div
              key="info-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setShowInfoDrawer(false)}
              className="md:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px]"
            />
            <motion.aside
              key="info-panel"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 right-0 z-50 w-[min(20rem,88vw)] flex flex-col bg-white dark:bg-[#111827] border-l border-slate-200 dark:border-slate-800 shadow-xl md:relative md:inset-auto md:z-auto md:w-72 md:shadow-none md:shrink-0 overflow-y-auto"
            >
              <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.chat.deviceInfo}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowInfoDrawer(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-6 text-sm">
                <div className="space-y-1">
                  <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {getPeerDisplayName(peer)}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {peer.deviceName}
                  </p>
                  <p className="text-xs font-mono text-slate-400 dark:text-slate-500 select-all break-all">
                    {peer.deviceAddress}
                  </p>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{t.mesh.signal}</span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {hideRssi ? '—' : peer.poweredOn ? `${peer.rssi} dBm` : '—'}
                    </span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{t.mesh.distance}</span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {hideRssi ? '—' : `${peer.distanceMeters} m`}
                    </span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{t.mesh.sourceLabel}</span>
                    <span className="text-slate-800 dark:text-slate-200 text-right">
                      {peer.source === 'web-bluetooth'
                        ? t.mesh.sourceBle
                        : peer.source === 'broadcast-channel'
                          ? t.mesh.sourceTab
                          : peer.source === 'firebase-relay'
                            ? t.mesh.sourceFirebase
                            : peer.source === 'webrtc-p2p'
                              ? t.mesh.sourceWebRtc
                              : t.mesh.sourceSim}
                    </span>
                  </div>
                  {isFirebase && peer.roomCode && (
                    <div className="py-2.5 space-y-1.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t.p2p.roomCodeLabel}
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 select-all">
                          {formatRoomCodeDisplay(peer.roomCode)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyRoomValue(buildRoomInviteUrl(peer.roomCode!), 'drawer-link')}
                          className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                        >
                          {copiedBannerKey === 'drawer-link' ? t.settings.copied : t.chat.copyInviteLink}
                        </button>
                      </div>
                    </div>
                  )}

                  {isWebBle && (
                    <div className="py-2.5 space-y-1.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t.chat.gattServicesLabel}
                      </span>
                      {discoveredServices.length > 0 ? (
                        <ul className="space-y-1">
                          {discoveredServices.map((uuid) => (
                            <li
                              key={uuid}
                              className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all"
                            >
                              {uuid}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                          {t.chat.noUartServicesFound}
                        </p>
                      )}
                      {discoveredServices.length > 0 && !hasLiveUart && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug pt-0.5">
                          {t.chat.noUartServicesFound}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="py-2.5 space-y-1">
                    <span className="text-slate-500 dark:text-slate-400 block">{t.mesh.route}</span>
                    <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-words">
                      {peer.routePath.length > 0 ? peer.routePath.join(' → ') : t.mesh.noRoute}
                    </span>
                  </div>
                  <div className="py-2.5 space-y-1">
                    <span className="text-slate-500 dark:text-slate-400 block">SHA-256</span>
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                      {formatSafetyCode(peer.keyFingerprint)}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-xs text-slate-700 dark:text-slate-300">{t.chat.trustedRelay}</span>
                    <input
                      type="checkbox"
                      checked={peer.trustedRelay}
                      onChange={() => onToggleTrustedRelay(peer.id)}
                      className="w-4 h-4 accent-sky-600 rounded"
                    />
                  </label>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {isFirebase ? (
                    peer.roomStatus !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => onCloseLiveRoom(peer.id)}
                        className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {t.chat.closeRoom}
                      </button>
                    )
                  ) : isWebRtc ? (
                    <button
                      type="button"
                      onClick={() => onOpenP2PModal('webrtc')}
                      className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Wifi className="w-3.5 h-3.5" />
                      {t.chat.reconnectWebRtc}
                    </button>
                  ) : isWebBle ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onReconnectGatt(peer.id)}
                        className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {t.chat.reconnectGatt}
                      </button>
                      <button
                        type="button"
                        onClick={onScanRealBle}
                        disabled={scanningBle}
                        className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <Bluetooth className="w-3.5 h-3.5" />
                        {t.chat.rescanBle}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTogglePeerPower(peer.id)}
                      className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      {peer.poweredOn ? t.chat.dropLink : t.chat.restoreLink}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenSafetyModal(peer)}
                    className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {peer.verifiedFingerprint ? t.status.verified : t.chat.verifyKey}
                  </button>

                  {confirmClear ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClearHistory(peer.id);
                          setConfirmClear(false);
                        }}
                        className="flex-1 py-2 px-3 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                      >
                        {t.chat.confirmClear}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="py-2 px-3 rounded-lg text-xs border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      >
                        {t.chat.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="w-full py-2 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t.chat.clearHistory}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowInfoDrawer(false);
                      onDeleteDevice(peer.id);
                    }}
                    className="w-full py-2 px-3 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                  >
                    {t.chat.deleteDevice}
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
