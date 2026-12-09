import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  SCHEMA_LIMITS,
  type AppSettings,
  type BiometricConfig,
  type ChatMessage,
  type LocalNodeIdentity,
  type PeerDevice,
} from '../types';
import {
  decryptAesGcm,
  deriveUserSyncSecretB64,
  encryptAesGcm,
  generateRandomMac,
  sanitizeId,
} from './crypto';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const firebaseProjectId = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// ── Authentication Helpers ───────────────────────────────────────────────────

export async function loginWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function loginWithApple(): Promise<User> {
  const provider = new OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-blocking if email delivery is throttled
  }
  return cred.user;
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

// ── Synchronized Firestore Payload Helpers ───────────────────────────────────

function clampString(val: string, max: number, fallback = ''): string {
  const trimmed = (val || fallback).trim();
  return trimmed.slice(0, max);
}

function clampRssi(rssi: number): number {
  if (!Number.isFinite(rssi)) return -90;
  return Math.max(-120, Math.min(0, Math.round(rssi)));
}

export async function ensureUserProfileDoc(
  user: User,
  identity: LocalNodeIdentity,
  settings: AppSettings,
  biometric: BiometricConfig,
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }

  const uid = sanitizeId(user.uid, 'usr');
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const safeMac = SCHEMA_LIMITS.MAC_PATTERN.test(identity.deviceAddress)
    ? identity.deviceAddress
    : generateRandomMac();

  const profileFields = {
    displayName: clampString(
      identity.displayName || user.displayName || 'Sóng Node',
      SCHEMA_LIMITS.DISPLAY_NAME_MAX,
      'Sóng Node',
    ),
    deviceName: clampString(identity.deviceName, SCHEMA_LIMITS.DEVICE_NAME_MAX, 'SONG-BLE-0001'),
    deviceAddress: safeMac,
    publicKeyX: clampString(identity.publicKeyX, SCHEMA_LIMITS.KEY_COORD_MAX, '0'.repeat(32)),
    publicKeyY: clampString(identity.publicKeyY, SCHEMA_LIMITS.KEY_COORD_MAX, '0'.repeat(32)),
    keyFingerprint: clampString(identity.keyFingerprint, SCHEMA_LIMITS.FINGERPRINT_MAX, '0'.repeat(32)),
    language: settings.language,
    theme: settings.theme,
    notificationsEnabled: Boolean(settings.notificationsEnabled),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        ...profileFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, profileFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Isolated PII document: /users/{userId}/private/info
  const privatePath = `users/${uid}/private/info`;
  const privateRef = doc(db, 'users', uid, 'private', 'info');
  const privateFields = {
    email: clampString(user.email || '', SCHEMA_LIMITS.EMAIL_MAX),
    phoneNumber: clampString(user.phoneNumber || '', SCHEMA_LIMITS.PHONE_MAX),
    authProvider: clampString(user.providerData[0]?.providerId || 'google.com', SCHEMA_LIMITS.PROVIDER_MAX),
    biometricEnabled: Boolean(biometric.enabled),
    updatedAt: serverTimestamp(),
  };

  try {
    const pSnap = await getDoc(privateRef);
    if (!pSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        ...privateFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, privateFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function pushSyncToFirestore(
  user: User,
  identity: LocalNodeIdentity,
  settings: AppSettings,
  biometric: BiometricConfig,
  peers: PeerDevice[],
  messages: ChatMessage[],
): Promise<{ syncedDeviceIds: string[]; syncedMessageIds: string[] }> {
  if (!user.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }

  const uid = sanitizeId(user.uid, 'usr');
  await ensureUserProfileDoc(user, identity, settings, biometric);

  const cloudSecretB64 = await deriveUserSyncSecretB64(uid);

  const syncedDeviceIds: string[] = [];
  const devicesToPush = peers.filter((p) => p.dirtySync || !p.syncedToCloud).slice(0, 40);

  for (const peer of devicesToPush) {
    const deviceId = sanitizeId(peer.id, 'dev');
    const path = `users/${uid}/devices/${deviceId}`;
    const ref = doc(db, 'users', uid, 'devices', deviceId);

    const safeFingerprint = clampString(
      peer.keyFingerprint.length >= 16 ? peer.keyFingerprint : peer.keyFingerprint.padEnd(16, '0'),
      SCHEMA_LIMITS.FINGERPRINT_MAX,
      '0'.repeat(32),
    );

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          deviceId,
          deviceAddress: clampString(peer.deviceAddress, SCHEMA_LIMITS.DEVICE_ADDRESS_MAX, '00:00:00:00:00:00'),
          deviceName: clampString(peer.deviceName, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX, 'BLE-NODE'),
          alias: clampString(peer.alias, SCHEMA_LIMITS.ALIAS_MAX),
          source: peer.source,
          trustedRelay: Boolean(peer.trustedRelay),
          keyFingerprint: safeFingerprint,
          lastRssi: clampRssi(peer.rssi),
          lastSeenAt: Math.max(0, Math.round(peer.lastSeenAt || Date.now())),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          deviceName: clampString(peer.deviceName, SCHEMA_LIMITS.PEER_DEVICE_NAME_MAX, 'BLE-NODE'),
          alias: clampString(peer.alias, SCHEMA_LIMITS.ALIAS_MAX),
          trustedRelay: Boolean(peer.trustedRelay),
          keyFingerprint: safeFingerprint,
          lastRssi: clampRssi(peer.rssi),
          lastSeenAt: Math.max(0, Math.round(peer.lastSeenAt || Date.now())),
          updatedAt: serverTimestamp(),
        });
      }
      syncedDeviceIds.push(peer.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  const syncedMessageIds: string[] = [];
  const messagesToPush = messages
    .filter(
      (m) =>
        !m.syncedToCloud &&
        m.status !== 'queued' &&
        m.status !== 'relaying' &&
        m.status !== 'failed',
    )
    .slice(0, 60);

  for (const msg of messagesToPush) {
    const messageId = sanitizeId(msg.id, 'msg');
    const peerDeviceId = sanitizeId(msg.peerDeviceId, 'dev');
    const path = `users/${uid}/messages/${messageId}`;
    const ref = doc(db, 'users', uid, 'messages', messageId);

    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        // Already synced in Firestore (terminal status)
        syncedMessageIds.push(msg.id);
        continue;
      }

      // Encrypt plaintext with user's derived AES-256-GCM cloud sync key before uploading
      const encrypted = await encryptAesGcm(
        msg.text.slice(0, SCHEMA_LIMITS.MESSAGE_TEXT_MAX),
        cloudSecretB64,
      );

      const cleanRoute = (msg.routePath || [])
        .map((step) => clampString(step, 80))
        .filter((step) => step.length > 0)
        .slice(0, SCHEMA_LIMITS.ROUTE_PATH_MAX);

      const safeFp = clampString(
        msg.keyFingerprint.length >= 16 ? msg.keyFingerprint : identity.keyFingerprint,
        SCHEMA_LIMITS.FINGERPRINT_MAX,
        '0'.repeat(32),
      );

      await setDoc(ref, {
        ownerId: uid,
        messageId,
        peerDeviceId,
        direction: msg.direction,
        ciphertext: encrypted.ciphertext.slice(0, SCHEMA_LIMITS.CIPHERTEXT_MAX),
        iv: encrypted.iv.slice(0, SCHEMA_LIMITS.IV_MAX),
        keyFingerprint: safeFp,
        isBroadcast: Boolean(msg.isBroadcast),
        transport: msg.transport,
        hopCount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_HOPS, Math.round(msg.hopCount || 0))),
        routePath: cleanRoute,
        status: 'synced',
        sentAtMs: Math.max(0, Math.round(msg.sentAtMs || Date.now())),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      syncedMessageIds.push(msg.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  return { syncedDeviceIds, syncedMessageIds };
}

export async function pullSyncFromFirestore(
  user: User,
): Promise<{ devices: Partial<PeerDevice>[]; messages: ChatMessage[] }> {
  if (!user.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }
  const uid = sanitizeId(user.uid, 'usr');
  const userPath = `users/${uid}`;
  let userExists = false;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    userExists = userSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
  if (!userExists) {
    return { devices: [], messages: [] };
  }

  const cloudSecretB64 = await deriveUserSyncSecretB64(uid);

  const devicesPath = `users/${uid}/devices`;
  const devices: Partial<PeerDevice>[] = [];
  try {
    const dq = query(collection(db, devicesPath), where('ownerId', '==', uid), limit(100));
    const dSnap = await getDocs(dq);
    dSnap.forEach((docSnap) => {
      const d = docSnap.data();
      devices.push({
        id: String(d.deviceId || docSnap.id),
        deviceAddress: String(d.deviceAddress || ''),
        deviceName: String(d.deviceName || 'BLE-NODE'),
        alias: String(d.alias || ''),
        source: (d.source as PeerDevice['source']) || 'mesh-sim',
        trustedRelay: Boolean(d.trustedRelay),
        keyFingerprint: String(d.keyFingerprint || ''),
        rssi: typeof d.lastRssi === 'number' ? d.lastRssi : -85,
        lastSeenAt: typeof d.lastSeenAt === 'number' ? d.lastSeenAt : Date.now(),
        syncedToCloud: true,
        dirtySync: false,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, devicesPath);
  }

  const messagesPath = `users/${uid}/messages`;
  const messages: ChatMessage[] = [];
  try {
    const mq = query(collection(db, messagesPath), where('ownerId', '==', uid), limit(150));
    const mSnap = await getDocs(mq);
    for (const docSnap of mSnap.docs) {
      const m = docSnap.data();
      const ciphertext = String(m.ciphertext || '');
      const iv = String(m.iv || '');
      const decrypted = await decryptAesGcm(ciphertext, iv, cloudSecretB64);
      messages.push({
        id: String(m.messageId || docSnap.id),
        peerDeviceId: String(m.peerDeviceId || ''),
        direction: m.direction === 'incoming' ? 'incoming' : 'outgoing',
        text: decrypted ?? '[Tin nhắn mã hóa — không khớp khóa]',
        ciphertext,
        iv,
        keyFingerprint: String(m.keyFingerprint || ''),
        isBroadcast: Boolean(m.isBroadcast),
        transport: (m.transport as ChatMessage['transport']) || 'cloud-sync',
        hopCount: typeof m.hopCount === 'number' ? m.hopCount : 1,
        routePath: Array.isArray(m.routePath) ? m.routePath.map(String) : [],
        status: 'synced',
        sentAtMs: typeof m.sentAtMs === 'number' ? m.sentAtMs : Date.now(),
        syncedToCloud: true,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, messagesPath);
  }

  messages.sort((a, b) => a.sentAtMs - b.sentAtMs);
  return { devices, messages };
}

export async function deleteCloudDevice(user: User, deviceId: string): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid, 'usr');
  const safeDevId = sanitizeId(deviceId, 'dev');
  const path = `users/${uid}/devices/${safeDevId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', safeDevId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
