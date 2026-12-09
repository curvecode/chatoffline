import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  SCHEMA_LIMITS,
  type LocalNodeIdentity,
  type PeerDevice,
} from '../types';
import {
  decryptAesGcm,
  deriveEcdhSharedSecretB64,
  encryptAesGcm,
  generateRoomCode,
  sanitizeId,
} from './crypto';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface LiveRoomDoc {
  roomId: string;
  roomCode: string;
  creatorUid: string;
  creatorDeviceId: string;
  creatorName: string;
  creatorPubX: string;
  creatorPubY: string;
  creatorFingerprint: string;
  guestUid: string;
  guestDeviceId: string;
  guestName: string;
  guestPubX: string;
  guestPubY: string;
  guestFingerprint: string;
  status: 'waiting' | 'active' | 'closed';
}

export interface LiveRoomIncomingEvent {
  messageId: string;
  roomId: string;
  senderUid: string;
  senderDeviceId: string;
  senderName: string;
  text: string;
  ciphertext: string;
  iv: string;
  keyFingerprint: string;
  sentAtMs: number;
  status: 'sent' | 'received';
}

export interface LiveRoomAckEvent {
  messageId: string;
  roomId: string;
  status: 'sent' | 'received';
  receivedAtMs: number;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('ROOM')) {
    return cleaned.slice(4, 20);
  }
  return cleaned.slice(0, 16);
}

export function roomCodeToId(code: string): string {
  return sanitizeId(`room_${normalizeRoomCode(code)}`, 'room');
}

export function formatRoomCodeDisplay(code: string): string {
  const clean = normalizeRoomCode(code);
  if (clean.length === 10) {
    return `${clean.slice(0, 5)}-${clean.slice(5)}`;
  }
  return clean.match(/.{1,4}/g)?.join('-') ?? clean;
}

export function buildRoomInviteUrl(code: string): string {
  const clean = normalizeRoomCode(code);
  if (typeof window === 'undefined') return `?room=${clean}`;
  const url = new URL(window.location.href);
  url.searchParams.set('room', clean);
  url.hash = '';
  return url.toString();
}

function clamp(val: string, max: number, fallback = ''): string {
  return (val || fallback).trim().slice(0, max);
}

