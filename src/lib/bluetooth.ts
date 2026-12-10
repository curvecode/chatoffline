import type { LocalNodeIdentity, PeerDevice } from '../types';
import { generatePeerFingerprint, sanitizeId } from './crypto';

/** Standard BLE UART / serial chat GATT service profiles */
const UART_PROFILES = [
  {
    name: 'Nordic UART (NUS)',
    service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    writeChar: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    notifyChar: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  },
  {
    name: 'HM-10 / JDY Serial',
    service: '0000ffe0-0000-1000-8000-00805f9b34fb',
    writeChar: '0000ffe1-0000-1000-8000-00805f9b34fb',
    notifyChar: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Generic FFF0 Serial',
    service: '0000fff0-0000-1000-8000-00805f9b34fb',
    writeChar: '0000fff2-0000-1000-8000-00805f9b34fb',
    notifyChar: '0000fff1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Microchip Transparent UART',
    service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    writeChar: '49535343-8841-43f4-a8d4-ecbe34729bb3',
    notifyChar: '49535343-1e4d-4bd9-ba61-23c647249616',
  },
] as const;

interface GattCharacteristicLike {
  uuid?: string;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
  startNotifications?: () => Promise<unknown>;
  addEventListener?: (type: string, listener: (event: Event) => void) => void;
  value?: DataView;
}

interface GattServiceLike {
  uuid?: string;
  getCharacteristic: (uuid: string) => Promise<GattCharacteristicLike>;
}

interface GattServerLike {
  connected: boolean;
  connect: () => Promise<GattServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<GattServiceLike>;
  getPrimaryServices?: () => Promise<GattServiceLike[]>;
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

export interface BleGattCallbacks {
  onDisconnect?: (peerId: string) => void;
  onIncomingText?: (peerId: string, text: string) => void;
}

interface LiveBleSession {
  device: WebBluetoothDeviceLike;
  writeChar: GattCharacteristicLike | null;
  gattConnected: boolean;
  discoveredServices: string[];
  uartProfileName: string | null;
  rxBuffer: string;
  disconnectBound: boolean;
}

const liveSessions = new Map<string, LiveBleSession>();

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean((navigator as NavigatorWithBluetooth).bluetooth?.requestDevice)
  );
}

