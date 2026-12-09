import type { LocalNodeIdentity, PeerDevice } from '../types';
import { generatePeerFingerprint, sanitizeId } from './crypto';

/** Standard Nordic UART Service (NUS) UUIDs for real BLE text messaging */
const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // Write to peripheral
const NUS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // Notifications from peripheral
/** Common HM-10 / JDY / generic BLE serial UUID */
const HM10_SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
const HM10_CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';

interface GattCharacteristicLike {
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
  startNotifications?: () => Promise<unknown>;
  addEventListener?: (type: string, listener: (event: Event) => void) => void;
  value?: DataView;
}

interface GattServiceLike {
  getCharacteristic: (uuid: string) => Promise<GattCharacteristicLike>;
}

interface GattServerLike {
  connected: boolean;
  connect: () => Promise<GattServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<GattServiceLike>;
}

interface WebBluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: GattServerLike;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithBluetooth extends Navigator {
  brave?: { isBrave?: () => Promise<boolean> };
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<WebBluetoothDeviceLike>;
    getAvailability?: () => Promise<boolean>;
    getDevices?: () => Promise<WebBluetoothDeviceLike[]>;
  };
}

export type BluetoothDiagCode =
  | 'ready'
  | 'insecure-context'
  | 'in-iframe'
  | 'no-api-ios'
  | 'no-api-firefox'
  | 'no-api-safari'
  | 'no-api-brave'
  | 'no-api-generic'
  | 'adapter-unavailable';

export interface BluetoothDiagnostic {
  supported: boolean;
  adapterAvailable: boolean | null;
  isSecureContext: boolean;
  inIframe: boolean;
  isLinux: boolean;
  isMac: boolean;
  code: BluetoothDiagCode;
}

interface LiveBleSession {
  device: WebBluetoothDeviceLike;
  writeChar: GattCharacteristicLike | null;
  gattConnected: boolean;
}

const liveSessions = new Map<string, LiveBleSession>();

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean((navigator as NavigatorWithBluetooth).bluetooth?.requestDevice)
  );
}

export async function diagnoseWebBluetooth(): Promise<BluetoothDiagnostic> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      adapterAvailable: false,
      isSecureContext: false,
      inIframe: false,
      isLinux: false,
      isMac: false,
      code: 'no-api-generic',
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isFirefox = /Firefox\//i.test(ua);
  const isSafari = /Safari\//i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua);
  const isLinux = /Linux/i.test(ua) && !/Android/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const nav = navigator as NavigatorWithBluetooth;
  let isBrave = false;
  try {
    if (nav.brave?.isBrave) {
      isBrave = await nav.brave.isBrave();
    }
  } catch {
    // Ignore
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      adapterAvailable: false,
      isSecureContext: false,
      inIframe,
      isLinux,
      isMac,
      code: 'insecure-context',
    };
  }

  if (!nav.bluetooth?.requestDevice) {
    const code: BluetoothDiagCode = isIOS
      ? 'no-api-ios'
      : isBrave
        ? 'no-api-brave'
        : isFirefox
          ? 'no-api-firefox'
          : isSafari
            ? 'no-api-safari'
            : inIframe
              ? 'in-iframe'
              : 'no-api-generic';
    return {
      supported: false,
      adapterAvailable: false,
      isSecureContext: true,
      inIframe,
      isLinux,
      isMac,
      code,
    };
  }

  let adapterAvailable: boolean | null = null;
  if (typeof nav.bluetooth.getAvailability === 'function') {
    try {
      adapterAvailable = await nav.bluetooth.getAvailability();
    } catch {
      adapterAvailable = null;
    }
  }

  if (adapterAvailable === false) {
    return {
      supported: true,
      adapterAvailable: false,
      isSecureContext: true,
      inIframe,
      isLinux,
      isMac,
      code: 'adapter-unavailable',
    };
  }

  return {
    supported: true,
    adapterAvailable,
    isSecureContext: true,
    inIframe,
    isLinux,
    isMac,
    code: inIframe ? 'in-iframe' : 'ready',
  };
}

export type BleScanResult =
  | { status: 'ok'; device: PeerDevice; gattConnected: boolean; hasUartService: boolean }
  | { status: 'cancelled' }
  | {
      status: 'error';
      errorKind:
        | 'no-api'
        | 'globally-disabled'
        | 'permission-blocked'
        | 'adapter-unavailable'
        | 'unknown';
      rawMessage: string;
    };

