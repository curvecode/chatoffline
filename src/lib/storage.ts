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
} as const;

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

export function loadPeers(): PeerDevice[] | null {
  return safeRead<PeerDevice[]>(KEYS.PEERS);
}

export function savePeers(peers: PeerDevice[]): void {
  safeWrite(KEYS.PEERS, peers);
}

export function loadMessages(): ChatMessage[] | null {
  return safeRead<ChatMessage[]>(KEYS.MESSAGES);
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
