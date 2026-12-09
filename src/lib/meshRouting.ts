import type { PeerDevice } from '../types';
import { generatePeerFingerprint } from './crypto';

/** Maximum single-hop BLE direct range in meters */
export const BLE_DIRECT_RANGE_M = 28;
/** Maximum allowed mesh forwarding hops */
export const MESH_MAX_HOPS = 6;
/** Maximum 2D proximity canvas half-extent in meters */
export const RADAR_MAX_RADIUS_M = 62;
/** Reference RSSI at 1m (dBm) */
const TX_POWER_DBM = -48;
/** Environmental log-distance path loss exponent */
const PATH_LOSS_N = 2.35;

export function distanceBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function distanceToRssi(distanceMeters: number): number {
  const d = Math.max(0.8, distanceMeters);
  const raw = Math.round(TX_POWER_DBM - 10 * PATH_LOSS_N * Math.log10(d));
  return Math.max(-115, Math.min(-32, raw));
}

export function signalBarsFromRssi(rssi: number, reachable: boolean): 0 | 1 | 2 | 3 | 4 {
  if (!reachable) return 0;
  if (rssi >= -62) return 4;
  if (rssi >= -72) return 3;
  if (rssi >= -82) return 2;
  return 1;
}

export interface MeshEdge {
  fromId: string;
  toId: string;
  distanceMeters: number;
  rssi: number;
  isActiveRouteEdge: boolean;
}

export function getPeerDisplayName(peer: PeerDevice): string {
  return peer.alias.trim() || peer.deviceName;
}

/**
 * Recomputes live BLE link RSSI and optimal multi-hop Mesh routes using Dijkstra
 * (minimizing hop count first, then preferring strongest cumulative RSSI / shortest distance).
 */