async function attachGattSession(
  peerId: string,
  btDevice: WebBluetoothDeviceLike,
  onDisconnect?: (peerId: string) => void,
  onIncomingText?: (peerId: string, text: string) => void,
): Promise<{ gattConnected: boolean; hasUartService: boolean }> {
  let gattConnected = false;
  let writeChar: GattCharacteristicLike | null = null;

  btDevice.addEventListener?.('gattserverdisconnected', () => {
    const existing = liveSessions.get(peerId);
    if (existing) {
      existing.gattConnected = false;
      existing.writeChar = null;
    }
    onDisconnect?.(peerId);
  });

  if (btDevice.gatt) {
    try {
      const server = btDevice.gatt.connected
        ? btDevice.gatt
        : await Promise.race([
            btDevice.gatt.connect(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
          ]);
      gattConnected = Boolean(server?.connected);

      if (gattConnected) {
        // Try Nordic UART Service first, then HM-10 serial service
        try {
          const nus = await server.getPrimaryService(NUS_SERVICE_UUID);
          writeChar = await nus.getCharacteristic(NUS_RX_CHAR_UUID);
          const txChar = await nus.getCharacteristic(NUS_TX_CHAR_UUID);
          if (txChar.startNotifications && onIncomingText) {
            await txChar.startNotifications();
            txChar.addEventListener?.('characteristicvaluechanged', (evt) => {
              const target = evt.target as GattCharacteristicLike | null;
              if (!target?.value) return;
              const decoded = new TextDecoder().decode(target.value.buffer);
              if (decoded.trim()) onIncomingText(peerId, decoded);
            });
          }
        } catch {
          try {
            const hm10 = await server.getPrimaryService(HM10_SERVICE_UUID);
            writeChar = await hm10.getCharacteristic(HM10_CHAR_UUID);
            if (writeChar.startNotifications && onIncomingText) {
              await writeChar.startNotifications();
              writeChar.addEventListener?.('characteristicvaluechanged', (evt) => {
                const target = evt.target as GattCharacteristicLike | null;
                if (!target?.value) return;
                const decoded = new TextDecoder().decode(target.value.buffer);
                if (decoded.trim()) onIncomingText(peerId, decoded);
              });
            }
          } catch {
            // Peripheral does not expose UART chat service — still paired & tracked by unique ID
          }
        }
      }
    } catch {
      // Many consumer BLE peripherals reject browser GATT connections but remain discovered
    }
  }

  liveSessions.set(peerId, { device: btDevice, writeChar, gattConnected });
  return { gattConnected, hasUartService: writeChar !== null };
}

function buildPeerFromBluetoothDevice(
  btDevice: WebBluetoothDeviceLike,
  connected: boolean,
  existingIndex = 0,
): PeerDevice {
  const uniqueRawId = btDevice.id || `ble_${Date.now()}`;
  const safeId = sanitizeId(`ble_${uniqueRawId}`, 'ble');
  const displayAddr = uniqueRawId.length > 36 ? `${uniqueRawId.slice(0, 34)}..` : uniqueRawId;
  const rawName = (btDevice.name?.trim() || `BLE-${safeId.slice(-6).toUpperCase()}`).slice(0, 80);

  const angle = (existingIndex * 1.45 + Math.random() * 0.6) % (Math.PI * 2);
  const radius = connected ? 7 + Math.random() * 6 : 12 + Math.random() * 8;

  return {
    id: safeId,
    deviceAddress: displayAddr,
    deviceName: rawName,
    alias: '',
    source: 'web-bluetooth',
    trustedRelay: true,
    verifiedFingerprint: false,
    keyFingerprint: generatePeerFingerprint(uniqueRawId),
    x: Number((Math.cos(angle) * radius).toFixed(1)),
    y: Number((Math.sin(angle) * radius).toFixed(1)),
    poweredOn: true,
    rssi: connected ? -54 : -64,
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
}

export async function scanRealBluetoothDevice(callbacks?: {
  onDisconnect?: (peerId: string) => void;
  onIncomingText?: (peerId: string, text: string) => void;
}): Promise<BleScanResult> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth?.requestDevice) {
    return {
      status: 'error',
      errorKind: 'no-api',
      rawMessage: 'navigator.bluetooth is undefined',
    };
  }

  try {
    const btDevice = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        'battery_service',
        'device_information',
        NUS_SERVICE_UUID,
        HM10_SERVICE_UUID,
      ],
    });

    const peer = buildPeerFromBluetoothDevice(btDevice, false, liveSessions.size);
    const { gattConnected, hasUartService } = await attachGattSession(
      peer.id,
      btDevice,
      callbacks?.onDisconnect,
      callbacks?.onIncomingText,
    );

    if (gattConnected) {
      peer.rssi = -52;
    }

    return { status: 'ok', device: peer, gattConnected, hasUartService };
  } catch (err) {
    const name = err instanceof Error ? err.name : 'Error';
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();

    if (lower.includes('globally disabled')) {
      return {
        status: 'error',
        errorKind: 'globally-disabled',
        rawMessage: `${name}: ${message}`,
      };
    }

    if (
      name === 'NotFoundError' &&
      (lower.includes('cancel') || lower.includes('user cancelled') || lower.includes('no device'))
    ) {
      return { status: 'cancelled' };
    }

    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }

    if (
      name === 'SecurityError' ||
      lower.includes('permissions policy') ||
      lower.includes('disallowed') ||
      lower.includes('permission')
    ) {
      return {
        status: 'error',
        errorKind: 'permission-blocked',
        rawMessage: `${name}: ${message}`,
      };
    }

    if (
      name === 'NotSupportedError' ||
      lower.includes('adapter') ||
      lower.includes('powered off') ||
      lower.includes('unavailable')
    ) {
      return {
        status: 'error',
        errorKind: 'adapter-unavailable',
        rawMessage: `${name}: ${message}`,
      };
    }

    return {
      status: 'error',
      errorKind: 'unknown',
      rawMessage: `${name}: ${message}`,
    };
  }
}