export async function createLiveRelayRoom(
  user: User,
  identity: LocalNodeIdentity,
): Promise<{ peer: PeerDevice; roomCode: string; roomId: string; inviteUrl: string }> {
  if (!user.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }
  const uid = sanitizeId(user.uid, 'usr');
  const roomCode = generateRoomCode(10);
  const roomId = roomCodeToId(roomCode);
  const path = `rooms/${roomId}`;

  try {
    await setDoc(doc(db, 'rooms', roomId), {
      roomId,
      roomCode,
      creatorUid: uid,
      creatorDeviceId: sanitizeId(identity.deviceId, 'node'),
      creatorName: clamp(identity.displayName || user.displayName || 'Sóng Node', SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Sóng Node'),
      creatorPubX: clamp(identity.publicKeyX, SCHEMA_LIMITS.KEY_COORD_MAX),
      creatorPubY: clamp(identity.publicKeyY, SCHEMA_LIMITS.KEY_COORD_MAX),
      creatorFingerprint: clamp(identity.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX),
      guestUid: '',
      guestDeviceId: '',
      guestName: '',
      guestPubX: '',
      guestPubY: '',
      guestFingerprint: '',
      status: 'waiting',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const angle = Math.random() * Math.PI * 2;
  const dist = 10;
  const peer: PeerDevice = {
    id: roomId,
    deviceAddress: `ROOM-${formatRoomCodeDisplay(roomCode)}`,
    deviceName: `E2EE · ${formatRoomCodeDisplay(roomCode)}`,
    alias: '',
    source: 'firebase-relay',
    trustedRelay: true,
    verifiedFingerprint: false,
    keyFingerprint: identity.keyFingerprint,
    x: Number((Math.cos(angle) * dist).toFixed(1)),
    y: Number((Math.sin(angle) * dist).toFixed(1)),
    poweredOn: true,
    rssi: -48,
    distanceMeters: dist,
    connectionState: 'direct',
    hopCount: 1,
    routePath: [],
    routeIds: [],
    lastSeenAt: Date.now(),
    unreadCount: 0,
    roomId,
    roomCode,
    roomStatus: 'waiting',
    syncedToCloud: false,
    dirtySync: true,
  };

  return {
    peer,
    roomCode,
    roomId,
    inviteUrl: buildRoomInviteUrl(roomCode),
  };
}

export async function joinLiveRelayRoom(
  user: User,
  identity: LocalNodeIdentity,
  rawCodeOrUrl: string,
): Promise<{ peer: PeerDevice; room: LiveRoomDoc }> {
  if (!user.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }

  let extracted = rawCodeOrUrl.trim();
  try {
    if (extracted.includes('://') || extracted.includes('room=')) {
      const parsed = new URL(extracted.startsWith('http') ? extracted : `https://x.local/?${extracted}`);
      const q = parsed.searchParams.get('room');
      if (q) extracted = q;
    }
  } catch {
    // Fallback to raw text
  }

  const roomCode = normalizeRoomCode(extracted);
  if (!SCHEMA_LIMITS.ROOM_CODE_PATTERN.test(roomCode)) {
    throw new Error('INVALID_ROOM_CODE');
  }

  const uid = sanitizeId(user.uid, 'usr');
  const localDevId = sanitizeId(identity.deviceId, 'node');
  const roomId = roomCodeToId(roomCode);
  const path = `rooms/${roomId}`;
  const ref = doc(db, 'rooms', roomId);

  let data: LiveRoomDoc;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('ROOM_NOT_FOUND');
    }
    data = snap.data() as LiveRoomDoc;
  } catch (err) {
    if (err instanceof Error && err.message === 'ROOM_NOT_FOUND') throw err;
    handleFirestoreError(err, OperationType.GET, path);
    throw err;
  }

  if (data.status === 'closed') {
    throw new Error('ROOM_CLOSED');
  }

  const isSameCreatorDevice = data.creatorUid === uid && data.creatorDeviceId === localDevId;
  const isAlreadyGuestDevice = data.guestUid === uid && data.guestDeviceId === localDevId;

  if (data.status === 'waiting' && !data.guestUid && !isSameCreatorDevice) {
    const myName = clamp(identity.displayName || user.displayName || 'Sóng Node', SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Sóng Node');
    try {
      await updateDoc(ref, {
        guestUid: uid,
        guestDeviceId: localDevId,
        guestName: myName,
        guestPubX: clamp(identity.publicKeyX, SCHEMA_LIMITS.KEY_COORD_MAX),
        guestPubY: clamp(identity.publicKeyY, SCHEMA_LIMITS.KEY_COORD_MAX),
        guestFingerprint: clamp(identity.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX),
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      data = {
        ...data,
        guestUid: uid,
        guestDeviceId: localDevId,
        guestName: myName,
        guestPubX: identity.publicKeyX,
        guestPubY: identity.publicKeyY,
        guestFingerprint: identity.keyFingerprint,
        status: 'active',
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else if (
    data.status === 'active' &&
    data.creatorUid !== uid &&
    data.guestUid !== uid
  ) {
    throw new Error('ROOM_FULL');
  }

  const amCreator = isSameCreatorDevice || (data.creatorUid === uid && !isAlreadyGuestDevice && data.guestDeviceId !== localDevId);
  const remoteName = amCreator
    ? data.guestName || `E2EE · ${formatRoomCodeDisplay(roomCode)}`
    : data.creatorName || `E2EE · ${formatRoomCodeDisplay(roomCode)}`;
  const remoteUid = amCreator ? data.guestUid : data.creatorUid;
  const remoteDeviceId = amCreator ? data.guestDeviceId : data.creatorDeviceId;
  const remotePubX = amCreator ? data.guestPubX : data.creatorPubX;
  const remotePubY = amCreator ? data.guestPubY : data.creatorPubY;
  const remoteFp = amCreator ? data.guestFingerprint : data.creatorFingerprint;

  const angle = Math.random() * Math.PI * 2;
  const dist = 10;

  const peer: PeerDevice = {
    id: roomId,
    deviceAddress: `ROOM-${formatRoomCodeDisplay(roomCode)}`,
    deviceName: remoteName,
    alias: '',
    source: 'firebase-relay',
    trustedRelay: true,
    verifiedFingerprint: false,
    keyFingerprint: remoteFp || identity.keyFingerprint,
    x: Number((Math.cos(angle) * dist).toFixed(1)),
    y: Number((Math.sin(angle) * dist).toFixed(1)),
    poweredOn: true,
    rssi: -46,
    distanceMeters: dist,
    connectionState: 'direct',
    hopCount: 1,
    routePath: [],
    routeIds: [],
    lastSeenAt: Date.now(),
    unreadCount: 0,
    roomId,
    roomCode,
    roomStatus: data.status,
    remoteUid: remoteUid || undefined,
    remoteDeviceId: remoteDeviceId || undefined,
    publicKeyX: remotePubX || undefined,
    publicKeyY: remotePubY || undefined,
    syncedToCloud: false,
    dirtySync: true,
  };

  return { peer, room: data };
}

export async function closeLiveRelayRoom(roomId: string): Promise<void> {
  const safeRoomId = sanitizeId(roomId, 'room');
  const path = `rooms/${safeRoomId}`;
  try {
    await updateDoc(doc(db, 'rooms', safeRoomId), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function sendLiveRelayMessage(
  user: User,
  identity: LocalNodeIdentity,
  peer: PeerDevice,
  messageId: string,
  plaintext: string,
  sentAtMs: number,
): Promise<{ ok: true; ciphertext: string; iv: string } | { ok: false; reason: string }> {
  if (!user.emailVerified) return { ok: false, reason: 'EMAIL_NOT_VERIFIED' };
  if (!peer.roomId || peer.roomStatus !== 'active' || !peer.publicKeyX || !peer.publicKeyY || !peer.remoteUid) {
    return { ok: false, reason: 'ROOM_WAITING' };
  }
  if (!identity.privateKeyJwk) {
    return { ok: false, reason: 'MISSING_PRIVATE_KEY' };
  }

  const uid = sanitizeId(user.uid, 'usr');
  const roomId = sanitizeId(peer.roomId, 'room');
  const msgId = sanitizeId(messageId, 'msg');
  const remoteUid = sanitizeId(peer.remoteUid, 'usr');

  const sharedSecret = await deriveEcdhSharedSecretB64(
    identity.privateKeyJwk,
    peer.publicKeyX,
    peer.publicKeyY,
    `song-room:${roomId}`,
  );
  const encrypted = await encryptAesGcm(plaintext.slice(0, SCHEMA_LIMITS.MESSAGE_TEXT_MAX), sharedSecret);

  // Read room ordering once so `participants` strictly matches [creatorUid, guestUid]
  const roomSnap = await getDoc(doc(db, 'rooms', roomId));
  if (!roomSnap.exists()) return { ok: false, reason: 'ROOM_NOT_FOUND' };
  const roomData = roomSnap.data() as LiveRoomDoc;
  if (roomData.status !== 'active' || !roomData.guestUid) {
    return { ok: false, reason: 'ROOM_NOT_ACTIVE' };
  }

  const participants = [roomData.creatorUid, roomData.guestUid];
  const targetUid = roomData.creatorUid === uid && roomData.guestUid !== uid
    ? roomData.guestUid
    : roomData.guestUid === uid && roomData.creatorUid !== uid
      ? roomData.creatorUid
      : remoteUid;

  try {
    await setDoc(doc(db, 'rooms', roomId, 'messages', msgId), {
      roomId,
      messageId: msgId,
      senderUid: uid,
      senderDeviceId: sanitizeId(identity.deviceId, 'node'),
      senderName: clamp(identity.displayName || user.displayName || 'Sóng Node', SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Sóng Node'),
      recipientUid: targetUid,
      participants,
      ciphertext: encrypted.ciphertext.slice(0, SCHEMA_LIMITS.CIPHERTEXT_MAX),
      iv: encrypted.iv.slice(0, SCHEMA_LIMITS.IV_MAX),
      keyFingerprint: clamp(identity.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX),
      status: 'sent',
      sentAtMs: Math.max(0, Math.round(sentAtMs)),
      receivedAtMs: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true, ciphertext: encrypted.ciphertext, iv: encrypted.iv };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: message };
  }
}

export async function acknowledgeLiveRelayMessage(roomId: string, messageId: string): Promise<void> {
  const safeRoomId = sanitizeId(roomId, 'room');
  const safeMsgId = sanitizeId(messageId, 'msg');
  try {
    await updateDoc(doc(db, 'rooms', safeRoomId, 'messages', safeMsgId), {
      status: 'received',
      receivedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore benign race if already acknowledged or closed
  }
}

export function subscribeLiveRelayRoom(
  user: User,
  identity: LocalNodeIdentity,
  roomId: string,
  callbacks: {
    onRoomUpdate: (room: LiveRoomDoc) => void;
    onIncomingMessage: (evt: LiveRoomIncomingEvent) => void;
    onOutgoingAck: (evt: LiveRoomAckEvent) => void;
    onError?: (err: Error) => void;
  },
): Unsubscribe {
  const safeRoomId = sanitizeId(roomId, 'room');
  const uid = sanitizeId(user.uid, 'usr');
  const localDevId = sanitizeId(identity.deviceId, 'node');

  let latestRoom: LiveRoomDoc | null = null;
  let cachedSecret: { keyId: string; secretB64: string } | null = null;
  const ackedMessageIds = new Set<string>();
  const deliveredIncomingIds = new Set<string>();

  async function getSharedSecret(room: LiveRoomDoc): Promise<string | null> {
    if (!identity.privateKeyJwk || room.status === 'waiting') return null;
    const amCreator = room.creatorDeviceId === localDevId;
    const pubX = amCreator ? room.guestPubX : room.creatorPubX;
    const pubY = amCreator ? room.guestPubY : room.creatorPubY;
    if (!pubX || !pubY) return null;
    const keyId = `${pubX}:${pubY}`;
    if (cachedSecret && cachedSecret.keyId === keyId) {
      return cachedSecret.secretB64;
    }
    const secretB64 = await deriveEcdhSharedSecretB64(
      identity.privateKeyJwk,
      pubX,
      pubY,
      `song-room:${safeRoomId}`,
    );
    cachedSecret = { keyId, secretB64 };
    return secretB64;
  }

  const unsubRoom = onSnapshot(
    doc(db, 'rooms', safeRoomId),
    (snap) => {
      if (!snap.exists()) return;
      latestRoom = snap.data() as LiveRoomDoc;
      callbacks.onRoomUpdate(latestRoom);
    },
    (err) => {
      callbacks.onError?.(err);
    },
  );

  const msgsQuery = query(
    collection(db, 'rooms', safeRoomId, 'messages'),
    where('participants', 'array-contains', uid),
    limit(120),
  );

  const unsubMsgs = onSnapshot(
    msgsQuery,
    (snap) => {
      void (async () => {
        for (const change of snap.docChanges()) {
          if (change.type === 'removed') continue;
          const m = change.doc.data();
          const messageId = String(m.messageId || change.doc.id);
          const senderDeviceId = String(m.senderDeviceId || '');
          const senderUid = String(m.senderUid || '');
          const status = m.status === 'received' ? 'received' : 'sent';

          // Outgoing message written by THIS device → watch for real recipient ACK
          if (senderDeviceId === localDevId) {
            callbacks.onOutgoingAck({
              messageId,
              roomId: safeRoomId,
              status,
              receivedAtMs: typeof m.receivedAtMs === 'number' ? m.receivedAtMs : 0,
            });
            continue;
          }

          // Incoming message from the OTHER device → decrypt with ECDH shared secret & send single idempotent ACK
          if (!deliveredIncomingIds.has(messageId)) {
            let room = latestRoom;
            if (!room || room.status === 'waiting') {
              try {
                const roomSnap = await getDoc(doc(db, 'rooms', safeRoomId));
                if (roomSnap.exists()) {
                  room = roomSnap.data() as LiveRoomDoc;
                  latestRoom = room;
                }
              } catch {
                // Keep waiting fallback
              }
            }
            let plaintext = '[Đang chờ đồng bộ khóa ECDH...]';
            if (room) {
              const secret = await getSharedSecret(room);
              if (secret) {
                const dec = await decryptAesGcm(String(m.ciphertext || ''), String(m.iv || ''), secret);
                plaintext = dec ?? '[Không giải mã được — khóa không khớp]';
              }
            }
            deliveredIncomingIds.add(messageId);
            callbacks.onIncomingMessage({
              messageId,
              roomId: safeRoomId,
              senderUid,
              senderDeviceId,
              senderName: String(m.senderName || 'Thiết bị'),
              text: plaintext,
              ciphertext: String(m.ciphertext || ''),
              iv: String(m.iv || ''),
              keyFingerprint: String(m.keyFingerprint || ''),
              sentAtMs: typeof m.sentAtMs === 'number' ? m.sentAtMs : Date.now(),
              status,
            });
          }

          // Schedule idempotent ACK once per message outside synchronous snapshot loop
          if (status === 'sent' && !ackedMessageIds.has(messageId)) {
            ackedMessageIds.add(messageId);
            queueMicrotask(() => {
              void acknowledgeLiveRelayMessage(safeRoomId, messageId);
            });
          }
        }
      })();
    },
    (err) => {
      callbacks.onError?.(err);
    },
  );

  return () => {
    unsubRoom();
    unsubMsgs();
  };
}