export function computeMeshTopology(
  peers: PeerDevice[],
  localLabel: string,
  bleRadioEnabled: boolean,
  meshRelayEnabled: boolean,
): { peers: PeerDevice[]; edges: MeshEdge[] } {
  const LOCAL_ID = 'LOCAL';

  const nodeCoords = new Map<string, { x: number; y: number; poweredOn: boolean; canRelay: boolean; label: string }>();
  nodeCoords.set(LOCAL_ID, {
    x: 0,
    y: 0,
    poweredOn: bleRadioEnabled,
    canRelay: meshRelayEnabled,
    label: localLabel,
  });

  for (const p of peers) {
    nodeCoords.set(p.id, {
      x: p.x,
      y: p.y,
      poweredOn: p.poweredOn,
      canRelay: p.trustedRelay && p.poweredOn,
      label: getPeerDisplayName(p),
    });
  }

  // Build undirected adjacency list of physical BLE links within BLE_DIRECT_RANGE_M
  const adj = new Map<string, Array<{ to: string; dist: number; rssi: number }>>();
  const allIds = Array.from(nodeCoords.keys());
  for (const id of allIds) adj.set(id, []);

  const allPhysicalEdges: MeshEdge[] = [];

  for (let i = 0; i < allIds.length; i++) {
    for (let j = i + 1; j < allIds.length; j++) {
      const aId = allIds[i];
      const bId = allIds[j];
      const a = nodeCoords.get(aId)!;
      const b = nodeCoords.get(bId)!;
      if (!a.poweredOn || !b.poweredOn) continue;

      const dist = distanceBetween(a.x, a.y, b.x, b.y);
      if (dist <= BLE_DIRECT_RANGE_M) {
        const rssi = distanceToRssi(dist);
        adj.get(aId)!.push({ to: bId, dist, rssi });
        adj.get(bId)!.push({ to: aId, dist, rssi });
        allPhysicalEdges.push({
          fromId: aId,
          toId: bId,
          distanceMeters: Number(dist.toFixed(1)),
          rssi,
          isActiveRouteEdge: false,
        });
      }
    }
  }

  // Dijkstra from LOCAL_ID
  // Cost function: hopCount * 1000 + cumulativeDistance
  const bestCost = new Map<string, number>();
  const bestHops = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const visited = new Set<string>();

  if (bleRadioEnabled) {
    bestCost.set(LOCAL_ID, 0);
    bestHops.set(LOCAL_ID, 0);
    prev.set(LOCAL_ID, null);

    while (true) {
      let current: string | null = null;
      let currentCost = Infinity;
      for (const [id, cost] of bestCost.entries()) {
        if (!visited.has(id) && cost < currentCost) {
          currentCost = cost;
          current = id;
        }
      }
      if (!current) break;
      visited.add(current);

      const curHops = bestHops.get(current) ?? 0;
      if (curHops >= MESH_MAX_HOPS) continue;

      // Only expand beyond direct neighbors if the current node can act as a relay
      const curNode = nodeCoords.get(current)!;
      if (current !== LOCAL_ID && (!meshRelayEnabled || !curNode.canRelay)) {
        continue;
      }

      for (const edge of adj.get(current) ?? []) {
        if (visited.has(edge.to)) continue;
        const nextHops = curHops + 1;
        const nextCost = nextHops * 1000 + (currentCost - curHops * 1000) + edge.dist;
        if (nextCost < (bestCost.get(edge.to) ?? Infinity)) {
          bestCost.set(edge.to, nextCost);
          bestHops.set(edge.to, nextHops);
          prev.set(edge.to, current);
        }
      }
    }
  }

  const activeEdgeKeys = new Set<string>();
  const edgeKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);

  const updatedPeers = peers.map((peer) => {
    const directDist = distanceBetween(0, 0, peer.x, peer.y);
    const directRssi = distanceToRssi(directDist);
    const hops = bestHops.get(peer.id);

    if (!bleRadioEnabled || !peer.poweredOn || hops === undefined) {
      return {
        ...peer,
        distanceMeters: Number(directDist.toFixed(1)),
        rssi: peer.poweredOn ? directRssi : -115,
        connectionState: 'out-of-range' as const,
        hopCount: 0,
        routePath: [],
        routeIds: [],
      };
    }

    // Reconstruct shortest path from LOCAL -> peer
    const routeIds: string[] = [];
    let cur: string | null | undefined = peer.id;
    while (cur) {
      routeIds.unshift(cur);
      cur = prev.get(cur);
    }

    for (let i = 0; i < routeIds.length - 1; i++) {
      activeEdgeKeys.add(edgeKey(routeIds[i], routeIds[i + 1]));
    }

    const routePath = routeIds.map((id) => nodeCoords.get(id)?.label ?? id);

    // Effective RSSI is the weakest hop in the chain for realistic UX
    let minRssi = directRssi;
    if (hops > 1) {
      minRssi = -32;
      for (let i = 0; i < routeIds.length - 1; i++) {
        const a = nodeCoords.get(routeIds[i])!;
        const b = nodeCoords.get(routeIds[i + 1])!;
        const linkRssi = distanceToRssi(distanceBetween(a.x, a.y, b.x, b.y));
        if (linkRssi < minRssi) minRssi = linkRssi;
      }
    }

    return {
      ...peer,
      distanceMeters: Number(directDist.toFixed(1)),
      rssi: minRssi,
      connectionState: hops === 1 ? ('direct' as const) : ('mesh' as const),
      hopCount: hops,
      routePath,
      routeIds,
      lastSeenAt: Date.now(),
    };
  });

  const edges = allPhysicalEdges.map((e) => ({
    ...e,
    isActiveRouteEdge: activeEdgeKeys.has(edgeKey(e.fromId, e.toId)),
  }));

  return { peers: updatedPeers, edges };
}