export function getBleSessionStatus(peerId: string): {
  hasSession: boolean;
  gattConnected: boolean;
  hasUartService: boolean;
  discoveredServices: string[];
  uartProfileName: string | null;
} {
  const s = liveSessions.get(peerId);
  if (!s) {
    return {
      hasSession: false,
      gattConnected: false,
      hasUartService: false,
      discoveredServices: [],
      uartProfileName: null,
    };
  }
  const connected = Boolean(s.device.gatt?.connected && s.gattConnected);
  return {
    hasSession: true,
    gattConnected: connected,
    hasUartService: connected && s.writeChar !== null,
    discoveredServices: s.discoveredServices,
    uartProfileName: s.uartProfileName,
  };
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
  | {
      status: 'ok';
      device: PeerDevice;
      gattConnected: boolean;
      hasUartService: boolean;
      discoveredServices: string[];
    }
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
  callbacks?: BleGattCallbacks,
): Promise<{
  gattConnected: boolean;
  hasUartService: boolean;
  discoveredServices: string[];
  uartProfileName: string | null;
}> {
  const prev = liveSessions.get(peerId);
  let gattConnected = false;
  let writeChar: GattCharacteristicLike | null = null;
  let uartProfileName: string | null = null;
  const discoveredSet = new Set<string>();

  const session: LiveBleSession = prev ?? {
    device: btDevice,
    writeChar: null,
    gattConnected: false,
    discoveredServices: [],
    uartProfileName: null,
    rxBuffer: '',
    disconnectBound: false,
  };
  session.device = btDevice;

  if (!session.disconnectBound) {
    session.disconnectBound = true;
    btDevice.addEventListener?.('gattserverdisconnected', () => {
      const current = liveSessions.get(peerId);
      if (current) {
        current.gattConnected = false;
        current.writeChar = null;
        current.uartProfileName = null;
      }
      callbacks?.onDisconnect?.(peerId);
    });
  }

  if (btDevice.gatt) {
    try {
      const server = btDevice.gatt.connected
        ? btDevice.gatt
        : await Promise.race([
            btDevice.gatt.connect(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
          ]);
      gattConnected = Boolean(server?.connected);

      if (gattConnected) {
        // List any exposed primary services for transparent debugging in the info drawer
        if (typeof server.getPrimaryServices === 'function') {
          try {
            const list = await server.getPrimaryServices();
            for (const svc of list) {
              if (svc.uuid) discoveredSet.add(svc.uuid.toLowerCase());
            }
          } catch {
            // Some browsers only allow querying explicitly requested optionalServices
          }
        }

        // Probe known writable BLE UART profiles
        for (const profile of UART_PROFILES) {
          try {
            const svc = await server.getPrimaryService(profile.service);
            discoveredSet.add(profile.service);
            const wChar = await svc.getCharacteristic(profile.writeChar);
            writeChar = wChar;
            uartProfileName = profile.name;

            try {
              const nChar =
                profile.notifyChar === profile.writeChar
                  ? wChar
                  : await svc.getCharacteristic(profile.notifyChar);
              if (nChar.startNotifications && callbacks?.onIncomingText) {
                await nChar.startNotifications();
                const decoder = new TextDecoder();
                nChar.addEventListener?.('characteristicvaluechanged', (evt) => {
                  const target = evt.target as GattCharacteristicLike | null;
                  if (!target?.value) return;
                  const chunk = decoder.decode(
                    new Uint8Array(
                      target.value.buffer,
                      target.value.byteOffset,
                      target.value.byteLength,
                    ),
                    { stream: true },
                  );
                  session.rxBuffer += chunk;
                  if (session.rxBuffer.includes('\n')) {
                    const lines = session.rxBuffer.split('\n');
                    session.rxBuffer = lines.pop() ?? '';
                    for (const line of lines) {
                      const trimmed = line.trim();
                      if (trimmed) callbacks.onIncomingText?.(peerId, trimmed);
                    }
                  } else if (session.rxBuffer.length > 0 && chunk.length < 20) {
                    const msg = session.rxBuffer.trim();
                    session.rxBuffer = '';
                    if (msg) callbacks.onIncomingText?.(peerId, msg);
                  }
                });
              }
            } catch {
              // Write-only UART still usable
            }
            break;
          } catch {
            // Try next profile
          }
        }
      }
    } catch {
      // Peripheral rejected GATT or timed out
    }
  }

  const discoveredServices = Array.from(discoveredSet);
  session.gattConnected = gattConnected;
  session.writeChar = writeChar;
  session.discoveredServices = discoveredServices;
  session.uartProfileName = uartProfileName;
  liveSessions.set(peerId, session);

  return {
    gattConnected,
    hasUartService: writeChar !== null,
    discoveredServices,
    uartProfileName,
  };
}

function buildPeerFromBluetoothDevice(
  btDevice: WebBluetoothDeviceLike,
  gattConnected: boolean,
  hasUartService: boolean,
  discoveredServices: string[],
  existingIndex = 0,
): PeerDevice {
  const uniqueRawId = btDevice.id || `ble_${Date.now()}`;
  const safeId = sanitizeId(`ble_${uniqueRawId}`, 'ble');
  const displayAddr = uniqueRawId.length > 36 ? `${uniqueRawId.slice(0, 34)}..` : uniqueRawId;
  const rawName = (btDevice.name?.trim() || `BLE-${safeId.slice(-6).toUpperCase()}`).slice(0, 80);

  const angle = (existingIndex * 1.45 + Math.random() * 0.6) % (Math.PI * 2);
  const radius = hasUartService ? 9 : gattConnected ? 13 : 16;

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
    rssi: hasUartService ? -54 : -64,
    distanceMeters: radius,
    connectionState: 'direct',
    hopCount: 1,
    routePath: [],
    routeIds: [],
    lastSeenAt: Date.now(),
    unreadCount: 0,
    gattConnected,
    hasUartService,
    discoveredServices,
    syncedToCloud: false,
    dirtySync: true,
  };
}

export async function scanRealBluetoothDevice(
  callbacks?: BleGattCallbacks,
): Promise<BleScanResult> {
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
        ...UART_PROFILES.map((p) => p.service),
      ],
    });

    const tempPeer = buildPeerFromBluetoothDevice(btDevice, false, false, [], liveSessions.size);
    const { gattConnected, hasUartService, discoveredServices } = await attachGattSession(
      tempPeer.id,
      btDevice,
      callbacks,
    );

    tempPeer.gattConnected = gattConnected;
    tempPeer.hasUartService = hasUartService;
    tempPeer.discoveredServices = discoveredServices;
    tempPeer.rssi = hasUartService ? -52 : gattConnected ? -60 : -68;

    return {
      status: 'ok',
      device: tempPeer,
      gattConnected,
      hasUartService,
      discoveredServices,
    };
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

export async function reconnectRealBleDevice(
  peerId: string,
  callbacks?: BleGattCallbacks,
): Promise<{
  ok: boolean;
  gattConnected: boolean;
  hasUartService: boolean;
  discoveredServices: string[];
}> {
  const session = liveSessions.get(peerId);
  if (!session) {
    return { ok: false, gattConnected: false, hasUartService: false, discoveredServices: [] };
  }
  const result = await attachGattSession(peerId, session.device, callbacks);
  return {
    ok: result.gattConnected,
    gattConnected: result.gattConnected,
    hasUartService: result.hasUartService,
    discoveredServices: result.discoveredServices,
  };
}

