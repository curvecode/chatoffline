import type { PeerDevice } from '../types';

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

  // Dijkstra from LOCAL_ID: minimize hopCount first, then cumulative distance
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
