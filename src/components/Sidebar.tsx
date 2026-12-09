import {
  AlertTriangle,
  Bluetooth,
  BluetoothOff,
  Cloud,
  Link2,
  Lock,
  MessageSquare,
  Moon,
  Radar,
  Radio,
  Search,
  Settings,
  Smartphone,
  Sun,
  Wifi,
} from 'lucide-react';
import type { Translations } from '../i18n';
import {
  BROADCAST_CHANNEL_ID,
  type ChatMessage,
  type DeviceFilter,
  type LocalNodeIdentity,
  type NavTab,
  type PeerDevice,
} from '../types';
import { getPeerDisplayName } from '../lib/meshRouting';
import { SignalBars } from './SignalBars';

interface SidebarProps {
  t: Translations;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  peers: PeerDevice[];
  messages: ChatMessage[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filter: DeviceFilter;
  onFilterChange: (f: DeviceFilter) => void;
  identity: LocalNodeIdentity;
  bleRadioEnabled: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  biometricEnabled: boolean;
  onLockNow: () => void;
  onScanBle: () => void;
  onOpenP2PModal: (tab?: 'firebase' | 'webrtc') => void;
  scanningBle: boolean;
  pendingSyncCount: number;
  isOnline: boolean;
  offlineOnlyMode: boolean;
  className?: string;
}

function formatShortTime(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
}

function getInitials(label: string): string {
  const parts = label
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Sidebar({
  t,
  activeTab,
  onSelectTab,
  peers,
  messages,
  selectedPeerId,
  onSelectPeer,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  identity,
  bleRadioEnabled,
  isDark,
  onToggleTheme,
  biometricEnabled,
  onLockNow,
  onScanBle,
  onOpenP2PModal,
  scanningBle,
  pendingSyncCount,
  isOnline,
  offlineOnlyMode,
  className = '',
}: SidebarProps) {
  const latestByPeer = new Map<string, ChatMessage>();
  let latestBroadcast: ChatMessage | undefined;

  for (const m of messages) {
    if (m.isBroadcast) {
      if (!latestBroadcast || m.sentAtMs > latestBroadcast.sentAtMs) {
        latestBroadcast = m;
      }
    } else {
      const prev = latestByPeer.get(m.peerDeviceId);
      if (!prev || m.sentAtMs > prev.sentAtMs) {
        latestByPeer.set(m.peerDeviceId, m);
      }
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredPeers = peers
    .filter((p) => {
      if (filter === 'direct' && p.connectionState !== 'direct') return false;
      if (filter === 'mesh' && p.connectionState !== 'mesh') return false;
      if (filter === 'offline' && p.connectionState !== 'out-of-range') return false;
      if (!normalizedQuery) return true;
      return (
        p.alias.toLowerCase().includes(normalizedQuery) ||
        p.deviceName.toLowerCase().includes(normalizedQuery) ||
        p.deviceAddress.toLowerCase().includes(normalizedQuery)
      );
    })
    .sort((a, b) => {
      const rank = (s: PeerDevice['connectionState']) => (s === 'direct' ? 0 : s === 'mesh' ? 1 : 2);
      const rDiff = rank(a.connectionState) - rank(b.connectionState);
      if (rDiff !== 0) return rDiff;
      const aTime = latestByPeer.get(a.id)?.sentAtMs ?? a.lastSeenAt;
      const bTime = latestByPeer.get(b.id)?.sentAtMs ?? b.lastSeenAt;
      return bTime - aTime;
    });

  const reachableCount = peers.filter((p) => p.connectionState !== 'out-of-range').length;

  const navItems: Array<{ id: NavTab; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: t.nav.chat, icon: MessageSquare },
    { id: 'mesh', label: t.nav.mesh, icon: Radar },
    { id: 'devices', label: t.nav.devices, icon: Smartphone },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const filterItems: Array<{ id: DeviceFilter; label: string }> = [
    { id: 'all', label: t.filters.all },
    { id: 'direct', label: t.filters.direct },
    { id: 'mesh', label: t.filters.mesh },
    { id: 'offline', label: t.filters.offline },
  ];

  return (
    <aside
      className={`flex flex-col h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 ${className}`}
    >
      {/* Top brand bar — clean single wordmark + P2P & BLE actions */}
      <div className="flex items-center justify-between gap-2 px-4 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('chat')}
          className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          {t.appName}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenP2PModal('firebase')}
            title={t.sidebar.connectP2P}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>P2P</span>
          </button>
          <button
            type="button"
            onClick={onScanBle}
            disabled={scanningBle}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Bluetooth className="w-3.5 h-3.5" />
            <span>{scanningBle ? t.mesh.scanning : t.sidebar.scanBle}</span>
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation Tabs */}
      <nav
        aria-label="Primary navigation"
        className="grid grid-cols-4 gap-1 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Search & Segmented Filter Controls */}
      <div className="px-4 pt-3.5 pb-2.5 space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.sidebar.searchPlaceholder}
            className="w-full h-9 pl-9 pr-3 text-sm rounded-lg bg-slate-100/80 dark:bg-[#0B0F17] border border-transparent focus:border-sky-600/50 dark:focus:border-sky-400/50 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors"
          />
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17]">
          {filterItems.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                  active
                    ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Conversation & Peer List */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 divide-y divide-slate-100 dark:divide-slate-800/60">
        {/* Mesh-wide Broadcast Channel */}
        {filter === 'all' && !normalizedQuery && (
          <div className="pb-1">
            <button
              type="button"
              onClick={() => {
                onSelectPeer(BROADCAST_CHANNEL_ID);
                onSelectTab('chat');
              }}
              className={`w-full text-left flex items-center gap-3 px-3 py-3 rounded-xl transition-colors ${
                activeTab === 'chat' && selectedPeerId === BROADCAST_CHANNEL_ID
                  ? 'bg-sky-50 dark:bg-sky-500/10'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-sky-600/10 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.sidebar.broadcastTitle}
                  </span>
                  {latestBroadcast && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                      {formatShortTime(latestBroadcast.sentAtMs)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {latestBroadcast ? latestBroadcast.text : t.sidebar.broadcastSubtitle}
                </p>
                <p className="text-[11px] text-sky-700 dark:text-sky-400 mt-0.5 tabular-nums">
                  {bleRadioEnabled ? `${reachableCount}/${peers.length} ${t.status.connectable.toLowerCase()}` : t.status.radioOff}
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Peer Rows */}
        {filteredPeers.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {peers.length === 0 ? t.mesh.emptyRadarHint : t.sidebar.noDevicesMatch}
            </p>
            {peers.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenP2PModal('firebase')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {t.sidebar.connectP2P}
                </button>
                <button
                  type="button"
                  onClick={onScanBle}
                  disabled={scanningBle}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {scanningBle ? t.mesh.scanning : t.sidebar.scanBle}
                </button>
              </div>
            )}
          </div>
        ) : (
          filteredPeers.map((peer) => {
            const displayName = getPeerDisplayName(peer);
            const lastMsg = latestByPeer.get(peer.id);
            const isSelected = activeTab === 'chat' && selectedPeerId === peer.id;
            const isWebBle = peer.source === 'web-bluetooth';
            const isFirebase = peer.source === 'firebase-relay';
            const isWebRtc = peer.source === 'webrtc-p2p';

            const statusText = isFirebase
              ? peer.roomStatus === 'active'
                ? isOnline && !offlineOnlyMode
                  ? t.chat.firebaseActiveStatus
                  : t.status.offlineMode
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
                      ? `${t.status.direct} · ${peer.distanceMeters}m`
                      : peer.connectionState === 'mesh'
                        ? `${peer.hopCount} ${peer.hopCount === 1 ? t.status.hop : t.status.hops} · ${t.status.mesh}`
                        : t.status.outOfRange;

            const statusColor = isFirebase
              ? peer.roomStatus === 'active' && isOnline && !offlineOnlyMode
                ? 'text-emerald-700 dark:text-emerald-400'
                : peer.roomStatus === 'closed'
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-amber-700 dark:text-amber-400'
              : isWebRtc
                ? peer.webrtcState === 'open'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : peer.webrtcState === 'connecting'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-400 dark:text-slate-500'
                : !peer.poweredOn
                  ? 'text-slate-400 dark:text-slate-500'
                  : isWebBle
                    ? peer.hasUartService
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                    : peer.connectionState === 'direct'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : peer.connectionState === 'mesh'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500';

            const queuedForPeer = messages.filter(
              (m) =>
                !m.isBroadcast &&
                m.peerDeviceId === peer.id &&
                (m.status === 'queued' || m.status === 'failed'),
            ).length;

            return (
              <div key={peer.id} className="py-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectPeer(peer.id);
                    onSelectTab('chat');
                  }}
                  className={`w-full text-left flex items-start gap-3 px-3 py-3 rounded-xl transition-colors ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-slate-800/90'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5 ${
                      isFirebase
                        ? peer.roomStatus === 'active' && isOnline && !offlineOnlyMode
                          ? 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
                          : peer.roomStatus === 'closed'
                            ? 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            : 'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300'
                        : isWebRtc
                          ? peer.webrtcState === 'open'
                            ? 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
                            : peer.webrtcState === 'connecting'
                              ? 'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300'
                              : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          : !peer.poweredOn
                            ? 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            : isWebBle
                              ? peer.hasUartService
                                ? 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
                                : 'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300'
                              : peer.connectionState === 'direct'
                                ? 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
                                : peer.connectionState === 'mesh'
                                  ? 'bg-sky-600/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300'
                                  : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {getInitials(displayName)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {displayName}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                        {lastMsg ? formatShortTime(lastMsg.sentAtMs) : formatShortTime(peer.lastSeenAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {lastMsg ? lastMsg.text : t.sidebar.noMessagesYet}
                      </p>
                      {peer.unreadCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400 shrink-0">
                          {peer.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <div className={`flex items-center gap-1.5 text-[11px] truncate tabular-nums ${statusColor}`}>
                        {isFirebase ? (
                          <Cloud className="w-3 h-3 shrink-0" />
                        ) : isWebRtc ? (
                          <Wifi className="w-3 h-3 shrink-0" />
                        ) : isWebBle ? (
                          peer.hasUartService ? (
                            <Bluetooth className="w-3 h-3 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          )
                        ) : (
                          <SignalBars rssi={peer.rssi} connectionState={peer.connectionState} />
                        )}
                        <span className="truncate">{statusText}</span>
                        {queuedForPeer > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-amber-600 dark:text-amber-400 font-medium shrink-0">
                              {queuedForPeer} {t.status.notReceivedShort.toLowerCase()}
                            </span>
                          </>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                        {peer.deviceAddress.slice(-5)}
                      </span>
                    </div>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Quiet Local Node Footer */}
      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/70 dark:bg-[#0D131F]">
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className="min-w-0 text-left flex items-center gap-2.5 group"
        >
          <div className="w-8 h-8 rounded-lg bg-slate-200/80 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
            {bleRadioEnabled ? (
              <Bluetooth className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            ) : (
              <BluetoothOff className="w-4 h-4 text-slate-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors">
              {identity.displayName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {offlineOnlyMode || !isOnline
                ? t.status.offlineMode
                : pendingSyncCount > 0
                  ? `${pendingSyncCount} ${t.status.pendingSync}`
                  : t.status.onlineReady}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {biometricEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              title={t.sidebar.lockApp}
              aria-label={t.sidebar.lockApp}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            title={t.sidebar.switchTheme}
            aria-label={t.sidebar.switchTheme}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
