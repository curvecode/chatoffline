import { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  BluetoothOff,
  MessageSquare,
  Power,
  Radio,
  RotateCcw,
} from 'lucide-react';
import type { Translations } from '../i18n';
import type { ActivePacket, LocalNodeIdentity, PeerDevice } from '../types';
import {
  BLE_DIRECT_RANGE_M,
  RADAR_MAX_RADIUS_M,
  getPeerDisplayName,
  type MeshEdge,
} from '../lib/meshRouting';
import type { BluetoothDiagnostic } from '../lib/bluetooth';
import { SignalBars } from './SignalBars';
import { BleDiagnosticNotice } from './BleDiagnosticNotice';

interface MeshRadarViewProps {
  t: Translations;
  identity: LocalNodeIdentity;
  peers: PeerDevice[];
  edges: MeshEdge[];
  activePackets: ActivePacket[];
  queuedMessagesCount: number;
  bleRadioEnabled: boolean;
  bleDiagnostic: BluetoothDiagnostic | null;
  lastBleError: string | null;
  onToggleBleRadio: () => void;
  onMovePeer: (peerId: string, x: number, y: number) => void;
  onSelectChat: (peerId: string) => void;
  onTogglePeerPower: (peerId: string) => void;
  onToggleTrustedRelay: (peerId: string) => void;
  onScanRealBle: () => void;
  scanningBle: boolean;
  onResetLayout: () => void;
  onSendPing: () => void;
  focusPeerId?: string | null;
}

const VIEW_SIZE = 640;
const HALF = VIEW_SIZE / 2;
const SCALE = (HALF - 44) / RADAR_MAX_RADIUS_M; // px per meter

function toSvgX(metersX: number): number {
  return HALF + metersX * SCALE;
}

function toSvgY(metersY: number): number {
  return HALF + metersY * SCALE;
}

