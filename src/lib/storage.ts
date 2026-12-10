import {
  SCHEMA_LIMITS,
  type AppSettings,
  type BiometricConfig,
  type ChatMessage,
  type DeviceSource,
  type LocalNodeIdentity,
  type MessageStatus,
  type MessageTransport,
  type PeerDevice,
} from '../types';

const KEYS = {
  IDENTITY: 'song_mesh_identity_v1',
  PEERS: 'song_mesh_peers_v1',
  MESSAGES: 'song_mesh_messages_v1',
  SETTINGS: 'song_mesh_settings_v1',
  BIOMETRIC: 'song_mesh_biometric_v1',
  SAMPLES_PURGED: 'song_mesh_samples_purged_v2',
} as const;

const LEGACY_SAMPLE_PEER_IDS = new Set([
  'peer_lan_iph15',
  'peer_nam_s24u',
  'peer_minh_mbp',
  'peer_thao_pix9',
  'peer_hung_watch',
]);

const LEGACY_SAMPLE_MSG_IDS = new Set([
  'msg_seed_lan_1',
  'msg_seed_lan_2',
  'msg_seed_minh_1',
  'msg_seed_hung_1',
]);

export function purgeLegacySampleDataOnce(): void {
  try {
    if (localStorage.getItem(KEYS.SAMPLES_PURGED) === '1') return;

    const rawPeers = safeRead<PeerDevice[]>(KEYS.PEERS);
    if (Array.isArray(rawPeers)) {
      const realPeers = rawPeers.filter((p) => !LEGACY_SAMPLE_PEER_IDS.has(p.id));
      safeWrite(KEYS.PEERS, realPeers);
    }

    const rawMsgs = safeRead<ChatMessage[]>(KEYS.MESSAGES);
    if (Array.isArray(rawMsgs)) {
      const realMsgs = rawMsgs.filter(
        (m) => !LEGACY_SAMPLE_MSG_IDS.has(m.id) && !LEGACY_SAMPLE_PEER_IDS.has(m.peerDeviceId),
      );
      safeWrite(KEYS.MESSAGES, realMsgs);
    }

    localStorage.setItem(KEYS.SAMPLES_PURGED, '1');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'vi',
  theme: 'system',
  offlineOnlyMode: false,
  autoSyncOnOnline: true,
  notificationsEnabled: true,
  soundEnabled: true,
  bleRadioEnabled: true,
  meshRelayEnabled: true,
  lastSyncedAt: null,
};

export const DEFAULT_BIOMETRIC: BiometricConfig = {
  enabled: false,
  webAuthnRegistered: false,
  autoLockOnHide: false,
};

function safeRead<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Local storage write failed:', err);
  }
}

export function loadIdentity(): LocalNodeIdentity | null {
  return safeRead<LocalNodeIdentity>(KEYS.IDENTITY);
}

export function saveIdentity(identity: LocalNodeIdentity): void {
  safeWrite(KEYS.IDENTITY, identity);
}

export function loadPeers(): PeerDevice[] {
  purgeLegacySampleDataOnce();
  return safeRead<PeerDevice[]>(KEYS.PEERS) ?? [];
}

export function savePeers(peers: PeerDevice[]): void {
  safeWrite(KEYS.PEERS, peers);
}

export function loadMessages(): ChatMessage[] {
  purgeLegacySampleDataOnce();
  return safeRead<ChatMessage[]>(KEYS.MESSAGES) ?? [];
}

export function saveMessages(messages: ChatMessage[]): void {
  safeWrite(KEYS.MESSAGES, messages);
}