/** Restores previously authorized real BLE devices when browser supports bluetooth.getDevices() */
export async function getPreviouslyPairedBluetoothDevices(callbacks?: {
  onDisconnect?: (peerId: string) => void;
  onIncomingText?: (peerId: string, text: string) => void;
}): Promise<PeerDevice[]> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth?.getDevices) return [];
  try {
    const devices = await nav.bluetooth.getDevices();
    const peers: PeerDevice[] = [];
    for (let i = 0; i < devices.length; i++) {
      const bt = devices[i];
      const peer = buildPeerFromBluetoothDevice(bt, Boolean(bt.gatt?.connected), i);
      bt.addEventListener?.('gattserverdisconnected', () => {
        callbacks?.onDisconnect?.(peer.id);
      });
      liveSessions.set(peer.id, {
        device: bt,
        writeChar: null,
        gattConnected: Boolean(bt.gatt?.connected),
      });
      peers.push(peer);
    }
    return peers;
  } catch {
    return [];
  }
}

/** Sends a UTF-8 packet chunked to BLE 20-byte MTU if the paired real BLE device exposes UART GATT */
export async function sendViaRealBleGatt(peerId: string, payload: string): Promise<boolean> {
  const session = liveSessions.get(peerId);
  if (!session?.writeChar) return false;
  try {
    const bytes = new TextEncoder().encode(payload);
    const MTU = 20;
    for (let offset = 0; offset < bytes.length; offset += MTU) {
      const chunk = bytes.slice(offset, offset + MTU);
      if (session.writeChar.writeValueWithoutResponse) {
        await session.writeChar.writeValueWithoutResponse(chunk);
      } else if (session.writeChar.writeValueWithResponse) {
        await session.writeChar.writeValueWithResponse(chunk);
      } else if (session.writeChar.writeValue) {
        await session.writeChar.writeValue(chunk);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function disconnectRealBleDevice(peerId: string): void {
  const session = liveSessions.get(peerId);
  if (session?.device.gatt?.connected) {
    try {
      session.device.gatt.disconnect();
    } catch {
      // Ignore
    }
  }
  liveSessions.delete(peerId);
}

// ── Real Multi-Tab Offline P2P Mesh via BroadcastChannel ─────────────────────

const CHANNEL_NAME = 'song_ble_mesh_bus_v1';

export type MeshBusPacket =
  | {
      type: 'HELLO';
      fromId: string;
      deviceName: string;
      displayName: string;
      deviceAddress: string;
      keyFingerprint: string;
      sentAt: number;
    }
  | {
      type: 'MSG';
      messageId: string;
      fromId: string;
      fromName: string;
      toId: string;
      isBroadcast: boolean;
      ciphertext: string;
      iv: string;
      busText: string;
      keyFingerprint: string;
      routePath: string[];
      sentAt: number;
    };

export class MeshBroadcastBus {
  private channel: BroadcastChannel | null = null;
  private onPacket: (packet: MeshBusPacket) => void;
  private localId: string;

  constructor(localId: string, onPacket: (packet: MeshBusPacket) => void) {
    this.localId = localId;
    this.onPacket = onPacket;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (event: MessageEvent<MeshBusPacket>) => {
        const data = event.data;
        if (!data || typeof data !== 'object' || data.fromId === this.localId) return;
        this.onPacket(data);
      };
    }
  }

  announce(identity: LocalNodeIdentity) {
    if (!this.channel) return;
    const packet: MeshBusPacket = {
      type: 'HELLO',
      fromId: identity.deviceId,
      deviceName: identity.deviceName,
      displayName: identity.displayName,
      deviceAddress: identity.deviceAddress,
      keyFingerprint: identity.keyFingerprint,
      sentAt: Date.now(),
    };
    this.channel.postMessage(packet);
  }

  sendMessage(packet: Omit<Extract<MeshBusPacket, { type: 'MSG' }>, 'type'>) {
    if (!this.channel) return;
    this.channel.postMessage({ type: 'MSG', ...packet });
  }

  close() {
    this.channel?.close();
    this.channel = null;
  }
}