export function MeshRadarView({
  t,
  identity,
  peers,
  edges,
  activePackets,
  queuedMessagesCount,
  bleRadioEnabled,
  bleDiagnostic,
  lastBleError,
  onToggleBleRadio,
  onMovePeer,
  onSelectChat,
  onTogglePeerPower,
  onToggleTrustedRelay,
  onScanRealBle,
  scanningBle,
  onResetLayout,
  onSendPing,
  focusPeerId,
}: MeshRadarViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(focusPeerId ?? peers[0]?.id ?? null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (focusPeerId) setSelectedId(focusPeerId);
  }, [focusPeerId]);

  // Smooth animation loop strictly while packets are traveling through the mesh
  useEffect(() => {
    if (activePackets.length === 0) return;
    let raf = 0;
    const step = () => {
      setNowTick(Date.now());
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activePackets.length]);

  const selectedPeer = peers.find((p) => p.id === selectedId) ?? null;

  const coordMap = new Map<string, { x: number; y: number }>();
  coordMap.set('LOCAL', { x: 0, y: 0 });
  for (const p of peers) {
    coordMap.set(p.id, { x: p.x, y: p.y });
  }

  const updatePointerCoords = (peerId: string, clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const normX = ((clientX - rect.left) / rect.width) * VIEW_SIZE;
    const normY = ((clientY - rect.top) / rect.height) * VIEW_SIZE;

    let mx = (normX - HALF) / SCALE;
    let my = (normY - HALF) / SCALE;

    // Clamp cleanly inside outer radar boundary and avoid overlapping exact center
    const r = Math.hypot(mx, my);
    if (r > RADAR_MAX_RADIUS_M - 3) {
      mx = (mx / r) * (RADAR_MAX_RADIUS_M - 3);
      my = (my / r) * (RADAR_MAX_RADIUS_M - 3);
    } else if (r < 4.5 && r > 0) {
      mx = (mx / r) * 4.5;
      my = (my / r) * 4.5;
    }

    onMovePeer(peerId, Number(mx.toFixed(1)), Number(my.toFixed(1)));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingId) return;
    e.preventDefault();
    updatePointerCoords(draggingId, e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const directCount = peers.filter((p) => p.connectionState === 'direct').length;
  const meshCount = peers.filter((p) => p.connectionState === 'mesh').length;
  const offlineCount = peers.filter((p) => p.connectionState === 'out-of-range').length;

  // Highlighted route edges for the currently selected node
  const selectedRouteKeys = new Set<string>();
  if (selectedPeer && selectedPeer.routeIds.length >= 2) {
    for (let i = 0; i < selectedPeer.routeIds.length - 1; i++) {
      const a = selectedPeer.routeIds[i];
      const b = selectedPeer.routeIds[i + 1];
      selectedRouteKeys.add(a < b ? `${a}::${b}` : `${b}::${a}`);
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-slate-50 dark:bg-[#0B0F17] overflow-y-auto">
      {/* Header Toolbar */}
      <header className="px-5 sm:px-8 py-5 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.mesh.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.mesh.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleBleRadio}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              bleRadioEnabled
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {bleRadioEnabled ? <Bluetooth className="w-3.5 h-3.5" /> : <BluetoothOff className="w-3.5 h-3.5" />}
            {t.mesh.toggleRadio}: {bleRadioEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={onSendPing}
            disabled={!bleRadioEnabled || peers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Radio className="w-3.5 h-3.5" />
            {t.mesh.broadcastPing}
          </button>

          {peers.length > 0 && (
            <button
              type="button"
              onClick={onResetLayout}
              title={t.mesh.resetLayout}
              aria-label={t.mesh.resetLayout}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onScanRealBle}
            disabled={scanningBle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
          >
            <Bluetooth className="w-3.5 h-3.5" />
            {scanningBle ? t.mesh.scanning : t.mesh.scanRealBle}
          </button>
        </div>
      </header>

      {/* Full-width 4-column unboxed summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="px-5 sm:px-6 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.mesh.directCount}</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {directCount}
          </p>
        </div>
        <div className="px-5 sm:px-6 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.mesh.meshCount}</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-sky-700 dark:text-sky-400 mt-0.5">
            {meshCount}
          </p>
        </div>
        <div className="px-5 sm:px-6 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.mesh.offlineCount}</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
            {offlineCount}
          </p>
        </div>
        <div className="px-5 sm:px-6 py-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.mesh.queuedCount}</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
            {queuedMessagesCount}
          </p>
        </div>
      </div>

      {/* Main Radar + Inspector Split */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] min-h-[480px]">
        {/* Draggable Interactive SVG Proximity Map */}
        <div className="p-4 sm:p-6 flex flex-col items-center justify-center relative">
          <BleDiagnosticNotice
            diagnostic={bleDiagnostic}
            lastError={lastBleError}
            t={t}
            className="w-full max-w-[600px] mb-4"
          />
          <div className="w-full max-w-[600px] aspect-square bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden select-none">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-full touch-none cursor-default"
            >
              {/* Subtle radial crosshairs */}
              <line
                x1={HALF}
                y1={24}
                x2={HALF}
                y2={VIEW_SIZE - 24}
                className="stroke-slate-100 dark:stroke-slate-800/80"
                strokeWidth="1"
              />
              <line
                x1={24}
                y1={HALF}
                x2={VIEW_SIZE - 24}
                y2={HALF}
                className="stroke-slate-100 dark:stroke-slate-800/80"
                strokeWidth="1"
              />

              {/* Concentric Range Circles */}
              {[14, BLE_DIRECT_RANGE_M, 44, 58].map((meters) => {
                const isLimit = meters === BLE_DIRECT_RANGE_M;
                return (
                  <g key={meters}>
                    <circle
                      cx={HALF}
                      cy={HALF}
                      r={meters * SCALE}
                      fill={isLimit && bleRadioEnabled ? 'rgba(2, 132, 199, 0.035)' : 'none'}
                      className={
                        isLimit
                          ? bleRadioEnabled
                            ? 'stroke-sky-500/45 dark:stroke-sky-400/35'
                            : 'stroke-slate-300 dark:stroke-slate-700'
                          : 'stroke-slate-200/80 dark:stroke-slate-800'
                      }
                      strokeWidth={isLimit ? 1.5 : 1}
                      strokeDasharray={isLimit ? '6 5' : undefined}
                    />
                    <text
                      x={HALF + 6}
                      y={HALF - meters * SCALE + 13}
                      className={`font-mono text-[10px] ${
                        isLimit
                          ? 'fill-sky-700 dark:fill-sky-400 font-medium'
                          : 'fill-slate-400 dark:fill-slate-600'
                      }`}
                    >
                      {isLimit ? t.mesh.rangeLimit : `${meters}m`}
                    </text>
                  </g>
                );
              })}

              {/* Selected node BLE relay coverage ring when selected */}
              {selectedPeer && selectedPeer.poweredOn && selectedPeer.trustedRelay && (
                <circle
                  cx={toSvgX(selectedPeer.x)}
                  cy={toSvgY(selectedPeer.y)}
                  r={BLE_DIRECT_RANGE_M * SCALE}
                  fill="none"
                  className="stroke-slate-400/30 dark:stroke-slate-500/25"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
              )}

              {/* Physical & Active Mesh Edges */}
              {edges.map((edge) => {
                const a = coordMap.get(edge.fromId);
                const b = coordMap.get(edge.toId);
                if (!a || !b) return null;
                const key = edge.fromId < edge.toId ? `${edge.fromId}::${edge.toId}` : `${edge.toId}::${edge.fromId}`;
                const isHighlighted = selectedRouteKeys.has(key);
                const isDirectFromLocal = edge.fromId === 'LOCAL' || edge.toId === 'LOCAL';

                return (
                  <g key={key}>
                    <line
                      x1={toSvgX(a.x)}
                      y1={toSvgY(a.y)}
                      x2={toSvgX(b.x)}
                      y2={toSvgY(b.y)}
                      className={
                        isHighlighted
                          ? 'stroke-sky-600 dark:stroke-sky-400'
                          : edge.isActiveRouteEdge
                            ? isDirectFromLocal
                              ? 'stroke-emerald-500/65 dark:stroke-emerald-400/55'
                              : 'stroke-sky-500/60 dark:stroke-sky-400/50'
                            : 'stroke-slate-300/60 dark:stroke-slate-700/60'
                      }
                      strokeWidth={isHighlighted ? 2.75 : edge.isActiveRouteEdge ? 1.8 : 1}
                      strokeDasharray={edge.isActiveRouteEdge ? undefined : '3 4'}
                    />
                  </g>
                );
              })}

              {/* Animated Multi-Hop Data Packets */}
              {activePackets.map((pkt) => {
                if (pkt.routeIds.length < 2) return null;
                const elapsed = nowTick - pkt.startedAt;
                const segCount = pkt.routeIds.length - 1;
                const total = segCount * pkt.hopDurationMs;
                if (elapsed < 0 || elapsed > total) return null;

                const segIdx = Math.min(segCount - 1, Math.floor(elapsed / pkt.hopDurationMs));
                const localT = (elapsed - segIdx * pkt.hopDurationMs) / pkt.hopDurationMs;
                const from = coordMap.get(pkt.routeIds[segIdx]);
                const to = coordMap.get(pkt.routeIds[segIdx + 1]);
                if (!from || !to) return null;

                const px = toSvgX(from.x + (to.x - from.x) * localT);
                const py = toSvgY(from.y + (to.y - from.y) * localT);

                return (
                  <g key={pkt.id}>
                    <circle cx={px} cy={py} r={10} className="fill-sky-500/20 dark:fill-sky-400/25" />
                    <circle cx={px} cy={py} r={4.5} className="fill-sky-600 dark:fill-sky-300" />
                  </g>
                );
              })}

              {/* Local Device Center Node */}
              <g>
                <circle
                  cx={HALF}
                  cy={HALF}
                  r={18}
                  className={
                    bleRadioEnabled
                      ? 'fill-slate-900 dark:fill-sky-500 stroke-white dark:stroke-[#111827]'
                      : 'fill-slate-400 dark:fill-slate-700 stroke-white dark:stroke-[#111827]'
                  }
                  strokeWidth="3"
                />
                <text
                  x={HALF}
                  y={HALF + 4}
                  textAnchor="middle"
                  className="fill-white text-[10px] font-semibold pointer-events-none"
                >
                  {t.chat.you}
                </text>
                <text
                  x={HALF}
                  y={HALF + 32}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px] pointer-events-none"
                >
                  {identity.deviceName}
                </text>
              </g>

              {/* Draggable Peer Device Nodes */}
              {peers.map((peer) => {
                const cx = toSvgX(peer.x);
                const cy = toSvgY(peer.y);
                const isSelected = peer.id === selectedId;
                const isDragging = peer.id === draggingId;

                const fillClass = !peer.poweredOn
                  ? 'fill-slate-300 dark:fill-slate-700'
                  : peer.connectionState === 'direct'
                    ? 'fill-emerald-600 dark:fill-emerald-400'
                    : peer.connectionState === 'mesh'
                      ? 'fill-sky-600 dark:fill-sky-400'
                      : 'fill-slate-400 dark:fill-slate-600';

                const label = getPeerDisplayName(peer);
                const shortLabel = label.length > 18 ? `${label.slice(0, 16)}…` : label;

                return (
                  <g
                    key={peer.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                      setSelectedId(peer.id);
                      setDraggingId(peer.id);
                    }}
                    className={isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  >
                    {/* Generous invisible hit area for touch dragging */}
                    <circle cx={cx} cy={cy} r={24} fill="transparent" />

                    {isSelected && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={19}
                        fill="none"
                        className="stroke-sky-600 dark:stroke-sky-400"
                        strokeWidth="2"
                      />
                    )}

                    <circle
                      cx={cx}
                      cy={cy}
                      r={13}
                      className={`${fillClass} stroke-white dark:stroke-[#111827]`}
                      strokeWidth="2.5"
                    />

                    {/* Hop number text inside node */}
                    <text
                      x={cx}
                      y={cy + 3.5}
                      textAnchor="middle"
                      className="fill-white dark:fill-slate-950 font-mono text-[10px] font-bold pointer-events-none"
                    >
                      {!peer.poweredOn
                        ? '×'
                        : peer.connectionState === 'out-of-range'
                          ? '—'
                          : peer.hopCount}
                    </text>

                    <text
                      x={cx}
                      y={cy + 27}
                      textAnchor="middle"
                      className="fill-slate-800 dark:fill-slate-200 text-[11px] font-medium pointer-events-none"
                    >
                      {shortLabel}
                    </text>
                    <text
                      x={cx}
                      y={cy + 39}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 font-mono text-[9.5px] pointer-events-none"
                    >
                      {peer.distanceMeters}m · {peer.poweredOn ? `${peer.rssi}dBm` : 'OFF'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Quiet Inline Legend & Hint */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              {t.mesh.legendDirect}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600 dark:bg-sky-400" />
              {t.mesh.legendMesh}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 dark:bg-slate-600" />
              {t.mesh.legendOffline}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500 text-center max-w-lg">
            {peers.length === 0 ? t.mesh.emptyRadarHint : t.mesh.dragHint}
          </p>
        </div>

        {/* Right Node Inspector */}
        <aside className="bg-white dark:bg-[#111827] border-t xl:border-t-0 xl:border-l border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-6">
          {selectedPeer ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-400 dark:text-slate-500">
                  {t.mesh.selectedNode}
                </p>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {getPeerDisplayName(selectedPeer)}
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedPeer.deviceName} · {selectedPeer.deviceAddress}
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs font-medium tabular-nums">
                <SignalBars rssi={selectedPeer.rssi} connectionState={selectedPeer.connectionState} />
                <span
                  className={
                    selectedPeer.connectionState === 'direct'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : selectedPeer.connectionState === 'mesh'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {!selectedPeer.poweredOn
                    ? t.status.poweredOff
                    : selectedPeer.connectionState === 'direct'
                      ? t.status.direct
                      : selectedPeer.connectionState === 'mesh'
                        ? `${t.status.mesh} (${selectedPeer.hopCount} ${t.status.hops})`
                        : t.status.outOfRange}
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="py-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.distance}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {selectedPeer.distanceMeters} m
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.signal}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {selectedPeer.poweredOn ? `${selectedPeer.rssi} dBm` : '—'}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">{t.mesh.sourceLabel}</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">
                    {selectedPeer.source === 'web-bluetooth'
                      ? t.mesh.sourceBle
                      : selectedPeer.source === 'broadcast-channel'
                        ? t.mesh.sourceTab
                        : t.mesh.sourceSim}
                  </span>
                </div>
                <div className="py-3 space-y-1.5">
                  <span className="text-slate-500 dark:text-slate-400 block">{t.mesh.route}</span>
                  <p className="font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
                    {selectedPeer.routePath.length > 0
                      ? selectedPeer.routePath.join(' → ')
                      : t.mesh.noRoute}
                  </p>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.mesh.allowRelay}
                </span>
                <input
                  type="checkbox"
                  checked={selectedPeer.trustedRelay}
                  onChange={() => onToggleTrustedRelay(selectedPeer.id)}
                  className="w-4 h-4 accent-sky-600 rounded"
                />
              </label>

              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onSelectChat(selectedPeer.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  {t.mesh.openChat}
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePeerPower(selectedPeer.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                >
                  <Power className="w-3.5 h-3.5" />
                  {selectedPeer.poweredOn ? t.mesh.powerOff : t.mesh.powerOn}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.mesh.selectNodeHint}
            </p>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.mesh.multiTabTip}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
