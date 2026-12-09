import type { LocalNodeIdentity, PeerDevice } from '../types';
import { generatePeerFingerprint, sanitizeId } from './crypto';

interface WebBluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<unknown>;
  };
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<WebBluetoothDeviceLike>;
  };
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithBluetooth).bluetooth?.requestDevice);
}

export async function scanRealBluetoothDevice(): Promise<
  | { status: 'ok'; device: PeerDevice }
  | { status: 'cancelled' }
  | { status: 'unsupported'; reason: string }
> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth?.requestDevice) {
    return { status: 'unsupported', reason: 'unavailable' };
  }

  try {
    const btDevice = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['battery_service', 'device_information', 'generic_access'],
    });

    const uniqueRawId = btDevice.id || `ble_${Date.now()}`;
    const safeId = sanitizeId(`ble_${uniqueRawId}`, 'ble');
    const displayAddr = uniqueRawId.length > 24 ? `${uniqueRawId.slice(0, 22)}..` : uniqueRawId;
    const rawName = (btDevice.name || `BLE-DEVICE-${safeId.slice(-4).toUpperCase()}`).slice(0, 80);

    // Attempt non-blocking GATT connect if peripheral accepts it
    let rssi = -56;
    try {
      if (btDevice.gatt && !btDevice.gatt.connected) {
        await Promise.race([
          btDevice.gatt.connect(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
        ]);
        rssi = -52;
      }
    } catch {
      // Many consumer BLE devices advertise without open GATT — keep discovered metadata
    }

    // Place newly paired physical BLE device inside direct range on radar
    const angle = Math.random() * Math.PI * 2;
    const radius = 8 + Math.random() * 10;

    const peer: PeerDevice = {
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
      rssi,
      distanceMeters: Number(radius.toFixed(1)),
      connectionState: 'direct',
      hopCount: 1,
      routePath: [],
      routeIds: [],
      lastSeenAt: Date.now(),
      unreadCount: 0,
      autoReplyEnabled: false,
      syncedToCloud: false,
      dirtySync: true,
    };

    return { status: 'ok', device: peer };
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'AbortError')) {
      return { status: 'cancelled' };
    }
    return {
      status: 'unsupported',
      reason: err instanceof Error ? err.message : 'blocked',
    };
  }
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
      /** For multi-tab offline P2P demo with shared ephemeral bus key */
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