export function createInitialSandboxPeers(): PeerDevice[] {
  const now = Date.now();
  return [
    {
      id: 'peer_lan_iph15',
      deviceAddress: 'A4:C1:38:9F:02:1B',
      deviceName: 'BLE-IPH15-8F2A',
      alias: 'Lan (iPhone 15)',
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: true,
      keyFingerprint: generatePeerFingerprint('A4:C1:38:9F:02:1B'),
      x: 16,
      y: -11,
      poweredOn: true,
      rssi: -68,
      distanceMeters: 19.4,
      connectionState: 'direct',
      hopCount: 1,
      routePath: [],
      routeIds: [],
      lastSeenAt: now - 15_000,
      unreadCount: 0,
      batteryPct: 84,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    },
    {
      id: 'peer_nam_s24u',
      deviceAddress: 'D8:3A:DD:44:7C:0E',
      deviceName: 'BLE-S24U-41C9',
      alias: 'Nam (Galaxy S24)',
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: false,
      keyFingerprint: generatePeerFingerprint('D8:3A:DD:44:7C:0E'),
      x: -18,
      y: 9,
      poweredOn: true,
      rssi: -70,
      distanceMeters: 20.1,
      connectionState: 'direct',
      hopCount: 1,
      routePath: [],
      routeIds: [],
      lastSeenAt: now - 42_000,
      unreadCount: 0,
      batteryPct: 67,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    },
    {
      id: 'peer_minh_mbp',
      deviceAddress: '7C:D1:C3:18:B5:90',
      deviceName: 'BLE-MBP3-09D4',
      alias: 'Minh (MacBook)',
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: true,
      keyFingerprint: generatePeerFingerprint('7C:D1:C3:18:B5:90'),
      x: 34,
      y: -21,
      poweredOn: true,
      rssi: -75,
      distanceMeters: 40.0,
      connectionState: 'mesh',
      hopCount: 2,
      routePath: [],
      routeIds: [],
      lastSeenAt: now - 120_000,
      unreadCount: 1,
      batteryPct: 92,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    },
    {
      id: 'peer_thao_pix9',
      deviceAddress: 'F0:18:98:6E:2D:5A',
      deviceName: 'BLE-PIX9-7E12',
      alias: 'Thảo (Pixel 9)',
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: false,
      keyFingerprint: generatePeerFingerprint('F0:18:98:6E:2D:5A'),
      x: 49,
      y: -4,
      poweredOn: true,
      rssi: -78,
      distanceMeters: 49.2,
      connectionState: 'mesh',
      hopCount: 3,
      routePath: [],
      routeIds: [],
      lastSeenAt: now - 240_000,
      unreadCount: 0,
      batteryPct: 51,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    },
    {
      id: 'peer_hung_watch',
      deviceAddress: '2C:F0:5D:A1:88:34',
      deviceName: 'BLE-XIAOMI-33B0',
      alias: 'Hùng (Tầng 4)',
      source: 'mesh-sim',
      trustedRelay: true,
      verifiedFingerprint: false,
      keyFingerprint: generatePeerFingerprint('2C:F0:5D:A1:88:34'),
      x: -44,
      y: -31,
      poweredOn: true,
      rssi: -99,
      distanceMeters: 53.8,
      connectionState: 'out-of-range',
      hopCount: 0,
      routePath: [],
      routeIds: [],
      lastSeenAt: now - 1_800_000,
      unreadCount: 0,
      batteryPct: 38,
      autoReplyEnabled: true,
      syncedToCloud: false,
      dirtySync: true,
    },
  ];
}

export const SIMULATED_REPLIES_VI = [
  'Đã nhận được tin qua Bluetooth Mesh rõ ràng nhé!',
  'Tín hiệu ổn định, máy mình đang bật chế độ cầu nối cho nhóm.',
  'Ok bạn, mình đã lưu ngoại tuyến rồi. Lúc nào có mạng sẽ đồng bộ sau.',
  'Nghe rõ! Mình đang ở cách hơi xa nên gói tin nhảy qua nút trung gian vẫn mượt.',
  'Đã xác nhận. Có thông báo gì mới cứ phát broadcast lên mạng Mesh nhé.',
];

export const SIMULATED_REPLIES_EN = [
  'Received clearly over the Bluetooth Mesh chain!',
  'Signal looks solid, I have trusted relay enabled for the group.',
  'Got it — saved offline locally. Will sync to Firebase once back online.',
  'Loud and clear! Multi-hop relay delivered your encrypted packet.',
  'Confirmed. Feel free to send a mesh broadcast if anything changes.',
];

export const SIMULATED_REPLIES_JA = [
  'Bluetooth メッシュ経由で問題なく受信しました！',
  '信号は安定しています。中継モードをオンにしています。',
  '了解です。端末にオフライン保存しました。後で同期します。',
  'マルチホップ中継で暗号化メッセージが届きました。',
  '確認しました。緊急時は全体ブロードキャストを送ってください。',
];
