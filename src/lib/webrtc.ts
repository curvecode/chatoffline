import type { LocalNodeIdentity, PeerDevice } from '../types';
import {
  decryptAesGcm,
  deriveEcdhSharedSecretB64,
  encryptAesGcm,
  sanitizeId,
} from './crypto';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface HandshakePayload {
  v: 1;
  kind: 'offer' | 'answer';
  deviceId: string;
  displayName: string;
  deviceAddress: string;
  pubX: string;
  pubY: string;
  fp: string;
  sdp: string;
}

type WirePacket =
  | {
      type: 'MSG';
      messageId: string;
      ciphertext: string;
      iv: string;
      sentAtMs: number;
      senderName: string;
      keyFingerprint: string;
    }
  | {
      type: 'ACK';
      messageId: string;
      receivedAtMs: number;
    };

export interface WebRtcCallbacks {
  onOpen: (peerId: string) => void;
  onClose: (peerId: string) => void;
  onIncoming: (
    peerId: string,
    msg: {
      messageId: string;
      text: string;
      ciphertext: string;
      iv: string;
      sentAtMs: number;
      senderName: string;
      keyFingerprint: string;
    },
  ) => void;
  onAck: (peerId: string, messageId: string) => void;
}

interface LiveRtcSession {
  peerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  sharedSecretB64: string | null;
  localIdentity: LocalNodeIdentity;
  callbacks: WebRtcCallbacks;
  pendingAcks: Map<string, { resolve: (ok: boolean) => void; timer: ReturnType<typeof setTimeout> }>;
}

const rtcSessions = new Map<string, LiveRtcSession>();
let pendingOfferSession: {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  localIdentity: LocalNodeIdentity;
} | null = null;

function encodeToken(payload: HandshakePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `SONG1:${btoa(bin)}`;
}

function decodeToken(raw: string): HandshakePayload {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed || trimmed.length > 65_536) {
    throw new Error('INVALID_WEBRTC_TOKEN');
  }
  const body = trimmed.startsWith('SONG1:') ? trimmed.slice(6) : trimmed;
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<HandshakePayload>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.v !== 1 ||
    (parsed.kind !== 'offer' && parsed.kind !== 'answer') ||
    typeof parsed.sdp !== 'string' ||
    parsed.sdp.length === 0 ||
    parsed.sdp.length > 32_768 ||
    typeof parsed.pubX !== 'string' ||
    parsed.pubX.length < 16 ||
    parsed.pubX.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(parsed.pubX) ||
    typeof parsed.pubY !== 'string' ||
    parsed.pubY.length < 16 ||
    parsed.pubY.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(parsed.pubY) ||
    typeof parsed.deviceId !== 'string' ||
    parsed.deviceId.length === 0 ||
    parsed.deviceId.length > 128
  ) {
    throw new Error('INVALID_WEBRTC_TOKEN');
  }
  return {
    v: 1,
    kind: parsed.kind,
    deviceId: sanitizeId(parsed.deviceId, 'rtc'),
    displayName: typeof parsed.displayName === 'string' ? parsed.displayName.slice(0, 80) : 'WebRTC Peer',
    deviceAddress: typeof parsed.deviceAddress === 'string' ? parsed.deviceAddress.slice(0, 64) : '',
    pubX: parsed.pubX,
    pubY: parsed.pubY,
    fp: typeof parsed.fp === 'string' ? parsed.fp.slice(0, 64) : '',
    sdp: parsed.sdp,
  };
}

async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    }, timeoutMs);
    const onState = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

function bindDataChannel(session: LiveRtcSession, dc: RTCDataChannel) {
  session.dc = dc;

  dc.onopen = () => {
    session.callbacks.onOpen(session.peerId);
  };

  dc.onclose = () => {
    for (const [, pending] of session.pendingAcks) {
      clearTimeout(pending.timer);
      pending.resolve(false);
    }
    session.pendingAcks.clear();
    session.callbacks.onClose(session.peerId);
  };

  dc.onerror = () => {
    // Handled via onclose / connectionstatechange
  };

  dc.onmessage = (event) => {
    void (async () => {
      try {
        const packet = JSON.parse(String(event.data)) as WirePacket;
        if (packet.type === 'ACK') {
          const pending = session.pendingAcks.get(packet.messageId);
          if (pending) {
            clearTimeout(pending.timer);
            session.pendingAcks.delete(packet.messageId);
            pending.resolve(true);
          }
          session.callbacks.onAck(session.peerId, packet.messageId);
          return;
        }
        if (packet.type === 'MSG') {
          let text = '[Không giải mã được — thiếu khóa ECDH]';
          if (session.sharedSecretB64) {
            const dec = await decryptAesGcm(packet.ciphertext, packet.iv, session.sharedSecretB64);
            text = dec ?? '[Bản mã không hợp lệ]';
          }
          session.callbacks.onIncoming(session.peerId, {
            messageId: packet.messageId,
            text,
            ciphertext: packet.ciphertext,
            iv: packet.iv,
            sentAtMs: packet.sentAtMs || Date.now(),
            senderName: packet.senderName || 'WebRTC Peer',
            keyFingerprint: packet.keyFingerprint || '',
          });
          // Send real application-level delivery receipt ACK back over DataChannel
          if (dc.readyState === 'open') {
            dc.send(
              JSON.stringify({
                type: 'ACK',
                messageId: packet.messageId,
                receivedAtMs: Date.now(),
              } satisfies WirePacket),
            );
          }
        }
      } catch {
        // Ignore malformed frame
      }
    })();
  };
}

