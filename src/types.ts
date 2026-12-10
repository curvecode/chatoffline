export type Language = 'vi' | 'en' | 'ja';
export type ThemeMode = 'light' | 'dark' | 'system';
export type NavTab = 'chat' | 'mesh' | 'devices' | 'settings';
export type DeviceSource =
  | 'web-bluetooth'
  | 'broadcast-channel'
  | 'firebase-relay'
  | 'webrtc-p2p'
  | 'mesh-sim';
export type ConnectionState = 'direct' | 'mesh' | 'out-of-range';
export type MessageDirection = 'outgoing' | 'incoming';
export type MessageTransport =
  | 'ble-direct'
  | 'ble-mesh'
  | 'broadcast-channel'
  | 'firebase-relay'
  | 'webrtc-p2p'
  | 'cloud-sync';
export type MessageStatus = 'queued' | 'relaying' | 'delivered' | 'synced' | 'failed';
export type DeviceFilter = 'all' | 'direct' | 'mesh' | 'offline';

export const BROADCAST_CHANNEL_ID = 'mesh_broadcast_all';

/**
 * Verbatim schema limits synchronized with firebase-blueprint.json and firestore.rules
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  MAC_PATTERN: /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/,
  ROOM_CODE_PATTERN: /^[A-Z0-9]{6,16}$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  DEVICE_NAME_MAX: 64,
  PEER_DEVICE_NAME_MAX: 80,
  DEVICE_ADDRESS_MAX: 64,
  ALIAS_MAX: 80,
  KEY_COORD_MAX: 128,
  FINGERPRINT_MAX: 64,
  EMAIL_MAX: 254,
  PHONE_MAX: 32,
  PROVIDER_MAX: 40,
  CIPHERTEXT_MAX: 8192,
  IV_MAX: 64,
  ROUTE_PATH_MAX: 10,
  MESSAGE_TEXT_MAX: 2000,
  MAX_HOPS: 10,
} as const;

export interface LocalNodeIdentity {
  deviceId: string;
  displayName: string;
  deviceName: string;
  deviceAddress: string;
  publicKeyX: string;
  publicKeyY: string;
  privateKeyJwk?: JsonWebKey;
  keyFingerprint: string;
  localSecretB64: string;
  createdAtMs: number;
}

export interface PeerDevice {
  id: string;
  deviceAddress: string;
  deviceName: string;
  alias: string;
  source: DeviceSource;
  trustedRelay: boolean;
  verifiedFingerprint: boolean;
  keyFingerprint: string;
  /** Position on 2D proximity canvas in meters relative to local node (0, 0) */
  x: number;
  y: number;
  poweredOn: boolean;
  /** Live computed radio & routing fields */
  rssi: number;
  distanceMeters: number;
  connectionState: ConnectionState;
  hopCount: number;
  routePath: string[];
  routeIds: string[];
  lastSeenAt: number;
  unreadCount: number;
  batteryPct?: number;
  autoReplyEnabled?: boolean;
  /** Runtime Web Bluetooth GATT capabilities (never stored as fake delivery status) */
  gattConnected?: boolean;
  hasUartService?: boolean;
  discoveredServices?: string[];
  /** Optional E2EE Live Room (Firebase relay) & remote ECDH P-256 public key */
  roomId?: string;
  roomCode?: string;
  roomStatus?: 'waiting' | 'active' | 'closed';
  remoteUid?: string;
  remoteDeviceId?: string;
  publicKeyX?: string;
  publicKeyY?: string;
  /** Runtime WebRTC DataChannel state */
  webrtcState?: 'connecting' | 'open' | 'closed';
  syncedToCloud?: boolean;
  dirtySync?: boolean;
}

export interface ChatMessage {
  id: string;
  peerDeviceId: string;
  direction: MessageDirection;
  text: string;
  ciphertext: string;
  iv: string;
  keyFingerprint: string;
  isBroadcast: boolean;
  transport: MessageTransport;
  hopCount: number;
  routePath: string[];
  status: MessageStatus;
  /** True when uploaded to Firebase room waiting for the recipient device to receive & ACK */
  awaitingPeerReceipt?: boolean;
  sentAtMs: number;
  senderLabel?: string;
  syncedToCloud: boolean;
}

export interface ActivePacket {
  id: string;
  routeIds: string[];
  label: string;
  startedAt: number;
  hopDurationMs: number;
  isBroadcast: boolean;
}

export interface BiometricConfig {
  enabled: boolean;
  webAuthnRegistered: boolean;
  credentialId?: string;
  pinHash?: string;
  autoLockOnHide: boolean;
}

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  offlineOnlyMode: boolean;
  autoSyncOnOnline: boolean;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  bleRadioEnabled: boolean;
  meshRelayEnabled: boolean;
  lastSyncedAt: number | null;
}

export interface ToastItem {
  id: string;
  title: string;
  body?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  peerId?: string;
  tab?: NavTab;
}
