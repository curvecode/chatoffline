import type {
  AppSettings,
  BiometricConfig,
  ChatMessage,
  LocalNodeIdentity,
  PeerDevice,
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

export function parseBackupJson(raw: string): BackupPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BackupPayload>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.peers) ||
      !Array.isArray(parsed.messages)
    ) {
      return null;
    }
    return parsed as BackupPayload;
  } catch {
    return null;
  }
}