/** Restores previously authorized real BLE devices when browser supports bluetooth.getDevices() */
export async function getPreviouslyPairedBluetoothDevices(
  callbacks?: BleGattCallbacks,
): Promise<PeerDevice[]> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth?.getDevices) return [];
  try {
    const devices = await nav.bluetooth.getDevices();
    const peers: PeerDevice[] = [];
    for (let i = 0; i < devices.length; i++) {
      const bt = devices[i];
      const peer = buildPeerFromBluetoothDevice(bt, Boolean(bt.gatt?.connected), false, [], i);
      bt.addEventListener?.('gattserverdisconnected', () => {
        callbacks?.onDisconnect?.(peer.id);
      });
      liveSessions.set(peer.id, {
        device: bt,
        writeChar: null,
        gattConnected: Boolean(bt.gatt?.connected),
        discoveredServices: [],
        uartProfileName: null,
        rxBuffer: '',
        disconnectBound: true,
      });
      peers.push(peer);
    }
    return peers;
  } catch {
    return [];
  }
}

export type BleWriteResult =
  | { ok: true }
  | { ok: false; reason: 'no-session' | 'no-uart-service' | 'write-failed'; detail?: string };

/** Sends a UTF-8 packet chunked to BLE 20-byte MTU over an active GATT UART characteristic */
export async function sendViaRealBleGatt(
  peerId: string,
  payload: string,
  callbacks?: BleGattCallbacks,
): Promise<BleWriteResult> {
  let session = liveSessions.get(peerId);
  if (!session) {
    return { ok: false, reason: 'no-session' };
  }

  // Try reconnecting once if GATT dropped
  if (!session.device.gatt?.connected) {
    await attachGattSession(peerId, session.device, callbacks);
    session = liveSessions.get(peerId);
  }

  if (!session?.writeChar) {
    return { ok: false, reason: 'no-uart-service' };
  }

  try {
    const bytes = new TextEncoder().encode(payload.endsWith('\n') ? payload : `${payload}\n`);
    const MTU = 20;
    for (let offset = 0; offset < bytes.length; offset += MTU) {
      const chunk = bytes.slice(offset, offset + MTU);
      if (session.writeChar.writeValueWithResponse) {
        try {
          await session.writeChar.writeValueWithResponse(chunk);
        } catch (respErr) {
          const msg = respErr instanceof Error ? respErr.message.toLowerCase() : '';
          const name = respErr instanceof Error ? respErr.name : '';
          if (
            session.writeChar.writeValueWithoutResponse &&
            (name === 'NotSupportedError' || msg.includes('not support'))
          ) {
            await session.writeChar.writeValueWithoutResponse(chunk);
          } else {
            throw respErr;
          }
        }
      } else if (session.writeChar.writeValueWithoutResponse) {
        await session.writeChar.writeValueWithoutResponse(chunk);
      } else if (session.writeChar.writeValue) {
        await session.writeChar.writeValue(chunk);
      } else {
        return { ok: false, reason: 'no-uart-service' };
      }
      if (offset + MTU < bytes.length) {
        await new Promise((r) => setTimeout(r, 15));
      }
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: 'write-failed',
      detail: err instanceof Error ? err.message : String(err),
    };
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
    }
  | {
      type: 'ACK';
      messageId: string;
      fromId: string;
      toId: string;
      receivedAt: number;
    }
  | {
      type: 'BYE';
      fromId: string;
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
        const data = event.data as unknown as Record<string, unknown> | null;
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;
        if (typeof data.fromId !== 'string' || data.fromId.length === 0 || data.fromId.length > 128) return;
        if (data.fromId === this.localId) return;
        if (data.type === 'MSG') {
          if (typeof data.busText !== 'string' || data.busText.length > 2000) return;
          if (typeof data.messageId !== 'string' || data.messageId.length > 128) return;
          if (typeof data.fromName !== 'string') return;
        } else if (data.type === 'HELLO') {
          if (typeof data.deviceName !== 'string' || typeof data.displayName !== 'string') return;
        } else if (data.type === 'ACK') {
          if (typeof data.messageId !== 'string' || typeof data.toId !== 'string') return;
        } else if (data.type !== 'BYE') {
          return;
        }
        this.onPacket(data as unknown as MeshBusPacket);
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

  sendAck(messageId: string, toId: string) {
    if (!this.channel) return;
    this.channel.postMessage({
      type: 'ACK',
      messageId,
      fromId: this.localId,
      toId,
      receivedAt: Date.now(),
    });
  }

  sendBye() {
    if (!this.channel) return;
    try {
      this.channel.postMessage({
        type: 'BYE',
        fromId: this.localId,
        sentAt: Date.now(),
      });
    } catch {
      // Ignore if channel already closed during unload
    }
  }

  close() {
    this.sendBye();
    this.channel?.close();
    this.channel = null;
  }
}
