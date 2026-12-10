import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { MessageSquare, Radar, Settings, Smartphone } from 'lucide-react';
import { TRANSLATIONS } from './i18n';
import {
  BROADCAST_CHANNEL_ID,
  SCHEMA_LIMITS,
  type ActivePacket,
  type AppSettings,
  type BiometricConfig,
  type ChatMessage,
  type DeviceFilter,
  type LocalNodeIdentity,
  type NavTab,
  type PeerDevice,
  type ToastItem,
} from './types';
import {
  encryptAesGcm,
  generateIdentityKeyPair,
  generatePeerFingerprint,
  generateRandomMac,
  hashPin,
  makeUniqueId,
  sanitizeId,
} from './lib/crypto';
import { registerBiometricCredential } from './lib/biometric';
import { computeMeshTopology, getPeerDisplayName } from './lib/meshRouting';
import {
  MeshBroadcastBus,
  diagnoseWebBluetooth,
  disconnectRealBleDevice,
  getPreviouslyPairedBluetoothDevices,
  reconnectRealBleDevice,
  scanRealBluetoothDevice,
  sendViaRealBleGatt,
  type BluetoothDiagnostic,
} from './lib/bluetooth';
import {
  buildBackupJson,
  loadBiometricConfig,
  loadIdentity,
  loadMessages,
  loadPeers,
  loadSettings,
  parseBackupJson,
  saveBiometricConfig,
  saveIdentity,
  saveMessages,
  savePeers,
  saveSettings,
} from './lib/storage';
import {
  playSubtleChime,
  requestNotificationPermission,
  triggerSystemNotification,
} from './lib/notifications';
import {
  auth,
  deleteCloudDevice,
  loginWithApple,
  loginWithEmail,
  loginWithGoogle,
  logoutFirebase,
  pullSyncFromFirestore,
  pushSyncToFirestore,
  registerWithEmail,
  resendVerificationEmail,
} from './lib/firebase';
import {
  closeLiveRelayRoom,
  formatRoomCodeDisplay,
  normalizeRoomCode,
  sendLiveRelayMessage,
  subscribeLiveRelayRoom,
} from './lib/liveRelay';
import {
  closeWebRtcSession,
  getWebRtcState,
  sendViaWebRtc,
  type WebRtcCallbacks,
} from './lib/webrtc';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { MeshRadarView } from './components/MeshRadarView';
import { DevicesView } from './components/DevicesView';
import { SettingsView } from './components/SettingsView';
import { SafetyCodeModal } from './components/SafetyCodeModal';
import { P2PConnectModal, type P2PModalTab } from './components/P2PConnectModal';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { ToastStack } from './components/ToastStack';
import { getBleDiagnosticText } from './components/BleDiagnosticNotice';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [biometric, setBiometric] = useState<BiometricConfig>(() => loadBiometricConfig());
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const cfg = loadBiometricConfig();
    return Boolean(cfg.enabled && (cfg.webAuthnRegistered || cfg.pinHash));
  });

  const [identity, setIdentity] = useState<LocalNodeIdentity | null>(() => loadIdentity());
  const [rawPeers, setRawPeers] = useState<PeerDevice[]>(() =>
    loadPeers().map((p) =>
      p.source === 'web-bluetooth'
        ? { ...p, gattConnected: false, hasUartService: false }
        : p.source === 'webrtc-p2p'
          ? { ...p, webrtcState: 'closed', poweredOn: false }
          : p,
    ),
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadMessages().map((m) => (m.status === 'relaying' ? { ...m, status: 'queued' } : m)),
  );
  const [booted, setBooted] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('chat');
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(() => {
    const existing = loadPeers();
    return existing[0]?.id ?? null;
  });
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [meshFocusPeerId, setMeshFocusPeerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('all');
  const [safetyModalPeerId, setSafetyModalPeerId] = useState<string | null>(null);
  const [showP2PModal, setShowP2PModal] = useState(false);
  const [p2pInitialTab, setP2PInitialTab] = useState<P2PModalTab>('firebase');
  const [p2pInitialRoomCode, setP2PInitialRoomCode] = useState('');

  const [activePackets, setActivePackets] = useState<ActivePacket[]>([]);
  const [scanningBle, setScanningBle] = useState(false);
  const [bleDiagnostic, setBleDiagnostic] = useState<BluetoothDiagnostic | null>(null);
  const [lastBleError, setLastBleError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  const busRef = useRef<MeshBroadcastBus | null>(null);
  const pendingAckTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const prevReachableRef = useRef<Map<string, boolean>>(new Map());
  const seenRoomMsgIdsRef = useRef<Set<string>>(new Set());
  const inFlightFlushIdsRef = useRef<Set<string>>(new Set());
  const lastSendRef = useRef<{ peerId: string; text: string; atMs: number } | null>(null);
  const syncingRef = useRef(false);
  const selectedPeerIdRef = useRef<string | null>(selectedPeerId);
  const activeTabRef = useRef<NavTab>(activeTab);
  const mobileShowChatRef = useRef<boolean>(mobileShowChat);
  selectedPeerIdRef.current = selectedPeerId;
  activeTabRef.current = activeTab;
  mobileShowChatRef.current = mobileShowChat;

  const scheduleBusAckTimeout = useCallback((messageId: string, peerId: string) => {
    const existing = pendingAckTimersRef.current.get(messageId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      pendingAckTimersRef.current.delete(messageId);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId && m.status === 'relaying' ? { ...m, status: 'queued' } : m)),
      );
      setRawPeers((prev) =>
        prev.map((p) =>
          p.id === peerId && p.source === 'broadcast-channel'
            ? { ...p, poweredOn: false, lastSeenAt: Date.now() }
            : p,
        ),
      );
    }, 1500);
    pendingAckTimersRef.current.set(messageId, timer);
  }, []);

  const t = TRANSLATIONS[settings.language];
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);

  const pushToast = useCallback(
    (
      title: string,
      body?: string,
      tone: ToastItem['tone'] = 'info',
      target?: { peerId?: string; tab?: NavTab },
    ) => {
      const id = makeUniqueId('toast');
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, title, body, tone, peerId: target?.peerId, tab: target?.tab },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 5600);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const isViewingPeerChat = useCallback((peerId: string) => {
    const isMobileListOpen =
      typeof window !== 'undefined' && window.innerWidth < 1024 && !mobileShowChatRef.current;
    return activeTabRef.current === 'chat' && selectedPeerIdRef.current === peerId && !isMobileListOpen;
  }, []);

  const openChatFromNotification = useCallback((peerId?: string, tab: NavTab = 'chat') => {
    setActiveTab(tab);
    if (peerId) {
      setSelectedPeerId(peerId);
      setMobileShowChat(true);
      if (peerId !== BROADCAST_CHANNEL_ID) {
        setRawPeers((prev) =>
          prev.map((p) => (p.id === peerId && p.unreadCount > 0 ? { ...p, unreadCount: 0 } : p)),
        );
      }
    } else if (tab === 'chat' && selectedPeerIdRef.current) {
      setMobileShowChat(true);
    }
  }, []);

  const openP2PModal = useCallback((tab: P2PModalTab = 'firebase', roomCode = '') => {
    setP2PInitialTab(tab);
    setP2PInitialRoomCode(roomCode);
    setShowP2PModal(true);
  }, []);

  const prefsRef = useRef({
    soundEnabled: settings.soundEnabled,
    notificationsEnabled: settings.notificationsEnabled,
    youLabel: t.chat.you,
    newMessageLabel: t.toasts.newMessage,
    webrtcConnectedLabel: t.toasts.webrtcConnected,
    webrtcDisconnectedLabel: t.toasts.webrtcDisconnected,
  });
  prefsRef.current = {
    soundEnabled: settings.soundEnabled,
    notificationsEnabled: settings.notificationsEnabled,
    youLabel: t.chat.you,
    newMessageLabel: t.toasts.newMessage,
    webrtcConnectedLabel: t.toasts.webrtcConnected,
    webrtcDisconnectedLabel: t.toasts.webrtcDisconnected,
  };

  // Stable WebRTC callbacks wired through refs to avoid rebinding live DataChannels
  const webrtcCallbacks = useMemo<WebRtcCallbacks>(
    () => ({
      onOpen: (peerId) => {
        setRawPeers((prev) =>
          prev.map((p) =>
            p.id === peerId
              ? { ...p, webrtcState: 'open', poweredOn: true, lastSeenAt: Date.now() }
              : p,
          ),
        );
        pushToast(prefsRef.current.webrtcConnectedLabel, undefined, 'success', { peerId });
        if (prefsRef.current.soundEnabled) playSubtleChime('connect');
      },
      onClose: (peerId) => {
        setRawPeers((prev) =>
          prev.map((p) =>
            p.id === peerId
              ? { ...p, webrtcState: 'closed', poweredOn: false, lastSeenAt: Date.now() }
              : p,
          ),
        );
        pushToast(prefsRef.current.webrtcDisconnectedLabel, undefined, 'warning');
      },
      onIncoming: (peerId, incoming) => {
        const msgId = sanitizeId(incoming.messageId, 'msg');
        const msg: ChatMessage = {
          id: msgId,
          peerDeviceId: peerId,
          direction: 'incoming',
          text: incoming.text,
          ciphertext: incoming.ciphertext,
          iv: incoming.iv,
          keyFingerprint: incoming.keyFingerprint,
          isBroadcast: false,
          transport: 'webrtc-p2p',
          hopCount: 1,
          routePath: [incoming.senderName, prefsRef.current.youLabel],
          status: 'delivered',
          sentAtMs: incoming.sentAtMs,
          senderLabel: incoming.senderName,
          syncedToCloud: false,
        };
        setMessages((prev) => (prev.some((m) => m.id === msgId) ? prev : [...prev, msg]));
        const isViewing = isViewingPeerChat(peerId);
        setRawPeers((prev) =>
          prev.map((p) =>
            p.id === peerId
              ? {
                  ...p,
                  webrtcState: 'open',
                  poweredOn: true,
                  lastSeenAt: Date.now(),
                  unreadCount: isViewing ? p.unreadCount : p.unreadCount + 1,
                }
              : p,
          ),
        );
        if (!isViewing) {
          pushToast(`${prefsRef.current.newMessageLabel} · ${incoming.senderName}`, incoming.text, 'info', {
            peerId,
          });
        }
        if (prefsRef.current.soundEnabled) playSubtleChime('message');
        if (prefsRef.current.notificationsEnabled && document.visibilityState === 'hidden') {
          triggerSystemNotification(`Sóng · ${incoming.senderName}`, incoming.text, {
            tag: `song-msg-${peerId}`,
            onClick: () => openChatFromNotification(peerId),
          });
        }
      },
      onAck: (_peerId, messageId) => {
        const cleanId = sanitizeId(messageId, 'msg');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId || m.id === cleanId
              ? { ...m, status: 'delivered', awaitingPeerReceipt: false }
              : m,
          ),
        );
      },
    }),
    [pushToast, isViewingPeerChat, openChatFromNotification],
  );

  const handleBleDisconnect = useCallback((peerId: string) => {
    setRawPeers((prev) =>
      prev.map((p) =>
        p.id === peerId
          ? {
              ...p,
              poweredOn: false,
              gattConnected: false,
              hasUartService: false,
              lastSeenAt: Date.now(),
            }
          : p,
      ),
    );
  }, []);

  const handleBleIncomingText = useCallback(
    (peerId: string, incomingText: string) => {
      if (!identity) return;
      void encryptAesGcm(incomingText, identity.localSecretB64).then((enc) => {
        const msg: ChatMessage = {
          id: makeUniqueId('msg'),
          peerDeviceId: peerId,
          direction: 'incoming',
          text: incomingText,
          ciphertext: enc.ciphertext,
          iv: enc.iv,
          keyFingerprint: identity.keyFingerprint,
          isBroadcast: false,
          transport: 'ble-direct',
          hopCount: 1,
          routePath: [peerId, t.chat.you],
          status: 'delivered',
          sentAtMs: Date.now(),
          syncedToCloud: false,
        };
        setMessages((prev) => [...prev, msg]);
        const isViewing = isViewingPeerChat(peerId);
        if (!isViewing) {
          setRawPeers((prev) =>
            prev.map((p) =>
              p.id === peerId
                ? { ...p, unreadCount: p.unreadCount + 1, lastSeenAt: Date.now() }
                : p,
            ),
          );
          pushToast(`${prefsRef.current.newMessageLabel} · BLE`, incomingText, 'info', { peerId });
        }
        if (settings.soundEnabled) playSubtleChime('message');
        if (settings.notificationsEnabled && document.visibilityState === 'hidden') {
          triggerSystemNotification(`Sóng · BLE`, incomingText, {
            tag: `song-msg-${peerId}`,
            onClick: () => openChatFromNotification(peerId),
          });
        }
      });
    },
    [
      identity,
      settings.soundEnabled,
      settings.notificationsEnabled,
      t.chat.you,
      isViewingPeerChat,
      openChatFromNotification,
      pushToast,
    ],
  );

  // Boot ECDH P-256 identity, diagnose Web Bluetooth, and restore previously paired real BLE devices
  useEffect(() => {
    let active = true;
    async function init() {
      let currentIdentity = loadIdentity();
      if (!currentIdentity) {
        currentIdentity = await generateIdentityKeyPair();
        saveIdentity(currentIdentity);
      }
      if (!active) return;
      setIdentity(currentIdentity);

      const diag = await diagnoseWebBluetooth();
      if (!active) return;
      setBleDiagnostic(diag);

      const paired = await getPreviouslyPairedBluetoothDevices({
        onDisconnect: handleBleDisconnect,
      });
      if (active && paired.length > 0) {
        setRawPeers((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const btPeer of paired) {
            if (!map.has(btPeer.id)) {
              map.set(btPeer.id, btPeer);
            }
          }
          return Array.from(map.values());
        });
      }

      setBooted(true);
    }
    void init();
    return () => {
      active = false;
    };
  }, [handleBleDisconnect]);

  // Auto-open Firebase E2EE join dialog when visiting an invite link (?room=CODE)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    if (!raw) return;
    const clean = normalizeRoomCode(raw);
    if (SCHEMA_LIMITS.ROOM_CODE_PATTERN.test(clean)) {
      setP2PInitialTab('firebase');
      setP2PInitialRoomCode(clean);
      setShowP2PModal(true);
    }
  }, []);

  // Theme class synchronization on <html>
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.lang = settings.language;
  }, [isDark, settings.language]);

  // Browser online/offline status listener
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Auto-lock when switching tabs if enabled
  useEffect(() => {
    if (!biometric.enabled || !biometric.autoLockOnHide) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [biometric.enabled, biometric.autoLockOnHide]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Persist local offline state
  useEffect(() => {
    if (!booted) return;
    saveSettings(settings);
  }, [settings, booted]);

  useEffect(() => {
    if (!booted) return;
    saveBiometricConfig(biometric);
  }, [biometric, booted]);

  useEffect(() => {
    if (!booted || !identity) return;
    saveIdentity(identity);
  }, [identity, booted]);

  useEffect(() => {
    if (!booted) return;
    savePeers(rawPeers);
  }, [rawPeers, booted]);

  useEffect(() => {
    if (!booted) return;
    saveMessages(messages);
  }, [messages, booted]);

  // Live Dijkstra BLE Mesh topology calculation
  const topology = useMemo(
    () =>
      computeMeshTopology(
        rawPeers,
        t.chat.you,
        settings.bleRadioEnabled,
        settings.meshRelayEnabled,
      ),
    [rawPeers, t.chat.you, settings.bleRadioEnabled, settings.meshRelayEnabled],
  );

  const peers = topology.peers;
  const edges = topology.edges;

  const spawnPacketAnimation = useCallback(
    (routeIds: string[], label: string, isBroadcast = false, hopDurationMs = 360) => {
      if (routeIds.length < 2) return;
      const pktId = makeUniqueId('pkt');
      const total = (routeIds.length - 1) * hopDurationMs + 120;
      setActivePackets((prev) => [
        ...prev,
        { id: pktId, routeIds, label, startedAt: Date.now(), hopDurationMs, isBroadcast },
      ]);
      setTimeout(() => {
        setActivePackets((prev) => prev.filter((p) => p.id !== pktId));
      }, total);
    },
    [],
  );

  // Flush queued offline messages when a peer becomes reachable again
  const flushQueuedForPeers = useCallback(
    async (targetPeerIds?: string[]) => {
      const peerMap = new Map(peers.map((p) => [p.id, p]));
      const toFlush = messages.filter((m) => {
        if (m.isBroadcast) return false;
        if (m.status !== 'queued' && m.status !== 'failed') return false;
        if (m.awaitingPeerReceipt) return false;
        if (inFlightFlushIdsRef.current.has(m.id)) return false;
        if (targetPeerIds && !targetPeerIds.includes(m.peerDeviceId)) return false;
        const p = peerMap.get(m.peerDeviceId);
        if (!p) return false;
        if (p.source === 'firebase-relay') {
          return Boolean(
            user?.emailVerified &&
              identity &&
              isOnline &&
              !settings.offlineOnlyMode &&
              p.roomStatus === 'active' &&
              p.publicKeyX &&
              p.publicKeyY &&
              p.remoteUid,
          );
        }
        if (p.source === 'webrtc-p2p') {
          return getWebRtcState(p.id) === 'open';
        }
        return settings.bleRadioEnabled && p.connectionState !== 'out-of-range';
      });

      if (toFlush.length === 0) return;

      for (const m of toFlush) {
        inFlightFlushIdsRef.current.add(m.id);
      }

      let sentCount = 0;
      let uploadedRelayCount = 0;
      let bleFailReason: 'no-session' | 'no-uart-service' | 'write-failed' | null = null;
      let bleFailDetail: string | undefined;

      try {
      for (const msg of toFlush) {
        const peer = peerMap.get(msg.peerDeviceId);
        if (!peer) continue;

        if (peer.source === 'firebase-relay' && user && identity) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    status: 'relaying',
                    transport: 'firebase-relay',
                    hopCount: 1,
                    routePath: [t.chat.you, getPeerDisplayName(peer)],
                  }
                : m,
            ),
          );
          const relayRes = await sendLiveRelayMessage(
            user,
            identity,
            peer,
            msg.id,
            msg.text,
            msg.sentAtMs,
          );
          if (relayRes.ok) {
            uploadedRelayCount++;
            // Stay in amber `awaitingPeerReceipt` until recipient device actually writes `received` ACK
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msg.id
                  ? {
                      ...m,
                      ciphertext: relayRes.ciphertext,
                      iv: relayRes.iv,
                      status: m.status === 'delivered' ? 'delivered' : 'queued',
                      awaitingPeerReceipt: m.status === 'delivered' ? false : true,
                    }
                  : m,
              ),
            );
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msg.id ? { ...m, status: 'queued', awaitingPeerReceipt: false } : m,
              ),
            );
          }
          continue;
        }

        if (peer.source === 'webrtc-p2p') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    status: 'relaying',
                    transport: 'webrtc-p2p',
                    hopCount: 1,
                    routePath: [t.chat.you, getPeerDisplayName(peer)],
                  }
                : m,
            ),
          );
          const rtcRes = await sendViaWebRtc(peer.id, msg.id, msg.text, msg.sentAtMs);
          if (rtcRes.ok) {
            sentCount++;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msg.id
                  ? {
                      ...m,
                      ciphertext: rtcRes.ciphertext,
                      iv: rtcRes.iv,
                      status: 'delivered',
                      awaitingPeerReceipt: false,
                    }
                  : m,
              ),
            );
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? { ...m, status: 'queued' } : m)),
            );
          }
          continue;
        }

        if (peer.source === 'web-bluetooth') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? { ...m, status: 'relaying', transport: 'ble-direct', hopCount: 1, routePath: peer.routePath }
                : m,
            ),
          );
          const writeRes = await sendViaRealBleGatt(peer.id, msg.text, {
            onDisconnect: handleBleDisconnect,
            onIncomingText: handleBleIncomingText,
          });
          if (writeRes.ok) {
            sentCount++;
            spawnPacketAnimation(peer.routeIds, msg.text.slice(0, 16), false, 300);
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? { ...m, status: 'delivered' } : m)),
            );
            setRawPeers((prev) =>
              prev.map((p) =>
                p.id === peer.id
                  ? { ...p, gattConnected: true, hasUartService: true, lastSeenAt: Date.now() }
                  : p,
              ),
            );
          } else {
            bleFailReason = writeRes.reason;
            bleFailDetail = writeRes.detail;
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? { ...m, status: 'queued' } : m)),
            );
            if (writeRes.reason === 'no-session') {
              setRawPeers((prev) =>
                prev.map((p) =>
                  p.id === peer.id ? { ...p, gattConnected: false, hasUartService: false } : p,
                ),
              );
            } else if (writeRes.reason === 'no-uart-service') {
              setRawPeers((prev) =>
                prev.map((p) => (p.id === peer.id ? { ...p, hasUartService: false } : p)),
              );
            }
          }
          continue;
        }

        const hopMs = 340;
        const totalDelay = Math.max(280, peer.hopCount * hopMs);
        spawnPacketAnimation(peer.routeIds, msg.text.slice(0, 16), false, hopMs);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? {
                  ...m,
                  status: 'relaying',
                  transport:
                    peer.source === 'broadcast-channel'
                      ? 'broadcast-channel'
                      : peer.connectionState === 'direct'
                        ? 'ble-direct'
                        : 'ble-mesh',
                  hopCount: peer.hopCount,
                  routePath: peer.routePath,
                }
              : m,
          ),
        );

        if (peer.source === 'broadcast-channel' && identity) {
          busRef.current?.sendMessage({
            messageId: msg.id,
            fromId: identity.deviceId,
            fromName: identity.displayName,
            toId: peer.id,
            isBroadcast: false,
            ciphertext: msg.ciphertext,
            iv: msg.iv,
            busText: msg.text,
            keyFingerprint: identity.keyFingerprint,
            routePath: peer.routePath,
            sentAt: msg.sentAtMs,
          });
          // Only mark delivered once the recipient tab explicitly replies with ACK
          scheduleBusAckTimeout(msg.id, peer.id);
          continue;
        }

        sentCount++;
        setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, status: 'delivered' } : m)),
          );
        }, totalDelay);
      }
      } finally {
        for (const m of toFlush) {
          inFlightFlushIdsRef.current.delete(m.id);
        }
      }

      if (sentCount > 0) {
        pushToast(t.toasts.queueFlushed, `${sentCount}`, 'success');
        if (settings.soundEnabled) playSubtleChime('connect');
      } else if (uploadedRelayCount > 0) {
        pushToast(t.status.awaitingPeerReceipt, `${uploadedRelayCount}`, 'info');
      } else if (bleFailReason === 'no-uart-service') {
        pushToast(t.chat.bleNotSentNoUart, undefined, 'warning');
      } else if (bleFailReason === 'no-session') {
        pushToast(t.chat.bleNotSentNoSession, undefined, 'warning');
      } else if (bleFailReason === 'write-failed') {
        pushToast(t.status.failed, bleFailDetail, 'warning');
      }
    },
    [
      peers,
      messages,
      user,
      isOnline,
      settings.offlineOnlyMode,
      settings.bleRadioEnabled,
      settings.soundEnabled,
      identity,
      handleBleDisconnect,
      handleBleIncomingText,
      scheduleBusAckTimeout,
      spawnPacketAnimation,
      pushToast,
      t.chat.you,
      t.toasts.queueFlushed,
      t.status.awaitingPeerReceipt,
      t.chat.bleNotSentNoUart,
      t.chat.bleNotSentNoSession,
      t.status.failed,
    ],
  );

  // Detect peers transitioning from out-of-range -> reachable and auto-flush queued history
  useEffect(() => {
    if (!booted) return;
    const newlyReachable: string[] = [];
    for (const p of peers) {
      const reachable =
        p.source === 'firebase-relay'
          ? Boolean(
              isOnline &&
                !settings.offlineOnlyMode &&
                user?.emailVerified &&
                p.roomStatus === 'active' &&
                p.publicKeyX &&
                p.publicKeyY &&
                p.remoteUid,
            )
          : p.source === 'webrtc-p2p'
            ? p.webrtcState === 'open'
            : p.source === 'web-bluetooth'
              ? settings.bleRadioEnabled && Boolean(p.poweredOn && p.hasUartService)
              : settings.bleRadioEnabled && p.connectionState !== 'out-of-range';
      const wasReachable = prevReachableRef.current.get(p.id);
      if (wasReachable === false && reachable) {
        newlyReachable.push(p.id);
      }
      prevReachableRef.current.set(p.id, reachable);
    }
    if (newlyReachable.length > 0) {
      void flushQueuedForPeers(newlyReachable);
    }
  }, [peers, booted, isOnline, settings.offlineOnlyMode, settings.bleRadioEnabled, user?.emailVerified, flushQueuedForPeers]);

  // Live Firestore E2EE Room subscriptions (primitive room-ID key prevents re-subscribe loops)
  const activeFirebaseRoomKey = useMemo(
    () =>
      rawPeers
        .filter((p) => p.source === 'firebase-relay' && p.roomId && p.roomStatus !== 'closed')
        .map((p) => p.roomId!)
        .sort()
        .join('|'),
    [rawPeers],
  );

  useEffect(() => {
    if (
      !booted ||
      !identity ||
      !authReady ||
      !user?.emailVerified ||
      !isOnline ||
      settings.offlineOnlyMode ||
      !activeFirebaseRoomKey
    ) {
      return;
    }

    const roomIds = activeFirebaseRoomKey.split('|').filter(Boolean);
    const localDevId = sanitizeId(identity.deviceId, 'node');
    const unsubs = roomIds.map((roomId) =>
      subscribeLiveRelayRoom(user, identity, roomId, {
        onRoomUpdate: (room) => {
          const amCreator = room.creatorDeviceId === localDevId;
          const remoteName = amCreator
            ? room.guestName || `E2EE · ${formatRoomCodeDisplay(room.roomCode)}`
            : room.creatorName || `E2EE · ${formatRoomCodeDisplay(room.roomCode)}`;
          const remoteUid = (amCreator ? room.guestUid : room.creatorUid) || undefined;
          const remoteDeviceId =
            (amCreator ? room.guestDeviceId : room.creatorDeviceId) || undefined;
          const remotePubX = (amCreator ? room.guestPubX : room.creatorPubX) || undefined;
          const remotePubY = (amCreator ? room.guestPubY : room.creatorPubY) || undefined;
          const remoteFp = (amCreator ? room.guestFingerprint : room.creatorFingerprint) || undefined;

          setRawPeers((prev) => {
            let changed = false;
            const next = prev.map((p) => {
              if (p.id !== room.roomId && p.roomId !== room.roomId) return p;
              const nextPowered = room.status !== 'closed';
              const nextFp = remoteFp || p.keyFingerprint;
              if (
                p.roomStatus === room.status &&
                p.deviceName === remoteName &&
                p.remoteUid === remoteUid &&
                p.remoteDeviceId === remoteDeviceId &&
                p.publicKeyX === remotePubX &&
                p.publicKeyY === remotePubY &&
                p.keyFingerprint === nextFp &&
                p.poweredOn === nextPowered
              ) {
                return p;
              }
              changed = true;
              return {
                ...p,
                roomStatus: room.status,
                deviceName: remoteName,
                remoteUid,
                remoteDeviceId,
                publicKeyX: remotePubX,
                publicKeyY: remotePubY,
                keyFingerprint: nextFp,
                poweredOn: nextPowered,
                lastSeenAt: Date.now(),
              };
            });
            return changed ? next : prev;
          });
        },
        onIncomingMessage: (evt) => {
          const msgId = sanitizeId(evt.messageId, 'msg');
          if (seenRoomMsgIdsRef.current.has(msgId)) return;
          seenRoomMsgIdsRef.current.add(msgId);
          setMessages((prev) => {
            if (prev.some((m) => m.id === msgId || m.id === evt.messageId)) return prev;
            const incomingMsg: ChatMessage = {
              id: msgId,
              peerDeviceId: evt.roomId,
              direction: 'incoming',
              text: evt.text,
              ciphertext: evt.ciphertext,
              iv: evt.iv,
              keyFingerprint: evt.keyFingerprint,
              isBroadcast: false,
              transport: 'firebase-relay',
              hopCount: 1,
              routePath: [evt.senderName, prefsRef.current.youLabel],
              status: 'delivered',
              sentAtMs: evt.sentAtMs,
              senderLabel: evt.senderName,
              syncedToCloud: false,
            };
            return [...prev, incomingMsg].sort((a, b) => a.sentAtMs - b.sentAtMs);
          });
          // Only trigger toast/unread/chime for freshly received messages (not historical load)
          const isRecent = Date.now() - evt.sentAtMs < 60_000 || evt.status === 'sent';
          if (!isRecent) return;
          const isViewing = isViewingPeerChat(evt.roomId);
          if (!isViewing) {
            setRawPeers((prev) =>
              prev.map((p) =>
                p.id === evt.roomId || p.roomId === evt.roomId
                  ? { ...p, unreadCount: p.unreadCount + 1, lastSeenAt: Date.now() }
                  : p,
              ),
            );
            pushToast(`${prefsRef.current.newMessageLabel} · ${evt.senderName}`, evt.text, 'info', {
              peerId: evt.roomId,
            });
          }
          if (prefsRef.current.soundEnabled) playSubtleChime('message');
          if (prefsRef.current.notificationsEnabled && document.visibilityState === 'hidden') {
            triggerSystemNotification(`Sóng · ${evt.senderName}`, evt.text, {
              tag: `song-msg-${evt.roomId}`,
              onClick: () => openChatFromNotification(evt.roomId),
            });
          }
        },
        onOutgoingAck: (evt) => {
          const cleanId = sanitizeId(evt.messageId, 'msg');
          if (evt.status === 'received') {
            setMessages((prev) => {
              let changed = false;
              const next = prev.map((m) => {
                if (m.id !== evt.messageId && m.id !== cleanId) return m;
                if (m.status === 'delivered' || m.status === 'synced') return m;
                changed = true;
                return { ...m, status: 'delivered' as const, awaitingPeerReceipt: false };
              });
              return changed ? next : prev;
            });
          } else {
            setMessages((prev) => {
              let changed = false;
              const next = prev.map((m) => {
                if (m.id !== evt.messageId && m.id !== cleanId) return m;
                if (m.status === 'relaying') {
                  changed = true;
                  return { ...m, status: 'queued' as const, awaitingPeerReceipt: true };
                }
                return m;
              });
              return changed ? next : prev;
            });
          }
        },
      }),
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [
    booted,
    identity,
    authReady,
    user,
    user?.uid,
    user?.emailVerified,
    isOnline,
    settings.offlineOnlyMode,
    activeFirebaseRoomKey,
    pushToast,
    isViewingPeerChat,
    openChatFromNotification,
  ]);

  // Multi-tab real offline P2P mesh via BroadcastChannel (same browser profile)
  useEffect(() => {
    if (!identity || !booted) return;
    const bus = new MeshBroadcastBus(identity.deviceId, (packet) => {
      if (packet.type === 'HELLO') {
        const peerId = sanitizeId(packet.fromId, 'tab');
        setRawPeers((prev) => {
          const exists = prev.find((p) => p.id === peerId);
          if (exists) {
            return prev.map((p) =>
              p.id === peerId
                ? {
                    ...p,
                    deviceName: packet.deviceName.slice(0, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX),
                    poweredOn: true,
                    lastSeenAt: Date.now(),
                  }
                : p,
            );
          }
          const angle = Math.random() * Math.PI * 2;
          const dist = 9 + Math.random() * 7;
          pushToast(t.toasts.newPeerTab, `${packet.displayName} (${packet.deviceAddress})`, 'info', {
            peerId,
          });
          if (settings.soundEnabled) playSubtleChime('connect');
          setTimeout(() => bus.announce(identity), 120);
          return [
            ...prev,
            {
              id: peerId,
              deviceAddress: packet.deviceAddress,
              deviceName: packet.deviceName.slice(0, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX),
              alias: `${packet.displayName} (Tab)`,
              source: 'broadcast-channel',
              trustedRelay: true,
              verifiedFingerprint: false,
              keyFingerprint: packet.keyFingerprint,
              x: Number((Math.cos(angle) * dist).toFixed(1)),
              y: Number((Math.sin(angle) * dist).toFixed(1)),
              poweredOn: true,
              rssi: -54,
              distanceMeters: Number(dist.toFixed(1)),
              connectionState: 'direct',
              hopCount: 1,
              routePath: [],
              routeIds: [],
              lastSeenAt: Date.now(),
              unreadCount: 0,
              syncedToCloud: false,
              dirtySync: true,
            },
          ];
        });
      } else if (packet.type === 'MSG') {
        if (!packet.isBroadcast && packet.toId !== identity.deviceId) return;
        const senderId = sanitizeId(packet.fromId, 'tab');
        const incomingMsg: ChatMessage = {
          id: sanitizeId(packet.messageId, 'msg'),
          peerDeviceId: packet.isBroadcast ? BROADCAST_CHANNEL_ID : senderId,
          direction: 'incoming',
          text: packet.busText,
          ciphertext: packet.ciphertext,
          iv: packet.iv,
          keyFingerprint: packet.keyFingerprint,
          isBroadcast: packet.isBroadcast,
          transport: 'broadcast-channel',
          hopCount: 1,
          routePath: [packet.fromName, t.chat.you],
          status: 'delivered',
          sentAtMs: packet.sentAt || Date.now(),
          senderLabel: packet.fromName,
          syncedToCloud: false,
        };
        setMessages((prev) =>
          prev.some((m) => m.id === incomingMsg.id) ? prev : [...prev, incomingMsg],
        );
        // Send real delivery receipt ACK back to the sender
        if (!packet.isBroadcast) {
          bus.sendAck(packet.messageId, packet.fromId);
        }
        const targetPeerId = packet.isBroadcast ? BROADCAST_CHANNEL_ID : senderId;
        const isViewing = isViewingPeerChat(targetPeerId);
        if (!packet.isBroadcast && !isViewing) {
          setRawPeers((prev) =>
            prev.map((p) => (p.id === senderId ? { ...p, unreadCount: p.unreadCount + 1 } : p)),
          );
        }
        if (!isViewing) {
          pushToast(`${t.toasts.newMessage} · ${packet.fromName}`, packet.busText, 'info', {
            peerId: targetPeerId,
          });
        }
        if (settings.soundEnabled) playSubtleChime('message');
        if (settings.notificationsEnabled && document.visibilityState === 'hidden') {
          triggerSystemNotification(`Sóng · ${packet.fromName}`, packet.busText, {
            tag: `song-msg-${targetPeerId}`,
            onClick: () => openChatFromNotification(targetPeerId),
          });
        }
      } else if (packet.type === 'ACK') {
        if (packet.toId !== identity.deviceId) return;
        const ackId = sanitizeId(packet.messageId, 'msg');
        const timer = pendingAckTimersRef.current.get(ackId) ?? pendingAckTimersRef.current.get(packet.messageId);
        if (timer) {
          clearTimeout(timer);
          pendingAckTimersRef.current.delete(ackId);
          pendingAckTimersRef.current.delete(packet.messageId);
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === packet.messageId || m.id === ackId ? { ...m, status: 'delivered' } : m,
          ),
        );
      } else if (packet.type === 'BYE') {
        const goneId = sanitizeId(packet.fromId, 'tab');
        setRawPeers((prev) =>
          prev.map((p) =>
            p.id === goneId ? { ...p, poweredOn: false, lastSeenAt: Date.now() } : p,
          ),
        );
      }
    });

    busRef.current = bus;
    bus.announce(identity);
    const onBeforeUnload = () => bus.sendBye();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      for (const timer of pendingAckTimersRef.current.values()) {
        clearTimeout(timer);
      }
      pendingAckTimersRef.current.clear();
      bus.close();
      busRef.current = null;
    };
  }, [identity?.deviceId, booted]);

  // Cloud sync counters (exclude unreceived queued / relaying / failed messages)
  const pendingSyncCount = useMemo(() => {
    const dirtyPeers = rawPeers.filter((p) => p.dirtySync || !p.syncedToCloud).length;
    const dirtyMsgs = messages.filter(
      (m) =>
        !m.syncedToCloud &&
        m.status !== 'queued' &&
        m.status !== 'relaying' &&
        m.status !== 'failed',
    ).length;
    return dirtyPeers + dirtyMsgs;
  }, [rawPeers, messages]);

  const handleSyncNow = useCallback(
    async (silent = false) => {
      if (syncingRef.current) return;
      if (!user || !user.emailVerified || !identity) return;
      if (settings.offlineOnlyMode || !isOnline) {
        if (!silent) pushToast(t.toasts.offlineCannotSync, undefined, 'warning');
        return;
      }

      syncingRef.current = true;
      setSyncing(true);
      try {
        const { syncedDeviceIds, syncedMessageIds } = await pushSyncToFirestore(
          user,
          identity,
          settings,
          biometric,
          peers,
          messages,
        );

        const devSet = new Set(syncedDeviceIds);
        const msgSet = new Set(syncedMessageIds);

        if (devSet.size > 0) {
          setRawPeers((prev) =>
            prev.map((p) => (devSet.has(p.id) ? { ...p, syncedToCloud: true, dirtySync: false } : p)),
          );
        }
        if (msgSet.size > 0) {
          setMessages((prev) =>
            prev.map((m) => (msgSet.has(m.id) ? { ...m, syncedToCloud: true, status: 'synced' } : m)),
          );
        }

        setSettings((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
        if (!silent) {
          pushToast(t.toasts.syncComplete, `${devSet.size} · ${msgSet.size}`, 'success');
          if (settings.soundEnabled) playSubtleChime('sync');
        }
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : String(err);
          pushToast(t.toasts.syncFailed, msg.slice(0, 120), 'error');
        }
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [user, identity, settings, biometric, peers, messages, isOnline, pushToast, t.toasts],
  );

  const handlePullCloud = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    if (settings.offlineOnlyMode || !isOnline) {
      pushToast(t.toasts.offlineCannotSync, undefined, 'warning');
      return;
    }
    setSyncing(true);
    try {
      const { devices, messages: cloudMsgs } = await pullSyncFromFirestore(user);

      if (devices.length > 0) {
        setRawPeers((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const d of devices) {
            if (!d.id) continue;
            const existing = map.get(d.id);
            if (existing) {
              map.set(d.id, {
                ...existing,
                alias: d.alias ?? existing.alias,
                trustedRelay: d.trustedRelay ?? existing.trustedRelay,
                syncedToCloud: true,
                dirtySync: false,
              });
            } else {
              const angle = Math.random() * Math.PI * 2;
              const radius = 18 + Math.random() * 20;
              map.set(d.id, {
                id: d.id,
                deviceAddress: d.deviceAddress || generateRandomMac(),
                deviceName: d.deviceName || 'BLE-CLOUD-NODE',
                alias: d.alias || '',
                source: d.source || 'web-bluetooth',
                trustedRelay: Boolean(d.trustedRelay),
                verifiedFingerprint: false,
                keyFingerprint: d.keyFingerprint || generatePeerFingerprint(d.id),
                x: Number((Math.cos(angle) * radius).toFixed(1)),
                y: Number((Math.sin(angle) * radius).toFixed(1)),
                poweredOn: false,
                rssi: d.rssi ?? -95,
                distanceMeters: Number(radius.toFixed(1)),
                connectionState: 'out-of-range',
                hopCount: 0,
                routePath: [],
                routeIds: [],
                lastSeenAt: d.lastSeenAt ?? Date.now(),
                unreadCount: 0,
                syncedToCloud: true,
                dirtySync: false,
              });
            }
          }
          return Array.from(map.values());
        });
      }

      if (cloudMsgs.length > 0) {
        setMessages((prev) => {
          const map = new Map(prev.map((m) => [m.id, m]));
          for (const cm of cloudMsgs) {
            if (!map.has(cm.id)) {
              map.set(cm.id, cm);
            } else {
              const local = map.get(cm.id)!;
              map.set(cm.id, { ...local, syncedToCloud: true, status: 'synced' });
            }
          }
          return Array.from(map.values()).sort((a, b) => a.sentAtMs - b.sentAtMs);
        });
      }

      setSettings((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
      pushToast(t.toasts.pullComplete, `${devices.length} / ${cloudMsgs.length}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushToast(t.toasts.syncFailed, msg.slice(0, 120), 'error');
    } finally {
      setSyncing(false);
    }
  }, [user, settings.offlineOnlyMode, isOnline, pushToast, t.toasts]);

  // Debounced auto-sync when online & signed in with verified account
  useEffect(() => {
    if (!authReady || !user?.emailVerified) return;
    if (!isOnline || settings.offlineOnlyMode || !settings.autoSyncOnOnline) return;
    if (pendingSyncCount === 0) return;
    const timer = setTimeout(() => {
      void handleSyncNow(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [
    authReady,
    user?.uid,
    user?.emailVerified,
    isOnline,
    settings.offlineOnlyMode,
    settings.autoSyncOnOnline,
    pendingSyncCount,
  ]);

  const handleSelectPeer = (peerId: string) => {
    setSelectedPeerId(peerId);
    setMobileShowChat(true);
    if (peerId !== BROADCAST_CHANNEL_ID) {
      setRawPeers((prev) =>
        prev.map((p) => (p.id === peerId && p.unreadCount > 0 ? { ...p, unreadCount: 0 } : p)),
      );
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!identity || !selectedPeerId) return;
    const cleanText = text.trim().slice(0, SCHEMA_LIMITS.MESSAGE_TEXT_MAX);
    if (!cleanText) return;

    const now = Date.now();
    const prevSend = lastSendRef.current;
    if (
      prevSend &&
      prevSend.peerId === selectedPeerId &&
      prevSend.text === cleanText &&
      now - prevSend.atMs < 350
    ) {
      return;
    }
    lastSendRef.current = { peerId: selectedPeerId, text: cleanText, atMs: now };

    const encrypted = await encryptAesGcm(cleanText, identity.localSecretB64);
    const msgId = makeUniqueId('msg');

    if (selectedPeerId === BROADCAST_CHANNEL_ID) {
      const reachablePeers = peers.filter((p) =>
        p.source === 'web-bluetooth'
          ? Boolean(p.poweredOn && p.hasUartService)
          : p.connectionState !== 'out-of-range',
      );
      const nonBleReachable = reachablePeers.filter((p) => p.source !== 'web-bluetooth');
      const bleReachable = reachablePeers.filter((p) => p.source === 'web-bluetooth');

      const broadcastMsg: ChatMessage = {
        id: msgId,
        peerDeviceId: BROADCAST_CHANNEL_ID,
        direction: 'outgoing',
        text: cleanText,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        keyFingerprint: identity.keyFingerprint,
        isBroadcast: true,
        transport: 'ble-mesh',
        hopCount: reachablePeers.reduce((max, p) => Math.max(max, p.hopCount), 0),
        routePath: [t.chat.you, ...reachablePeers.slice(0, 6).map(getPeerDisplayName)],
        status: !settings.bleRadioEnabled
          ? 'queued'
          : bleReachable.length > 0
            ? 'relaying'
            : nonBleReachable.length > 0
              ? 'delivered'
              : 'queued',
        sentAtMs: now,
        syncedToCloud: false,
      };
      setMessages((prev) => [...prev, broadcastMsg]);

      let bleDeliveredCount = 0;
      for (const rp of nonBleReachable) {
        spawnPacketAnimation(rp.routeIds, cleanText.slice(0, 12), true, 320);
      }
      if (settings.bleRadioEnabled && bleReachable.length > 0) {
        const results = await Promise.all(
          bleReachable.map((rp) =>
            sendViaRealBleGatt(rp.id, cleanText, {
              onDisconnect: handleBleDisconnect,
              onIncomingText: handleBleIncomingText,
            }).then((res) => ({ peer: rp, res })),
          ),
        );
        for (const { peer: rp, res } of results) {
          if (res.ok) {
            bleDeliveredCount++;
            spawnPacketAnimation(rp.routeIds, cleanText.slice(0, 12), true, 320);
          }
        }
        const totalDelivered = nonBleReachable.length + bleDeliveredCount;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, status: totalDelivered > 0 ? 'delivered' : 'queued' } : m,
          ),
        );
      }

      busRef.current?.sendMessage({
        messageId: msgId,
        fromId: identity.deviceId,
        fromName: identity.displayName,
        toId: BROADCAST_CHANNEL_ID,
        isBroadcast: true,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        busText: cleanText,
        keyFingerprint: identity.keyFingerprint,
        routePath: broadcastMsg.routePath,
        sentAt: now,
      });

      const deliveredTotal = nonBleReachable.length + bleDeliveredCount;
      if (deliveredTotal > 0) {
        pushToast(t.toasts.broadcastSent, `${deliveredTotal}/${peers.length}`, 'success');
      } else {
        pushToast(t.chat.bleNotSentNoUart, undefined, 'warning');
      }
      return;
    }

    const peer = peers.find((p) => p.id === selectedPeerId);
    if (!peer) return;

    // ── Channel 1: Firebase E2EE Live Room (ECDH P-256 + AES-256-GCM + real recipient ACK) ──
    if (peer.source === 'firebase-relay') {
      const canRelayNow = Boolean(
        user?.emailVerified &&
          isOnline &&
          !settings.offlineOnlyMode &&
          peer.roomStatus === 'active' &&
          peer.publicKeyX &&
          peer.publicKeyY &&
          peer.remoteUid,
      );
      const relayMsg: ChatMessage = {
        id: msgId,
        peerDeviceId: peer.id,
        direction: 'outgoing',
        text: cleanText,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        keyFingerprint: identity.keyFingerprint,
        isBroadcast: false,
        transport: 'firebase-relay',
        hopCount: canRelayNow ? 1 : 0,
        routePath: canRelayNow ? [t.chat.you, getPeerDisplayName(peer)] : [],
        status: canRelayNow ? 'relaying' : 'queued',
        awaitingPeerReceipt: false,
        sentAtMs: now,
        syncedToCloud: false,
      };
      setMessages((prev) => [...prev, relayMsg]);

      if (!canRelayNow || !user) {
        pushToast(
          peer.roomStatus === 'waiting' ? t.toasts.roomWaitingReply : t.toasts.msgQueued,
          getPeerDisplayName(peer),
          'warning',
        );
        return;
      }

      const res = await sendLiveRelayMessage(user, identity, peer, msgId, cleanText, now);
      if (res.ok) {
        // Keep amber `Chưa nhận · Đã gửi lên trạm` until the other device actually reads & ACKs
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  ciphertext: res.ciphertext,
                  iv: res.iv,
                  status: m.status === 'delivered' ? 'delivered' : 'queued',
                  awaitingPeerReceipt: m.status === 'delivered' ? false : true,
                }
              : m,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, status: 'queued', awaitingPeerReceipt: false } : m,
          ),
        );
        pushToast(t.status.failed, res.reason.slice(0, 90), 'warning');
      }
      return;
    }

    // ── Channel 2: WebRTC Direct P2P DataChannel (ECDH P-256 + AES-256-GCM + 2s ACK) ──
    if (peer.source === 'webrtc-p2p') {
      const rtcOpen = getWebRtcState(peer.id) === 'open';
      const rtcMsg: ChatMessage = {
        id: msgId,
        peerDeviceId: peer.id,
        direction: 'outgoing',
        text: cleanText,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        keyFingerprint: identity.keyFingerprint,
        isBroadcast: false,
        transport: 'webrtc-p2p',
        hopCount: rtcOpen ? 1 : 0,
        routePath: rtcOpen ? [t.chat.you, getPeerDisplayName(peer)] : [],
        status: rtcOpen ? 'relaying' : 'queued',
        sentAtMs: now,
        syncedToCloud: false,
      };
      setMessages((prev) => [...prev, rtcMsg]);

      if (!rtcOpen) {
        pushToast(t.toasts.msgQueued, getPeerDisplayName(peer), 'warning');
        return;
      }

      const rtcRes = await sendViaWebRtc(peer.id, msgId, cleanText, now);
      if (rtcRes.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  ciphertext: rtcRes.ciphertext,
                  iv: rtcRes.iv,
                  status: 'delivered',
                  awaitingPeerReceipt: false,
                }
              : m,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'queued' } : m)),
        );
        pushToast(t.toasts.webrtcNoAck, getPeerDisplayName(peer), 'warning');
      }
      return;
    }

    const isReachable = settings.bleRadioEnabled && peer.connectionState !== 'out-of-range';
    const transport: ChatMessage['transport'] =
      peer.source === 'broadcast-channel'
        ? 'broadcast-channel'
        : peer.connectionState === 'mesh'
          ? 'ble-mesh'
          : 'ble-direct';

    const initialStatus: ChatMessage['status'] = !isReachable
      ? 'queued'
      : peer.source === 'web-bluetooth' || peer.source === 'broadcast-channel'
        ? 'relaying'
        : peer.hopCount > 1
          ? 'relaying'
          : 'delivered';

    const newMsg: ChatMessage = {
      id: msgId,
      peerDeviceId: peer.id,
      direction: 'outgoing',
      text: cleanText,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      keyFingerprint: identity.keyFingerprint,
      isBroadcast: false,
      transport,
      hopCount: isReachable ? peer.hopCount : 0,
      routePath: isReachable ? peer.routePath : [],
      status: initialStatus,
      sentAtMs: now,
      syncedToCloud: false,
    };

    setMessages((prev) => [...prev, newMsg]);

    if (!isReachable) {
      pushToast(t.toasts.msgQueued, getPeerDisplayName(peer), 'warning');
      return;
    }

    if (peer.source === 'web-bluetooth') {
      const writeRes = await sendViaRealBleGatt(peer.id, cleanText, {
        onDisconnect: handleBleDisconnect,
        onIncomingText: handleBleIncomingText,
      });
      if (writeRes.ok) {
        spawnPacketAnimation(peer.routeIds, cleanText.slice(0, 12), false, 300);
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'delivered' } : m)),
        );
        setRawPeers((prev) =>
          prev.map((p) =>
            p.id === peer.id
              ? { ...p, gattConnected: true, hasUartService: true, lastSeenAt: Date.now() }
              : p,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'queued' } : m)),
        );
        if (writeRes.reason === 'no-uart-service') {
          setRawPeers((prev) =>
            prev.map((p) => (p.id === peer.id ? { ...p, hasUartService: false } : p)),
          );
          pushToast(t.chat.bleNotSentNoUart, undefined, 'warning');
        } else if (writeRes.reason === 'no-session') {
          setRawPeers((prev) =>
            prev.map((p) =>
              p.id === peer.id ? { ...p, gattConnected: false, hasUartService: false } : p,
            ),
          );
          pushToast(t.chat.bleNotSentNoSession, undefined, 'warning');
        } else {
          pushToast(t.status.failed, writeRes.detail, 'warning');
        }
      }
      return;
    }

    const hopMs = 340;
    spawnPacketAnimation(peer.routeIds, cleanText.slice(0, 12), false, hopMs);

    if (peer.source === 'broadcast-channel') {
      busRef.current?.sendMessage({
        messageId: msgId,
        fromId: identity.deviceId,
        fromName: identity.displayName,
        toId: peer.id,
        isBroadcast: false,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        busText: cleanText,
        keyFingerprint: identity.keyFingerprint,
        routePath: peer.routePath,
        sentAt: now,
      });
      // Wait for explicit ACK from recipient tab; if none arrives within 1.5s, mark as Chưa nhận (queued)
      scheduleBusAckTimeout(msgId, peer.id);
      return;
    }

    if (peer.hopCount > 1) {
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'delivered' } : m)),
        );
      }, peer.hopCount * hopMs);
    }
  };

  const handleReconnectGatt = useCallback(
    async (peerId: string) => {
      const res = await reconnectRealBleDevice(peerId, {
        onDisconnect: handleBleDisconnect,
        onIncomingText: handleBleIncomingText,
      });
      setRawPeers((prev) =>
        prev.map((p) =>
          p.id === peerId
            ? {
                ...p,
                poweredOn: res.ok ? true : p.poweredOn,
                gattConnected: res.gattConnected,
                hasUartService: res.hasUartService,
                discoveredServices: res.discoveredServices,
                lastSeenAt: res.ok ? Date.now() : p.lastSeenAt,
              }
            : p,
        ),
      );
      if (res.hasUartService) {
        pushToast(t.mesh.bleScanSuccess, t.mesh.bleGattUartReady, 'success');
        if (settings.soundEnabled) playSubtleChime('connect');
      } else if (res.gattConnected) {
        pushToast(t.mesh.bleGattConnected, t.chat.bleNotSentNoUart, 'warning');
      } else {
        pushToast(t.chat.bleNotSentNoSession, undefined, 'warning');
      }
    },
    [
      handleBleDisconnect,
      handleBleIncomingText,
      pushToast,
      settings.soundEnabled,
      t.chat.bleNotSentNoSession,
      t.chat.bleNotSentNoUart,
      t.mesh.bleGattConnected,
      t.mesh.bleGattUartReady,
      t.mesh.bleScanSuccess,
    ],
  );

  const handleScanRealBle = async () => {
    setScanningBle(true);
    const diag = await diagnoseWebBluetooth();
    setBleDiagnostic(diag);

    const res = await scanRealBluetoothDevice({
      onDisconnect: handleBleDisconnect,
      onIncomingText: handleBleIncomingText,
    });
    setScanningBle(false);

    if (res.status === 'ok') {
      setLastBleError(null);
      const scanned = res.device;
      setRawPeers((prev) => {
        const exists = prev.find((p) => p.id === scanned.id);
        if (exists) {
          return prev.map((p) =>
            p.id === scanned.id
              ? {
                  ...p,
                  deviceName: scanned.deviceName,
                  poweredOn: true,
                  rssi: scanned.rssi,
                  gattConnected: res.gattConnected,
                  hasUartService: res.hasUartService,
                  discoveredServices: res.discoveredServices,
                  lastSeenAt: Date.now(),
                  dirtySync: true,
                }
              : p,
          );
        }
        return [
          {
            ...scanned,
            gattConnected: res.gattConnected,
            hasUartService: res.hasUartService,
            discoveredServices: res.discoveredServices,
          },
          ...prev,
        ];
      });
      setSelectedPeerId(scanned.id);
      const detail = res.hasUartService
        ? `${scanned.deviceName} · ${t.mesh.bleGattUartReady}`
        : res.gattConnected
          ? `${scanned.deviceName} · ${t.mesh.bleGattConnected} · ${t.chat.noUartShortStatus}`
          : `${scanned.deviceName} · ${t.mesh.bleGattAdvertisingOnly} · ${t.chat.noUartShortStatus}`;
      pushToast(t.mesh.bleScanSuccess, detail, res.hasUartService ? 'success' : 'warning');
      if (settings.soundEnabled) playSubtleChime('connect');
    } else if (res.status === 'cancelled') {
      pushToast(t.mesh.bleScanCancelled, undefined, 'info');
    } else {
      let friendly = getBleDiagnosticText(diag, t);
      if (res.errorKind === 'globally-disabled') {
        friendly = t.mesh.bleDiagGloballyDisabled;
      } else if (res.errorKind === 'permission-blocked') {
        friendly = t.mesh.bleDiagPermissionBlocked;
      } else if (res.errorKind === 'adapter-unavailable') {
        friendly = diag.isLinux
          ? `${t.mesh.bleDiagAdapterOff} ${t.mesh.bleDiagLinuxHint}`
          : t.mesh.bleDiagAdapterOff;
      } else if (res.errorKind === 'unknown') {
        friendly = res.rawMessage;
      }
      const fullError =
        res.errorKind === 'unknown' ? friendly : `${friendly} (${res.rawMessage})`;
      setLastBleError(fullError);
      pushToast(friendly, res.rawMessage, 'warning');
    }
  };

  const handleUpdateAlias = (peerId: string, alias: string) => {
    setRawPeers((prev) =>
      prev.map((p) =>
        p.id === peerId
          ? { ...p, alias: alias.slice(0, SCHEMA_LIMITS.ALIAS_MAX), dirtySync: true }
          : p,
      ),
    );
    pushToast(t.toasts.aliasSaved, alias || undefined, 'success');
  };

  const handleTogglePeerPower = (peerId: string) => {
    setRawPeers((prev) =>
      prev.map((p) => (p.id === peerId ? { ...p, poweredOn: !p.poweredOn } : p)),
    );
  };

  const handleToggleTrustedRelay = (peerId: string) => {
    setRawPeers((prev) =>
      prev.map((p) => (p.id === peerId ? { ...p, trustedRelay: !p.trustedRelay, dirtySync: true } : p)),
    );
  };

  const handleToggleVerified = (peerId: string) => {
    setRawPeers((prev) =>
      prev.map((p) =>
        p.id === peerId ? { ...p, verifiedFingerprint: !p.verifiedFingerprint } : p,
      ),
    );
  };

  const handleMovePeer = (peerId: string, x: number, y: number) => {
    setRawPeers((prev) => prev.map((p) => (p.id === peerId ? { ...p, x, y } : p)));
  };

  const handleAddManualDevice = (deviceName: string, alias: string, macAddress: string) => {
    const mac = macAddress || generateRandomMac();
    const angle = Math.random() * Math.PI * 2;
    const radius = 12 + Math.random() * 10;
    const node: PeerDevice = {
      id: makeUniqueId('peer'),
      deviceAddress: mac,
      deviceName,
      alias,
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: false,
      keyFingerprint: generatePeerFingerprint(mac + deviceName),
      x: Number((Math.cos(angle) * radius).toFixed(1)),
      y: Number((Math.sin(angle) * radius).toFixed(1)),
      poweredOn: true,
      rssi: -68,
      distanceMeters: Number(radius.toFixed(1)),
      connectionState: 'direct',
      hopCount: 1,
      routePath: [],
      routeIds: [],
      lastSeenAt: Date.now(),
      unreadCount: 0,
      syncedToCloud: false,
      dirtySync: true,
    };
    setRawPeers((prev) => [node, ...prev]);
    setSelectedPeerId(node.id);
    pushToast(t.toasts.deviceAdded, alias || deviceName, 'success');
  };

  const handlePeerReadyFromP2P = (
    incomingPeer: PeerDevice,
    openChat: boolean,
    toastKind: 'created' | 'joined' | 'webrtc',
  ) => {
    setRawPeers((prev) => {
      const existing = prev.find((p) => p.id === incomingPeer.id);
      if (existing) {
        return prev.map((p) =>
          p.id === incomingPeer.id
            ? {
                ...incomingPeer,
                alias: existing.alias,
                verifiedFingerprint: existing.verifiedFingerprint,
                unreadCount: openChat ? 0 : existing.unreadCount,
                lastSeenAt: Date.now(),
              }
            : p,
        );
      }
      return [incomingPeer, ...prev];
    });

    if (typeof window !== 'undefined' && toastKind === 'joined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
    }

    if (openChat) {
      handleSelectPeer(incomingPeer.id);
      setActiveTab('chat');
    }

    if (toastKind === 'created' && !openChat) {
      pushToast(
        t.toasts.roomCreated,
        incomingPeer.roomCode ? formatRoomCodeDisplay(incomingPeer.roomCode) : undefined,
        'success',
        { peerId: incomingPeer.id },
      );
    } else if (toastKind === 'joined') {
      pushToast(t.toasts.roomJoined, incomingPeer.deviceName, 'success');
      if (settings.soundEnabled) playSubtleChime('connect');
    }
  };

  const handleCloseLiveRoom = async (peerId: string) => {
    const peer = rawPeers.find((p) => p.id === peerId);
    if (!peer?.roomId) return;
    try {
      await closeLiveRelayRoom(peer.roomId);
      setRawPeers((prev) =>
        prev.map((p) =>
          p.id === peerId ? { ...p, roomStatus: 'closed', poweredOn: false } : p,
        ),
      );
      pushToast(t.toasts.roomClosed, undefined, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushToast(t.p2p.errGeneric, msg.slice(0, 90), 'warning');
    }
  };

  const handleDeleteDevice = (peerId: string) => {
    disconnectRealBleDevice(peerId);
    closeWebRtcSession(peerId);
    setRawPeers((prev) => prev.filter((p) => p.id !== peerId));
    if (selectedPeerId === peerId) {
      setSelectedPeerId(null);
      setMobileShowChat(false);
    }
    if (user?.emailVerified && isOnline && !settings.offlineOnlyMode) {
      void deleteCloudDevice(user, peerId).catch(() => {});
    }
    pushToast(t.toasts.deviceRemoved, undefined, 'info');
  };

  const handleClearHistory = (peerId: string) => {
    setMessages((prev) => prev.filter((m) => m.peerDeviceId !== peerId));
  };

  const handleResetLayout = () => {
    setRawPeers((prev) =>
      prev.map((p, idx) => {
        const angle = (idx * ((Math.PI * 2) / Math.max(1, prev.length)));
        const radius = 16;
        return {
          ...p,
          x: Number((Math.cos(angle) * radius).toFixed(1)),
          y: Number((Math.sin(angle) * radius).toFixed(1)),
        };
      }),
    );
  };

  const handleSendPing = () => {
    const reachable = peers.filter((p) => p.connectionState !== 'out-of-range');
    for (const rp of reachable) {
      spawnPacketAnimation(rp.routeIds, 'PING', true, 300);
    }
    if (settings.soundEnabled && reachable.length > 0) playSubtleChime('sync');
  };

  const handleExportBackup = () => {
    if (!identity) return;
    const json = buildBackupJson(identity, rawPeers, messages);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `song-mesh-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(t.toasts.backupExported, undefined, 'success');
  };

  const handleImportBackup = (raw: string) => {
    const parsed = parseBackupJson(raw);
    if (!parsed) {
      pushToast(t.toasts.backupInvalid, undefined, 'error');
      return;
    }
    setRawPeers(parsed.peers);
    setMessages(parsed.messages);
    pushToast(t.toasts.backupImported, `${parsed.peers.length} / ${parsed.messages.length}`, 'success');
  };

  const handleRotateKeys = async () => {
    if (!identity) return;
    const next = await generateIdentityKeyPair({
      deviceId: identity.deviceId,
      displayName: identity.displayName,
      deviceName: identity.deviceName,
      deviceAddress: identity.deviceAddress,
      localSecretB64: identity.localSecretB64,
      createdAtMs: identity.createdAtMs,
    });
    setIdentity(next);
    pushToast(t.toasts.keyRotated, next.keyFingerprint.slice(0, 16), 'success');
  };

  const handleRegisterBiometric = async () => {
    if (!identity) return;
    const res = await registerBiometricCredential(user?.email || identity.displayName);
    if ('credentialId' in res) {
      setBiometric((prev) => ({
        ...prev,
        enabled: true,
        webAuthnRegistered: true,
        credentialId: res.credentialId,
      }));
      pushToast(t.toasts.biometricEnabled, undefined, 'success');
    } else {
      pushToast(t.toasts.biometricError, undefined, 'warning');
    }
  };

  const handleSavePin = async (pin: string) => {
    const hashed = await hashPin(pin);
    setBiometric((prev) => ({
      ...prev,
      enabled: true,
      pinHash: hashed,
    }));
    pushToast(t.toasts.pinSaved, undefined, 'success');
  };

  if (!identity) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17]">
        <span className="font-display text-lg font-semibold text-slate-500 dark:text-slate-400">
          Sóng
        </span>
      </div>
    );
  }

  const selectedPeer =
    selectedPeerId && selectedPeerId !== BROADCAST_CHANNEL_ID
      ? peers.find((p) => p.id === selectedPeerId) ?? null
      : null;

  const activeMessages = selectedPeerId
    ? messages.filter((m) =>
        selectedPeerId === BROADCAST_CHANNEL_ID
          ? m.isBroadcast
          : !m.isBroadcast && m.peerDeviceId === selectedPeerId,
      )
    : [];

  const safetyPeer = safetyModalPeerId
    ? peers.find((p) => p.id === safetyModalPeerId) ?? null
    : null;

  const queuedTotal = messages.filter((m) => m.status === 'queued').length;

  const mobileNavItems: Array<{ id: NavTab; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: t.nav.chat, icon: MessageSquare },
    { id: 'mesh', label: t.nav.mesh, icon: Radar },
    { id: 'devices', label: t.nav.devices, icon: Smartphone },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const showMobileList = activeTab === 'chat' && !mobileShowChat;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {isLocked && biometric.enabled && (
        <BiometricLockScreen
          config={biometric}
          t={t}
          onUnlock={() => setIsLocked(false)}
          onUpgradePinHash={(nextHash) =>
            setBiometric((prev) => ({ ...prev, pinHash: nextHash }))
          }
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onSelect={(toast) => openChatFromNotification(toast.peerId, toast.tab ?? 'chat')}
      />

      <SafetyCodeModal
        peer={safetyPeer}
        identity={identity}
        t={t}
        onClose={() => setSafetyModalPeerId(null)}
        onToggleVerified={handleToggleVerified}
      />

      <P2PConnectModal
        open={showP2PModal}
        initialTab={p2pInitialTab}
        initialRoomCode={p2pInitialRoomCode}
        t={t}
        user={user}
        identity={identity}
        isOnline={isOnline}
        offlineOnlyMode={settings.offlineOnlyMode}
        webrtcCallbacks={webrtcCallbacks}
        onClose={() => setShowP2PModal(false)}
        onLoginGoogle={async () => {
          await loginWithGoogle();
        }}
        onResendVerification={async () => {
          if (!user) return;
          await resendVerificationEmail(user);
          pushToast(t.toasts.verificationSent, user.email || undefined, 'info');
        }}
        onOpenAccountSettings={() => {
          setActiveTab('settings');
          setMobileShowChat(false);
        }}
        onPeerReady={handlePeerReadyFromP2P}
      />

      {/* Desktop persistent sidebar + Mobile conversation list */}
      <Sidebar
        t={t}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'chat') setMobileShowChat(false);
        }}
        peers={peers}
        messages={messages}
        selectedPeerId={selectedPeerId}
        onSelectPeer={handleSelectPeer}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        filter={deviceFilter}
        onFilterChange={setDeviceFilter}
        identity={identity}
        bleRadioEnabled={settings.bleRadioEnabled}
        isDark={isDark}
        onToggleTheme={() =>
          setSettings((prev) => ({ ...prev, theme: isDark ? 'light' : 'dark' }))
        }
        biometricEnabled={biometric.enabled}
        onLockNow={() => setIsLocked(true)}
        onScanBle={() => void handleScanRealBle()}
        onOpenP2PModal={(tab) => openP2PModal(tab ?? 'firebase')}
        scanningBle={scanningBle}
        pendingSyncCount={pendingSyncCount}
        isOnline={isOnline}
        offlineOnlyMode={settings.offlineOnlyMode}
        className={`${
          showMobileList ? 'flex w-full flex-1 min-h-0' : 'hidden'
        } lg:flex lg:w-[312px] lg:shrink-0 lg:flex-none`}
      />

      {/* Main Content Area */}
      <main
        className={`${
          showMobileList ? 'hidden lg:flex' : 'flex'
        } flex-1 min-w-0 min-h-0 flex-col`}
      >
        {activeTab === 'chat' && (
          <ChatView
            t={t}
            selectedPeerId={selectedPeerId}
            peer={selectedPeer}
            allPeers={peers}
            messages={activeMessages}
            bleRadioEnabled={settings.bleRadioEnabled}
            isOnline={isOnline}
            offlineOnlyMode={settings.offlineOnlyMode}
            isVerifiedUser={Boolean(user?.emailVerified)}
            bleDiagnostic={bleDiagnostic}
            lastBleError={lastBleError}
            scanningBle={scanningBle}
            onScanRealBle={() => void handleScanRealBle()}
            onOpenP2PModal={(tab) => openP2PModal(tab ?? 'firebase')}
            onCloseLiveRoom={(pid) => void handleCloseLiveRoom(pid)}
            onReconnectGatt={(pid) => void handleReconnectGatt(pid)}
            onSendMessage={(text) => void handleSendMessage(text)}
            onUpdateAlias={handleUpdateAlias}
            onOpenSafetyModal={(p) => setSafetyModalPeerId(p.id)}
            onTogglePeerPower={handleTogglePeerPower}
            onToggleTrustedRelay={handleToggleTrustedRelay}
            onFlushQueue={(pid) => void flushQueuedForPeers(pid ? [pid] : undefined)}
            onClearHistory={handleClearHistory}
            onDeleteDevice={handleDeleteDevice}
            onOpenMeshMap={(pid) => {
              if (pid) setMeshFocusPeerId(pid);
              setActiveTab('mesh');
              setMobileShowChat(false);
            }}
            onBackMobile={() => setMobileShowChat(false)}
          />
        )}

        {activeTab === 'mesh' && (
          <MeshRadarView
            t={t}
            identity={identity}
            peers={peers}
            edges={edges}
            activePackets={activePackets}
            queuedMessagesCount={queuedTotal}
            bleRadioEnabled={settings.bleRadioEnabled}
            bleDiagnostic={bleDiagnostic}
            lastBleError={lastBleError}
            onToggleBleRadio={() =>
              setSettings((prev) => ({ ...prev, bleRadioEnabled: !prev.bleRadioEnabled }))
            }
            onMovePeer={handleMovePeer}
            onSelectChat={(pid) => {
              handleSelectPeer(pid);
              setActiveTab('chat');
            }}
            onTogglePeerPower={handleTogglePeerPower}
            onToggleTrustedRelay={handleToggleTrustedRelay}
            onScanRealBle={() => void handleScanRealBle()}
            scanningBle={scanningBle}
            onResetLayout={handleResetLayout}
            onSendPing={handleSendPing}
            focusPeerId={meshFocusPeerId}
          />
        )}

        {activeTab === 'devices' && (
          <DevicesView
            t={t}
            peers={peers}
            scanningBle={scanningBle}
            bleDiagnostic={bleDiagnostic}
            lastBleError={lastBleError}
            onScanRealBle={() => void handleScanRealBle()}
            onOpenP2PModal={(tab) => openP2PModal(tab ?? 'firebase')}
            onAddManualDevice={handleAddManualDevice}
            onUpdateAlias={handleUpdateAlias}
            onToggleTrustedRelay={handleToggleTrustedRelay}
            onOpenSafetyModal={(p) => setSafetyModalPeerId(p.id)}
            onSelectChat={(pid) => {
              handleSelectPeer(pid);
              setActiveTab('chat');
            }}
            onDeleteDevice={handleDeleteDevice}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            t={t}
            user={user}
            identity={identity}
            settings={settings}
            biometric={biometric}
            isOnline={isOnline}
            syncing={syncing}
            pendingSyncCount={pendingSyncCount}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onUpdateIdentity={(displayName, deviceName) => {
              const updated = { ...identity, displayName, deviceName };
              setIdentity(updated);
              busRef.current?.announce(updated);
              pushToast(t.toasts.nodeSaved, displayName, 'success');
            }}
            onLoginGoogle={async () => {
              await loginWithGoogle();
            }}
            onLoginApple={async () => {
              await loginWithApple();
            }}
            onLoginEmail={async (email, password, mode) => {
              if (mode === 'login') {
                await loginWithEmail(email, password);
              } else {
                await registerWithEmail(email, password);
                pushToast(t.toasts.verificationSent, email, 'info');
              }
            }}
            onResendVerification={async () => {
              if (!user) return;
              await resendVerificationEmail(user);
              pushToast(t.toasts.verificationSent, user.email || undefined, 'info');
            }}
            onLogout={async () => {
              await logoutFirebase();
            }}
            onSyncNow={() => handleSyncNow(false)}
            onPullCloud={handlePullCloud}
            onRotateKeys={handleRotateKeys}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onRegisterBiometric={handleRegisterBiometric}
            onSavePin={handleSavePin}
            onDisableLock={() => {
              setBiometric({ enabled: false, webAuthnRegistered: false, autoLockOnHide: false });
              setIsLocked(false);
              pushToast(t.toasts.lockDisabled, undefined, 'info');
            }}
            onToggleAutoLock={() =>
              setBiometric((prev) => ({ ...prev, autoLockOnHide: !prev.autoLockOnHide }))
            }
            onLockNow={() => setIsLocked(true)}
            onRequestNotifications={async () => {
              const perm = await requestNotificationPermission();
              setSettings((prev) => ({ ...prev, notificationsEnabled: perm === 'granted' }));
            }}
            onTestNotification={() => {
              const targetPeerId = selectedPeerId ?? undefined;
              pushToast(t.toasts.testNotificationTitle, t.toasts.testNotificationBody, 'info', {
                peerId: targetPeerId,
                tab: 'chat',
              });
              if (settings.soundEnabled) playSubtleChime('message');
              triggerSystemNotification(
                t.toasts.testNotificationTitle,
                t.toasts.testNotificationBody,
                {
                  tag: 'song-test-notification',
                  onClick: () => openChatFromNotification(targetPeerId, 'chat'),
                },
              );
            }}
          />
        )}
      </main>

      {/* Compact Mobile Bottom Navigation */}
      {!(activeTab === 'chat' && mobileShowChat) && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden h-14 bg-white dark:bg-[#111827] border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 shrink-0"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileShowChat(false);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