export function loadSettings(): AppSettings {
  const saved = safeRead<Partial<AppSettings>>(KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export function saveSettings(settings: AppSettings): void {
  safeWrite(KEYS.SETTINGS, settings);
}

export function loadBiometricConfig(): BiometricConfig {
  const saved = safeRead<Partial<BiometricConfig>>(KEYS.BIOMETRIC);
  return { ...DEFAULT_BIOMETRIC, ...(saved ?? {}) };
}

export function saveBiometricConfig(config: BiometricConfig): void {
  safeWrite(KEYS.BIOMETRIC, config);
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  identity: Omit<LocalNodeIdentity, 'privateKeyJwk'>;
  peers: PeerDevice[];
  messages: ChatMessage[];
}

export function buildBackupJson(
  identity: LocalNodeIdentity,
  peers: PeerDevice[],
  messages: ChatMessage[],
): string {
  const { privateKeyJwk: _omit, ...safeIdentity } = identity;
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    identity: safeIdentity,
    peers,
    messages,
  };
  return JSON.stringify(payload, null, 2);
}


const VALID_SOURCES = new Set<DeviceSource>([
  'web-bluetooth',
  'broadcast-channel',
  'firebase-relay',
  'webrtc-p2p',
  'mesh-sim',
]);

const VALID_TRANSPORTS = new Set<MessageTransport>([
  'ble-direct',
  'ble-mesh',
  'broadcast-channel',
  'firebase-relay',
  'webrtc-p2p',
  'cloud-sync',
]);

const VALID_STATUSES = new Set<MessageStatus>([
  'queued',
  'relaying',
  'delivered',
  'synced',
  'failed',
]);

function clampStr(val: unknown, max: number, fallback = ''): string {
  return typeof val === 'string' ? val.slice(0, max) : fallback;
}

function sanitizeImportedPeer(raw: unknown): PeerDevice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = clampStr(r.id, SCHEMA_LIMITS.ID_MAX);
  if (!id || !SCHEMA_LIMITS.ID_PATTERN.test(id)) return null;
  const source: DeviceSource =
    typeof r.source === 'string' && VALID_SOURCES.has(r.source as DeviceSource)
      ? (r.source as DeviceSource)
      : 'mesh-sim';
  const rssiNum = typeof r.rssi === 'number' && Number.isFinite(r.rssi) ? Math.min(0, Math.max(-120, Math.round(r.rssi))) : -85;
  const distNum = typeof r.distanceMeters === 'number' && Number.isFinite(r.distanceMeters) ? Math.max(0, Math.min(1000, r.distanceMeters)) : 15;

  return {
    id,
    deviceAddress: clampStr(r.deviceAddress, SCHEMA_LIMITS.DEVICE_ADDRESS_MAX, '00:00:00:00:00:00'),
    deviceName: clampStr(r.deviceName, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX, 'BLE-NODE'),
    alias: clampStr(r.alias, SCHEMA_LIMITS.ALIAS_MAX),
    source,
    trustedRelay: Boolean(r.trustedRelay),
    verifiedFingerprint: Boolean(r.verifiedFingerprint),
    keyFingerprint: clampStr(r.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX),
    x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 10,
    y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 10,
    poweredOn: false,
    rssi: rssiNum,
    distanceMeters: distNum,
    connectionState: 'out-of-range',
    hopCount: 0,
    routePath: [],
    routeIds: [],
    lastSeenAt: typeof r.lastSeenAt === 'number' && Number.isFinite(r.lastSeenAt) ? Math.max(0, r.lastSeenAt) : Date.now(),
    unreadCount: 0,
    syncedToCloud: Boolean(r.syncedToCloud),
    dirtySync: Boolean(r.dirtySync),
  };
}

function sanitizeImportedMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = clampStr(r.id, SCHEMA_LIMITS.ID_MAX);
  const peerDeviceId = clampStr(r.peerDeviceId, SCHEMA_LIMITS.ID_MAX);
  if (!id || !SCHEMA_LIMITS.ID_PATTERN.test(id)) return null;
  if (!peerDeviceId || !SCHEMA_LIMITS.ID_PATTERN.test(peerDeviceId)) return null;

  const transport: MessageTransport =
    typeof r.transport === 'string' && VALID_TRANSPORTS.has(r.transport as MessageTransport)
      ? (r.transport as MessageTransport)
      : 'ble-direct';
  const status: MessageStatus =
    typeof r.status === 'string' && VALID_STATUSES.has(r.status as MessageStatus)
      ? (r.status as MessageStatus)
      : 'queued';

  const routePath = Array.isArray(r.routePath)
    ? r.routePath
        .filter((s): s is string => typeof s === 'string' && s.length > 0)
        .map((s) => s.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX))
        .slice(0, SCHEMA_LIMITS.ROUTE_PATH_MAX)
    : [];

  return {
    id,
    peerDeviceId,
    direction: r.direction === 'incoming' ? 'incoming' : 'outgoing',
    text: clampStr(r.text, SCHEMA_LIMITS.MESSAGE_TEXT_MAX),
    ciphertext: clampStr(r.ciphertext, SCHEMA_LIMITS.CIPHERTEXT_MAX),
    iv: clampStr(r.iv, SCHEMA_LIMITS.IV_MAX),
    keyFingerprint: clampStr(r.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX),
    isBroadcast: Boolean(r.isBroadcast),
    transport,
    hopCount:
      typeof r.hopCount === 'number' && Number.isFinite(r.hopCount)
        ? Math.max(0, Math.min(SCHEMA_LIMITS.MAX_HOPS, Math.round(r.hopCount)))
        : 0,
    routePath,
    status: status === 'relaying' ? 'queued' : status,
    awaitingPeerReceipt: Boolean(r.awaitingPeerReceipt),
    sentAtMs:
      typeof r.sentAtMs === 'number' && Number.isFinite(r.sentAtMs) && r.sentAtMs >= 0
        ? Math.round(r.sentAtMs)
        : Date.now(),
    senderLabel:
      typeof r.senderLabel === 'string'
        ? r.senderLabel.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX)
        : undefined,
    syncedToCloud: Boolean(r.syncedToCloud),
  };
}

export function parseBackupJson(raw: string): BackupPayload | null {
  if (typeof raw !== 'string' || raw.length > 5_000_000) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BackupPayload>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.peers) ||
      !Array.isArray(parsed.messages)
    ) {
      return null;
    }
    const peers = parsed.peers
      .slice(0, 500)
      .map(sanitizeImportedPeer)
      .filter((p): p is PeerDevice => p !== null);
    const messages = parsed.messages
      .slice(0, 2000)
      .map(sanitizeImportedMessage)
      .filter((m): m is ChatMessage => m !== null);

    return {
      version: 1,
      exportedAt: clampStr(parsed.exportedAt, 64, new Date().toISOString()),
      identity: parsed.identity as Omit<LocalNodeIdentity, 'privateKeyJwk'>,
      peers,
      messages,
    };
  } catch {
    return null;
  }
}
