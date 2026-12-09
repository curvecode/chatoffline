import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bluetooth,
  Check,
  Cloud,
  Link2,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { Translations } from '../i18n';
import { SCHEMA_LIMITS, type PeerDevice } from '../types';
import { getPeerDisplayName } from '../lib/meshRouting';
import type { BluetoothDiagnostic } from '../lib/bluetooth';
import { SignalBars } from './SignalBars';
import { BleDiagnosticNotice } from './BleDiagnosticNotice';

interface DevicesViewProps {
  t: Translations;
  peers: PeerDevice[];
  scanningBle: boolean;
  bleDiagnostic: BluetoothDiagnostic | null;
  lastBleError: string | null;
  onScanRealBle: () => void;
  onOpenP2PModal: (tab?: 'firebase' | 'webrtc') => void;
  onAddManualDevice: (deviceName: string, alias: string, macAddress: string) => void;
  onUpdateAlias: (peerId: string, alias: string) => void;
  onToggleTrustedRelay: (peerId: string) => void;
  onOpenSafetyModal: (peer: PeerDevice) => void;
  onSelectChat: (peerId: string) => void;
  onDeleteDevice: (peerId: string) => void;
}

export function DevicesView({
  t,
  peers,
  scanningBle,
  bleDiagnostic,
  lastBleError,
  onScanRealBle,
  onOpenP2PModal,
  onAddManualDevice,
  onUpdateAlias,
  onToggleTrustedRelay,
  onOpenSafetyModal,
  onSelectChat,
  onDeleteDevice,
}: DevicesViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAlias, setNewAlias] = useState('');
  const [newMac, setNewMac] = useState('');

  const startEdit = (peer: PeerDevice) => {
    setEditingId(peer.id);
    setAliasDraft(peer.alias);
  };

  const commitEdit = (peerId: string) => {
    onUpdateAlias(peerId, aliasDraft.trim().slice(0, SCHEMA_LIMITS.ALIAS_MAX));
    setEditingId(null);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddManualDevice(
      newName.trim().slice(0, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX),
      newAlias.trim().slice(0, SCHEMA_LIMITS.ALIAS_MAX),
      newMac.trim().slice(0, SCHEMA_LIMITS.DEVICE_ADDRESS_MAX),
    );
    setNewName('');
    setNewAlias('');
    setNewMac('');
    setShowAddModal(false);
  };

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-slate-50 dark:bg-[#0B0F17] overflow-y-auto">
      <header className="px-5 sm:px-8 py-5 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.devices.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.devices.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenP2PModal('firebase')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-sky-600/30 dark:border-sky-400/30 bg-sky-50/70 dark:bg-sky-500/10 text-sky-800 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            {t.chat.connectP2P}
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.devices.addManual}
          </button>
          <button
            type="button"
            onClick={onScanRealBle}
            disabled={scanningBle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Bluetooth className="w-3.5 h-3.5" />
            {scanningBle ? t.mesh.scanning : t.devices.scanRealBle}
          </button>
        </div>
      </header>

      <div className="p-4 sm:p-8 flex-1 space-y-4">
        <BleDiagnosticNotice diagnostic={bleDiagnostic} lastError={lastBleError} t={t} />

        {peers.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-4">
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {t.devices.emptyState}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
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
                {scanningBle ? t.mesh.scanning : t.devices.scanRealBle}
              </button>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {t.devices.addManual}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D131F]">
                    <th className="py-3 px-5">{t.devices.colDevice}</th>
                    <th className="py-3 px-4">{t.devices.colAddress}</th>
                    <th className="py-3 px-4">{t.devices.colStatus}</th>
                    <th className="py-3 px-4 text-right">{t.devices.colSignal}</th>
                    <th className="py-3 px-4 text-center">{t.devices.colRelay}</th>
                    <th className="py-3 px-5 text-right">{t.devices.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {peers.map((peer) => {
                    const isEditing = editingId === peer.id;
                    const isWebBle = peer.source === 'web-bluetooth';
                    const isFirebase = peer.source === 'firebase-relay';
                    const isWebRtc = peer.source === 'webrtc-p2p';
                    const hideRssi = isWebBle || isFirebase || isWebRtc;

                    const statusLabel = isFirebase
                      ? peer.roomStatus === 'active'
                        ? t.chat.firebaseActiveStatus
                        : peer.roomStatus === 'closed'
                          ? t.chat.firebaseClosedStatus
                          : t.chat.firebaseWaitingStatus
                      : isWebRtc
                        ? peer.webrtcState === 'open'
                          ? t.chat.webrtcOpenStatus
                          : peer.webrtcState === 'connecting'
                            ? t.chat.webrtcConnectingStatus
                            : t.chat.webrtcClosedStatus
                        : !peer.poweredOn
                          ? t.status.poweredOff
                          : isWebBle
                            ? peer.hasUartService
                              ? t.chat.uartReadyStatus
                              : t.chat.noUartShortStatus
                            : peer.connectionState === 'direct'
                              ? t.status.direct
                              : peer.connectionState === 'mesh'
                                ? `${t.status.mesh} · ${peer.hopCount} ${t.status.hops}`
                                : t.status.outOfRange;

                    const statusColor = isFirebase
                      ? peer.roomStatus === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : peer.roomStatus === 'closed'
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-amber-700 dark:text-amber-400'
                      : isWebRtc
                        ? peer.webrtcState === 'open'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : peer.webrtcState === 'connecting'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        : !peer.poweredOn
                          ? 'text-slate-500 dark:text-slate-400'
                          : isWebBle
                            ? peer.hasUartService
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                            : peer.connectionState === 'direct'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : peer.connectionState === 'mesh'
                                ? 'text-sky-700 dark:text-sky-400'
                                : 'text-slate-500 dark:text-slate-400';

                    return (
                      <tr
                        key={peer.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-3.5 px-5">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                autoFocus
                                maxLength={SCHEMA_LIMITS.ALIAS_MAX}
                                value={aliasDraft}
                                onChange={(e) => setAliasDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEdit(peer.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder={t.chat.aliasPlaceholder}
                                className="h-8 px-2.5 text-sm rounded-md bg-slate-100 dark:bg-[#0B0F17] border border-sky-600/50 text-slate-900 dark:text-slate-100 w-44"
                              />
                              <button
                                type="button"
                                onClick={() => commitEdit(peer.id)}
                                className="p-1.5 rounded-md bg-sky-600 text-white hover:bg-sky-700"
                                aria-label={t.chat.saveAlias}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                aria-label={t.chat.cancel}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {getPeerDisplayName(peer)}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                <span className="font-mono">{peer.deviceName}</span>
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                <span>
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
                              </p>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 select-all">
                          {peer.deviceAddress}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className={`inline-flex items-center gap-2 text-xs font-medium tabular-nums ${statusColor}`}>
                            {isFirebase ? (
                              <Cloud className="w-3.5 h-3.5 shrink-0" />
                            ) : isWebRtc ? (
                              <Wifi className="w-3.5 h-3.5 shrink-0" />
                            ) : isWebBle ? (
                              peer.hasUartService ? (
                                <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )
                            ) : (
                              <SignalBars rssi={peer.rssi} connectionState={peer.connectionState} />
                            )}
                            <span>{statusLabel}</span>
                          </div>
                          {peer.connectionState === 'mesh' && !hideRssi && peer.routePath.length > 2 && (
                            <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-0.5 truncate max-w-[200px]">
                              {peer.routePath.join(' → ')}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                          {hideRssi ? (
                            '—'
                          ) : (
                            <>
                              {peer.poweredOn ? `${peer.rssi} dBm` : '—'}
                              <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                                {peer.distanceMeters} m
                              </span>
                            </>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={peer.trustedRelay}
                            onChange={() => onToggleTrustedRelay(peer.id)}
                            aria-label={t.mesh.allowRelay}
                            className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                          />
                        </td>

                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectChat(peer.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 transition-colors whitespace-nowrap"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              {t.devices.messageBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(peer)}
                              title={t.devices.renameBtn}
                              aria-label={t.devices.renameBtn}
                              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenSafetyModal(peer)}
                              title={t.devices.verifyBtn}
                              aria-label={t.devices.verifyBtn}
                              className={`p-1.5 rounded-lg transition-colors ${
                                peer.verifiedFingerprint
                                  ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDevice(peer.id)}
                              title={t.devices.removeBtn}
                              aria-label={t.devices.removeBtn}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add Manual Device Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setShowAddModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleAddSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t.devices.addModalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.devices.deviceNameLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="BLE-IPH16-9C4E"
                  className="w-full h-10 px-3 text-sm font-mono rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.devices.deviceAliasLabel}
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.ALIAS_MAX}
                  value={newAlias}
                  onChange={(e) => setNewAlias(e.target.value)}
                  placeholder={t.chat.aliasPlaceholder}
                  className="w-full h-10 px-3 text-sm rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.devices.deviceMacLabel}
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.DEVICE_ADDRESS_MAX}
                  value={newMac}
                  onChange={(e) => setNewMac(e.target.value.toUpperCase())}
                  placeholder="B2:4A:7E:10:8F:3C"
                  className="w-full h-10 px-3 text-sm font-mono rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.chat.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-sky-600 hover:bg-sky-700 text-white"
                >
                  {t.devices.addConfirm}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