function buildWebRtcPeer(remote: HandshakePayload, isOpen: boolean): PeerDevice {
  const peerId = sanitizeId(`rtc_${remote.deviceId}`, 'rtc');
  const angle = Math.random() * Math.PI * 2;
  const dist = 8;
  return {
    id: peerId,
    deviceAddress: (remote.deviceAddress || `RTC-${peerId.slice(-6).toUpperCase()}`).slice(0, 64),
    deviceName: (remote.displayName || 'WebRTC Peer').slice(0, 80),
    alias: '',
    source: 'webrtc-p2p',
    trustedRelay: true,
    verifiedFingerprint: false,
    keyFingerprint: (remote.fp || '0'.repeat(32)).slice(0, 64),
    publicKeyX: remote.pubX,
    publicKeyY: remote.pubY,
    remoteDeviceId: remote.deviceId,
    webrtcState: isOpen ? 'open' : 'connecting',
    x: Number((Math.cos(angle) * dist).toFixed(1)),
    y: Number((Math.sin(angle) * dist).toFixed(1)),
    poweredOn: true,
    rssi: -44,
    distanceMeters: dist,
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

export function isWebRtcSupported(): boolean {
  return typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined';
}

export function getWebRtcState(peerId: string): 'open' | 'connecting' | 'closed' {
  const s = rtcSessions.get(peerId);
  if (!s) return 'closed';
  if (s.dc?.readyState === 'open') return 'open';
  if (s.pc.connectionState === 'connected' || s.pc.connectionState === 'connecting' || s.dc?.readyState === 'connecting') {
    return 'connecting';
  }
  return 'closed';
}

/** Step 1 (Host): Generate an offer token containing ICE candidates + ECDH P-256 public key */
export async function createWebRtcOfferToken(identity: LocalNodeIdentity): Promise<string> {
  if (!isWebRtcSupported()) throw new Error('WEBRTC_UNSUPPORTED');
  if (pendingOfferSession) {
    try {
      pendingOfferSession.pc.close();
    } catch {
      // Ignore
    }
    pendingOfferSession = null;
  }

  const pc = new RTCPeerConnection(RTC_CONFIG);
  const dc = pc.createDataChannel('song-e2ee-chat', { ordered: true });
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceGathering(pc);

  if (!pc.localDescription?.sdp) {
    pc.close();
    throw new Error('OFFER_FAILED');
  }

  pendingOfferSession = { pc, dc, localIdentity: identity };

  return encodeToken({
    v: 1,
    kind: 'offer',
    deviceId: identity.deviceId,
    displayName: identity.displayName,
    deviceAddress: identity.deviceAddress,
    pubX: identity.publicKeyX,
    pubY: identity.publicKeyY,
    fp: identity.keyFingerprint,
    sdp: pc.localDescription.sdp,
  });
}

/** Step 2 (Guest): Accept Host's offer token, derive ECDH key, return Answer token */
export async function acceptWebRtcOfferToken(
  rawOfferToken: string,
  identity: LocalNodeIdentity,
  callbacks: WebRtcCallbacks,
): Promise<{ answerToken: string; peer: PeerDevice }> {
  if (!isWebRtcSupported()) throw new Error('WEBRTC_UNSUPPORTED');
  if (!identity.privateKeyJwk) throw new Error('MISSING_PRIVATE_KEY');

  const offer = decodeToken(rawOfferToken);
  if (offer.kind !== 'offer') throw new Error('EXPECTED_OFFER_TOKEN');

  const peer = buildWebRtcPeer(offer, false);
  closeWebRtcSession(peer.id);

  const pc = new RTCPeerConnection(RTC_CONFIG);
  const sharedSecretB64 = await deriveEcdhSharedSecretB64(
    identity.privateKeyJwk,
    offer.pubX,
    offer.pubY,
    'song-webrtc-e2ee-v1',
  );

  const session: LiveRtcSession = {
    peerId: peer.id,
    pc,
    dc: null,
    sharedSecretB64,
    localIdentity: identity,
    callbacks,
    pendingAcks: new Map(),
  };
  rtcSessions.set(peer.id, session);

  pc.ondatachannel = (evt) => {
    bindDataChannel(session, evt.channel);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      callbacks.onClose(peer.id);
    }
  };

  await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIceGathering(pc);

  if (!pc.localDescription?.sdp) {
    closeWebRtcSession(peer.id);
    throw new Error('ANSWER_FAILED');
  }

  const answerToken = encodeToken({
    v: 1,
    kind: 'answer',
    deviceId: identity.deviceId,
    displayName: identity.displayName,
    deviceAddress: identity.deviceAddress,
    pubX: identity.publicKeyX,
    pubY: identity.publicKeyY,
    fp: identity.keyFingerprint,
    sdp: pc.localDescription.sdp,
  });

  return { answerToken, peer };
}

/** Step 3 (Host): Apply Guest's answer token to open the direct E2EE DataChannel */
export async function completeWebRtcWithAnswerToken(
  rawAnswerToken: string,
  callbacks: WebRtcCallbacks,
): Promise<PeerDevice> {
  if (!pendingOfferSession) throw new Error('NO_PENDING_OFFER');
  const { pc, dc, localIdentity } = pendingOfferSession;
  if (!localIdentity.privateKeyJwk) throw new Error('MISSING_PRIVATE_KEY');

  const answer = decodeToken(rawAnswerToken);
  if (answer.kind !== 'answer') throw new Error('EXPECTED_ANSWER_TOKEN');

  const peer = buildWebRtcPeer(answer, dc.readyState === 'open');
  closeWebRtcSession(peer.id);

  const sharedSecretB64 = await deriveEcdhSharedSecretB64(
    localIdentity.privateKeyJwk,
    answer.pubX,
    answer.pubY,
    'song-webrtc-e2ee-v1',
  );

  const session: LiveRtcSession = {
    peerId: peer.id,
    pc,
    dc,
    sharedSecretB64,
    localIdentity,
    callbacks,
    pendingAcks: new Map(),
  };
  rtcSessions.set(peer.id, session);
  pendingOfferSession = null;

  bindDataChannel(session, dc);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      callbacks.onClose(peer.id);
    }
  };

  await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
  return peer;
}

