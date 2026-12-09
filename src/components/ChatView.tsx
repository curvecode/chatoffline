import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bluetooth,
  Check,
  CheckCheck,
  Clock,
  Cloud,
  Info,
  KeyRound,
  Lock,
  Pencil,
  Radar,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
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
import type { BluetoothDiagnostic } from '../lib/bluetooth';
import { SignalBars } from './SignalBars';
import { BleDiagnosticNotice } from './BleDiagnosticNotice';

interface ChatViewProps {
  t: Translations;
  selectedPeerId: string | null;
  peer: PeerDevice | null;
  allPeers: PeerDevice[];
  messages: ChatMessage[];
  bleRadioEnabled: boolean;
  bleDiagnostic: BluetoothDiagnostic | null;
  lastBleError: string | null;
  scanningBle: boolean;
  onScanRealBle: () => void;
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
  bleDiagnostic,
  lastBleError,
  scanningBle,
  onScanRealBle,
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
  const endRef = useRef<HTMLDivElement | null>(null);

  const isBroadcast = selectedPeerId === BROADCAST_CHANNEL_ID;

  useEffect(() => {
    setEditingAlias(false);
    setConfirmClear(false);
    setInspectedMsgId(null);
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
            onClick={onScanRealBle}
            disabled={scanningBle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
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
  const queuedCount = messages.filter((m) => m.status === 'queued').length;
  const isOutOfRange = !isBroadcast && peer ? peer.connectionState === 'out-of-range' : false;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned.slice(0, SCHEMA_LIMITS.MESSAGE_TEXT_MAX));
    setDraft('');
  };

  const handleSaveAlias = () => {
    if (!peer) return;
    onUpdateAlias(peer.id, aliasInput.trim().slice(0, SCHEMA_LIMITS.ALIAS_MAX));
    setEditingAlias(false);
  };

  const statusMeta = isBroadcast
    ? `${reachableCount}/${allPeers.length} ${t.status.connectable.toLowerCase()} · ${t.chat.e2eeShort}`
    : peer
      ? peer.connectionState === 'direct'
        ? `${t.status.direct} · ${peer.rssi} dBm · ${peer.distanceMeters}m · ${t.chat.e2eeShort}`
        : peer.connectionState === 'mesh'
          ? `${t.status.mesh} (${peer.hopCount} ${peer.hopCount === 1 ? t.status.hop : t.status.hops}) · ${peer.rssi} dBm · ${t.chat.e2eeShort}`
          : `${peer.poweredOn ? t.status.outOfRange : t.status.poweredOff} · ${peer.distanceMeters}m`
      : '';

  const statusTone = isBroadcast
    ? 'text-sky-700 dark:text-sky-400'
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
                {peer && <SignalBars rssi={peer.rssi} connectionState={peer.connectionState} />}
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
        {peer && peer.connectionState === 'mesh' && peer.routePath.length > 2 && (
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

        {/* Offline / Out-of-range Auto-Save Queue Banner */}
        {(!bleRadioEnabled || isOutOfRange) && (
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

        {/* Queued retry banner when peer IS back in range with unsent messages */}
        {bleRadioEnabled && !isOutOfRange && queuedCount > 0 && (
          <div className="px-4 sm:px-6 py-2 bg-slate-100 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
            <span className="tabular-nums">
              {queuedCount} {t.status.queued.toLowerCase()}
            </span>
            <button
              type="button"
              onClick={() => onFlushQueue(peer?.id)}
              className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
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
                msg.status === 'queued' ? (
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
                      : t.chat.transportCloud;

              const stateText =
                msg.status === 'queued'
                  ? t.status.queued
                  : msg.status === 'relaying'
                    ? t.status.relaying
                    : msg.syncedToCloud
                      ? t.status.synced
                      : t.chat.savedLocally;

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
                        ? 'bg-sky-600 text-white rounded-br-sm'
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
                        <span className="inline-flex items-center gap-1">
                          {statusIcon}
                          <span>{stateText}</span>
                        </span>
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
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={
                isBroadcast
                  ? t.chat.inputBroadcastPlaceholder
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

      {/* Optional Minimalist Peer Inspector Drawer */}
      <AnimatePresence>
        {showInfoDrawer && peer && !isBroadcast && (
          <motion.aside
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="hidden md:flex w-72 shrink-0 flex-col bg-white dark:bg-[#111827] border-l border-slate-200 dark:border-slate-800 overflow-y-auto"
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
                <p className="text-xs font-mono text-slate-400 dark:text-slate-500 select-all">
                  {peer.deviceAddress}
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.signal}</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {peer.poweredOn ? `${peer.rssi} dBm` : '—'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.distance}</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {peer.distanceMeters} m
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.sourceLabel}</span>
                  <span className="text-slate-800 dark:text-slate-200 text-right">
                    {peer.source === 'web-bluetooth'
                      ? t.mesh.sourceBle
                      : peer.source === 'broadcast-channel'
                        ? t.mesh.sourceTab
                        : t.mesh.sourceSim}
                  </span>
                </div>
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
                <button
                  type="button"
                  onClick={() => onTogglePeerPower(peer.id)}
                  className="w-full py-2 px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {peer.poweredOn ? t.chat.dropLink : t.chat.restoreLink}
                </button>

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
        )}
      </AnimatePresence>
    </div>
  );
}
