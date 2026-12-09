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
import {
  SIMULATED_REPLIES_EN,
  SIMULATED_REPLIES_JA,
  SIMULATED_REPLIES_VI,
  computeMeshTopology,
  createInitialSandboxPeers,
  getPeerDisplayName,
} from './lib/meshRouting';
import { MeshBroadcastBus, scanRealBluetoothDevice } from './lib/bluetooth';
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
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { MeshRadarView } from './components/MeshRadarView';
import { DevicesView } from './components/DevicesView';
import { SettingsView } from './components/SettingsView';
import { SafetyCodeModal } from './components/SafetyCodeModal';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { ToastStack } from './components/ToastStack';

const FALLBACK_NODE_NAMES = [
  'Khánh (iPad)',
  'Vy (iPhone 14)',
  'Đức (Laptop)',
  'My (Galaxy A55)',
  'Tuấn (OnePlus)',
  'Hà (Pixel 8)',
];

async function createSeedMessages(identity: LocalNodeIdentity): Promise<ChatMessage[]> {
  const now = Date.now();
  const specs: Array<{
    id: string;
    peerDeviceId: string;
    direction: 'outgoing' | 'incoming';
    text: string;
    transport: ChatMessage['transport'];
    hopCount: number;
    routePath: string[];
    status: ChatMessage['status'];
    offsetMs: number;
  }> = [
    {
      id: 'msg_seed_lan_1',
      peerDeviceId: 'peer_lan_iph15',
      direction: 'incoming',
      text: 'Chào bạn! Máy mình đã bắt sóng BLE trực tiếp, đang giữ chế độ cầu nối Mesh cho cả nhóm.',
      transport: 'ble-direct',
      hopCount: 1,
      routePath: ['Lan (iPhone 15)', 'Bạn'],
      status: 'delivered',
      offsetMs: 420_000,
    },
    {
      id: 'msg_seed_lan_2',
      peerDeviceId: 'peer_lan_iph15',
      direction: 'outgoing',
      text: 'Tuyệt vời, ở khu này không có Wi-Fi nên mình dùng Sóng nhắn qua Bluetooth luôn.',
      transport: 'ble-direct',
      hopCount: 1,
      routePath: ['Bạn', 'Lan (iPhone 15)'],
      status: 'delivered',
      offsetMs: 360_000,
    },
    {
      id: 'msg_seed_minh_1',
      peerDeviceId: 'peer_minh_mbp',
      direction: 'incoming',
      text: 'Mình ở phòng bên cách hơn 40m nhưng tin vẫn chuyển tiếp mượt qua máy của Lan (2 chặng)!',
      transport: 'ble-mesh',
      hopCount: 2,
      routePath: ['Minh (MacBook)', 'Lan (iPhone 15)', 'Bạn'],
      status: 'delivered',
      offsetMs: 120_000,
    },
    {
      id: 'msg_seed_hung_1',
      peerDeviceId: 'peer_hung_watch',
      direction: 'outgoing',
      text: 'Khi nào xuống tầng 2 thì nhắn mình nhé — tin này đã tự lưu ngoại tuyến.',
      transport: 'ble-direct',
      hopCount: 0,
      routePath: [],
      status: 'queued',
      offsetMs: 90_000,
    },
  ];

  const out: ChatMessage[] = [];
  for (const s of specs) {
    const enc = await encryptAesGcm(s.text, identity.localSecretB64);
    out.push({
      id: s.id,
      peerDeviceId: s.peerDeviceId,
      direction: s.direction,
      text: s.text,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      keyFingerprint: identity.keyFingerprint,
      isBroadcast: false,
      transport: s.transport,
      hopCount: s.hopCount,
      routePath: s.routePath,
      status: s.status,
      sentAtMs: now - s.offsetMs,
      syncedToCloud: false,
    });
  }
  return out;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [biometric, setBiometric] = useState<BiometricConfig>(() => loadBiometricConfig());
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const cfg = loadBiometricConfig();
    return Boolean(cfg.enabled && (cfg.webAuthnRegistered || cfg.pinHash));
  });

  const [identity, setIdentity] = useState<LocalNodeIdentity | null>(() => loadIdentity());
  const [rawPeers, setRawPeers] = useState<PeerDevice[]>(() => loadPeers() ?? createInitialSandboxPeers());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages() ?? []);
  const [booted, setBooted] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('chat');
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>('peer_minh_mbp');
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [meshFocusPeerId, setMeshFocusPeerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('all');
  const [safetyModalPeerId, setSafetyModalPeerId] = useState<string | null>(null);

  const [activePackets, setActivePackets] = useState<ActivePacket[]>([]);
  const [scanningBle, setScanningBle] = useState(false);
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
  const replyCounterRef = useRef(0);
  const prevReachableRef = useRef<Map<string, boolean>>(new Map());
  const syncingRef = useRef(false);

  const t = TRANSLATIONS[settings.language];
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);

  const pushToast = useCallback(
    (title: string, body?: string, tone: ToastItem['tone'] = 'info') => {
      const id = makeUniqueId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, body, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Boot ECDH P-256 identity & encrypted initial sample history on first visit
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

      const storedMsgs = loadMessages();
      if (storedMsgs === null) {
        const seeded = await createSeedMessages(currentIdentity);
        if (!active) return;
        setMessages(seeded);
        saveMessages(seeded);
      }
      setBooted(true);
    }
    void init();
    return () => {
      active = false;
    };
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
    (targetPeerIds?: string[]) => {
      if (!settings.bleRadioEnabled) return;
      const peerMap = new Map(peers.map((p) => [p.id, p]));
      const toFlush = messages.filter((m) => {
        if (m.status !== 'queued' || m.isBroadcast) return false;
        if (targetPeerIds && !targetPeerIds.includes(m.peerDeviceId)) return false;
        const p = peerMap.get(m.peerDeviceId);
        return Boolean(p && p.connectionState !== 'out-of-range');
      });

      if (toFlush.length === 0) return;

      for (const msg of toFlush) {
        const peer = peerMap.get(msg.peerDeviceId);
        if (!peer) continue;
        const hopMs = 340;
        const totalDelay = Math.max(280, peer.hopCount * hopMs);
        spawnPacketAnimation(peer.routeIds, msg.text.slice(0, 16), false, hopMs);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? {
                  ...m,
                  status: 'relaying',
                  transport: peer.source === 'broadcast-channel'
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
        }

        setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, status: 'delivered' } : m)),
          );
        }, totalDelay);
      }

      pushToast(t.toasts.queueFlushed, `${toFlush.length}`, 'success');
      if (settings.soundEnabled) playSubtleChime('connect');
    },
    [peers, messages, settings.bleRadioEnabled, settings.soundEnabled, identity, spawnPacketAnimation, pushToast, t.toasts.queueFlushed],
  );

  // Detect peers transitioning from out-of-range -> reachable and auto-flush queued history
  useEffect(() => {
    if (!booted) return;
    const newlyReachable: string[] = [];
    for (const p of peers) {
      const reachable = p.connectionState !== 'out-of-range';
      const wasReachable = prevReachableRef.current.get(p.id);
      if (wasReachable === false && reachable) {
        newlyReachable.push(p.id);
      }
      prevReachableRef.current.set(p.id, reachable);
    }
    if (newlyReachable.length > 0) {
      flushQueuedForPeers(newlyReachable);
    }
  }, [peers, booted, flushQueuedForPeers]);

  // Multi-tab real offline P2P mesh via BroadcastChannel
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
          pushToast(t.toasts.newPeerTab, `${packet.displayName} (${packet.deviceAddress})`, 'info');
          if (settings.soundEnabled) playSubtleChime('connect');
          // Reply back so the new tab also discovers us immediately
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
              autoReplyEnabled: false,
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
        if (!packet.isBroadcast && selectedPeerId !== senderId) {
          setRawPeers((prev) =>
            prev.map((p) => (p.id === senderId ? { ...p, unreadCount: p.unreadCount + 1 } : p)),
          );
        }
        pushToast(`${t.toasts.newMessage} · ${packet.fromName}`, packet.busText, 'info');
        if (settings.soundEnabled) playSubtleChime('message');
        if (settings.notificationsEnabled && document.visibilityState === 'hidden') {
          triggerSystemNotification(`Sóng · ${packet.fromName}`, packet.busText);
        }
      }
    });

    busRef.current = bus;
    bus.announce(identity);
    return () => {
      bus.close();
      busRef.current = null;
    };
  }, [identity?.deviceId, booted]);

  // Cloud sync counters
  const pendingSyncCount = useMemo(() => {
    const dirtyPeers = rawPeers.filter((p) => p.dirtySync || !p.syncedToCloud).length;
    const dirtyMsgs = messages.filter((m) => !m.syncedToCloud && m.status !== 'queued').length;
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
          pushToast(
            t.toasts.syncComplete,
            `${devSet.size} · ${msgSet.size}`,
            'success',
          );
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
                source: d.source || 'mesh-sim',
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

    const encrypted = await encryptAesGcm(cleanText, identity.localSecretB64);
    const msgId = makeUniqueId('msg');
    const now = Date.now();

    if (selectedPeerId === BROADCAST_CHANNEL_ID) {
      const reachablePeers = peers.filter((p) => p.connectionState !== 'out-of-range');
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
        status: settings.bleRadioEnabled && reachablePeers.length > 0 ? 'delivered' : 'queued',
        sentAtMs: now,
        syncedToCloud: false,
      };
      setMessages((prev) => [...prev, broadcastMsg]);

      for (const rp of reachablePeers) {
        spawnPacketAnimation(rp.routeIds, cleanText.slice(0, 12), true, 320);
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

      pushToast(t.toasts.broadcastSent, `${reachablePeers.length}/${peers.length}`, 'success');
      return;
    }

    const peer = peers.find((p) => p.id === selectedPeerId);
    if (!peer) return;

    const isReachable = settings.bleRadioEnabled && peer.connectionState !== 'out-of-range';
    const transport: ChatMessage['transport'] =
      peer.source === 'broadcast-channel'
        ? 'broadcast-channel'
        : peer.connectionState === 'mesh'
          ? 'ble-mesh'
          : 'ble-direct';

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
      status: !isReachable ? 'queued' : peer.hopCount > 1 ? 'relaying' : 'delivered',
      sentAtMs: now,
      syncedToCloud: false,
    };

    setMessages((prev) => [...prev, newMsg]);

    if (!isReachable) {
      pushToast(t.toasts.msgQueued, getPeerDisplayName(peer), 'warning');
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
    }

    if (peer.hopCount > 1) {
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'delivered' } : m)),
        );
      }, peer.hopCount * hopMs);
    }

    // Optional realistic simulated mesh echo reply for sandbox peers
    if (peer.source === 'mesh-sim' && peer.autoReplyEnabled) {
      const pool =
        settings.language === 'en'
          ? SIMULATED_REPLIES_EN
          : settings.language === 'ja'
            ? SIMULATED_REPLIES_JA
            : SIMULATED_REPLIES_VI;
      const replyText = pool[replyCounterRef.current % pool.length];
      replyCounterRef.current += 1;
      const reverseIds = [...peer.routeIds].reverse();
      const reversePath = [...peer.routePath].reverse();
      const replyDelay = Math.max(900, peer.hopCount * hopMs + 700);

      setTimeout(() => {
        spawnPacketAnimation(reverseIds, replyText.slice(0, 12), false, hopMs);
        void encryptAesGcm(replyText, identity.localSecretB64).then((encReply) => {
          setTimeout(() => {
            const replyMsg: ChatMessage = {
              id: makeUniqueId('msg'),
              peerDeviceId: peer.id,
              direction: 'incoming',
              text: replyText,
              ciphertext: encReply.ciphertext,
              iv: encReply.iv,
              keyFingerprint: peer.keyFingerprint,
              isBroadcast: false,
              transport: peer.hopCount > 1 ? 'ble-mesh' : 'ble-direct',
              hopCount: peer.hopCount,
              routePath: reversePath,
              status: 'delivered',
              sentAtMs: Date.now(),
              senderLabel: getPeerDisplayName(peer),
              syncedToCloud: false,
            };
            setMessages((prev) => [...prev, replyMsg]);
            if (settings.soundEnabled) playSubtleChime('message');
            if (settings.notificationsEnabled && document.visibilityState === 'hidden') {
              triggerSystemNotification(`Sóng · ${getPeerDisplayName(peer)}`, replyText);
            }
          }, peer.hopCount * hopMs);
        });
      }, replyDelay);
    }
  };

  const handleScanRealBle = async () => {
    setScanningBle(true);
    const res = await scanRealBluetoothDevice();
    setScanningBle(false);

    if (res.status === 'ok') {
      const scanned = res.device;
      setRawPeers((prev) => {
        const exists = prev.find((p) => p.id === scanned.id);
        if (exists) {
          return prev.map((p) =>
            p.id === scanned.id
              ? { ...p, poweredOn: true, rssi: scanned.rssi, lastSeenAt: Date.now(), dirtySync: true }
              : p,
          );
        }
        return [scanned, ...prev];
      });
      setSelectedPeerId(scanned.id);
      pushToast(t.mesh.bleScanSuccess, `${scanned.deviceName} · ${scanned.deviceAddress}`, 'success');
      if (settings.soundEnabled) playSubtleChime('connect');
    } else if (res.status === 'cancelled') {
      pushToast(t.mesh.bleScanCancelled, undefined, 'info');
    } else {
      pushToast(t.mesh.bleNotSupported, undefined, 'warning');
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

  const handleToggleAutoReply = (peerId: string) => {
    setRawPeers((prev) =>
      prev.map((p) => (p.id === peerId ? { ...p, autoReplyEnabled: !p.autoReplyEnabled } : p)),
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

  const handleAddVirtualNode = () => {
    const mac = generateRandomMac();
    const suffix = mac.replace(/:/g, '').slice(-4);
    const label = FALLBACK_NODE_NAMES[rawPeers.length % FALLBACK_NODE_NAMES.length];
    const angle = (rawPeers.length * 1.15) % (Math.PI * 2);
    const radius = 20 + (rawPeers.length % 3) * 14;
    const node: PeerDevice = {
      id: makeUniqueId('peer'),
      deviceAddress: mac,
      deviceName: `BLE-NODE-${suffix}`,
      alias: label,
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: false,
      keyFingerprint: generatePeerFingerprint(mac),
      x: Number((Math.cos(angle) * radius).toFixed(1)),
      y: Number((Math.sin(angle) * radius).toFixed(1)),
      poweredOn: true,
      rssi: -76,
      distanceMeters: radius,
      connectionState: 'direct',
      hopCount: 1,
      routePath: [],
      routeIds: [],
      lastSeenAt: Date.now(),
      unreadCount: 0,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    };
    setRawPeers((prev) => [...prev, node]);
    setMeshFocusPeerId(node.id);
    pushToast(t.toasts.deviceAdded, `${label} · ${mac}`, 'success');
  };

  const handleAddManualDevice = (deviceName: string, alias: string, macAddress: string) => {
    const mac = macAddress || generateRandomMac();
    const angle = Math.random() * Math.PI * 2;
    const radius = 14 + Math.random() * 10;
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
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    };
    setRawPeers((prev) => [node, ...prev]);
    pushToast(t.toasts.deviceAdded, alias || deviceName, 'success');
  };

  const handleDeleteDevice = (peerId: string) => {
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
    const defaults = createInitialSandboxPeers();
    const defaultPos = new Map(defaults.map((d) => [d.id, { x: d.x, y: d.y }]));
    setRawPeers((prev) =>
      prev.map((p, idx) => {
        const dp = defaultPos.get(p.id);
        if (dp) return { ...p, x: dp.x, y: dp.y, poweredOn: true };
        const angle = (idx * 1.1) % (Math.PI * 2);
        return {
          ...p,
          x: Number((Math.cos(angle) * 22).toFixed(1)),
          y: Number((Math.sin(angle) * 22).toFixed(1)),
          poweredOn: true,
        };
      }),
    );
  };

  const handleSendPing = () => {
    const reachable = peers.filter((p) => p.connectionState !== 'out-of-range');
    for (const rp of reachable) {
      spawnPacketAnimation(rp.routeIds, 'PING', true, 300);
    }
    if (settings.soundEnabled) playSubtleChime('sync');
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
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <SafetyCodeModal
        peer={safetyPeer}
        identity={identity}
        t={t}
        onClose={() => setSafetyModalPeerId(null)}
        onToggleVerified={handleToggleVerified}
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
            onSendMessage={(text) => void handleSendMessage(text)}
            onUpdateAlias={handleUpdateAlias}
            onOpenSafetyModal={(p) => setSafetyModalPeerId(p.id)}
            onTogglePeerPower={handleTogglePeerPower}
            onToggleTrustedRelay={handleToggleTrustedRelay}
            onToggleAutoReply={handleToggleAutoReply}
            onFlushQueue={(pid) => flushQueuedForPeers(pid ? [pid] : undefined)}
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
            onAddVirtualNode={handleAddVirtualNode}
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
            onScanRealBle={() => void handleScanRealBle()}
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
              pushToast(t.toasts.testNotificationTitle, t.toasts.testNotificationBody, 'info');
              if (settings.soundEnabled) playSubtleChime('message');
              triggerSystemNotification(
                t.toasts.testNotificationTitle,
                t.toasts.testNotificationBody,
              );
            }}
          />
        )}
      </main>

      {/* Compact Mobile Bottom Navigation (56px, hidden when inside active chat thread to maximize compose space) */}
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