/** Sends an AES-256-GCM encrypted packet over WebRTC DataChannel and waits up to 2s for recipient ACK */
export async function sendViaWebRtc(
  peerId: string,
  messageId: string,
  plaintext: string,
  sentAtMs: number,
  ackTimeoutMs = 2000,
): Promise<{ ok: true; ciphertext: string; iv: string } | { ok: false; reason: 'not-open' | 'no-ack' | 'send-error' }> {
  const session = rtcSessions.get(peerId);
  if (!session || !session.dc || session.dc.readyState !== 'open' || !session.sharedSecretB64) {
    return { ok: false, reason: 'not-open' };
  }

  try {
    const encrypted = await encryptAesGcm(plaintext, session.sharedSecretB64);
    const frame: WirePacket = {
      type: 'MSG',
      messageId,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      sentAtMs,
      senderName: session.localIdentity.displayName,
      keyFingerprint: session.localIdentity.keyFingerprint,
    };

    const acked = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        session.pendingAcks.delete(messageId);
        resolve(false);
      }, ackTimeoutMs);
      session.pendingAcks.set(messageId, { resolve, timer });
      try {
        session.dc!.send(JSON.stringify(frame));
      } catch {
        clearTimeout(timer);
        session.pendingAcks.delete(messageId);
        resolve(false);
      }
    });

    if (!acked) return { ok: false, reason: 'no-ack' };
    return { ok: true, ciphertext: encrypted.ciphertext, iv: encrypted.iv };
  } catch {
    return { ok: false, reason: 'send-error' };
  }
}

export function closeWebRtcSession(peerId: string): void {
  const session = rtcSessions.get(peerId);
  if (!session) return;
  for (const [, pending] of session.pendingAcks) {
    clearTimeout(pending.timer);
    pending.resolve(false);
  }
  session.pendingAcks.clear();
  try {
    session.dc?.close();
    session.pc.close();
  } catch {
    // Ignore
  }
  rtcSessions.delete(peerId);
}
