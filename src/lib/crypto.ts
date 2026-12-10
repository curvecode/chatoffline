import { SCHEMA_LIMITS, type LocalNodeIdentity } from '../types';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
}

export function randomHex(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export function generateRandomMac(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  // Set locally administered unicast bit
  bytes[0] = (bytes[0] | 0x02) & 0xfe;
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

export function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, SCHEMA_LIMITS.ID_MAX);
  if (cleaned.length > 0 && SCHEMA_LIMITS.ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${randomHex(6).toLowerCase()}`;
}

export function makeUniqueId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = randomHex(4).toLowerCase();
  return sanitizeId(`${prefix}_${ts}_${rand}`, prefix);
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  return bytesToHex(new Uint8Array(digest));
}

export function formatSafetyCode(hex: string): string {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().slice(0, 24);
  return clean.match(/.{1,4}/g)?.join(' ') ?? clean;
}

export async function computeCombinedSafetyCode(fpA: string, fpB: string): Promise<string> {
  const sorted = [fpA.trim().toUpperCase(), fpB.trim().toUpperCase()].sort().join('|');
  const hash = await sha256Hex(sorted);
  return formatSafetyCode(hash);
}

export async function generateIdentityKeyPair(existing?: Partial<LocalNodeIdentity>): Promise<LocalNodeIdentity> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);

  const publicKeyX = (publicJwk.x ?? randomHex(22)).slice(0, SCHEMA_LIMITS.KEY_COORD_MAX);
  const publicKeyY = (publicJwk.y ?? randomHex(22)).slice(0, SCHEMA_LIMITS.KEY_COORD_MAX);
  const fingerprintFull = await sha256Hex(`${publicKeyX}.${publicKeyY}`);
  const keyFingerprint = fingerprintFull.slice(0, 32);

  const mac = existing?.deviceAddress && SCHEMA_LIMITS.MAC_PATTERN.test(existing.deviceAddress)
    ? existing.deviceAddress
    : generateRandomMac();
  const suffix = mac.replace(/:/g, '').slice(-4);

  const secretBytes = new Uint8Array(32);
  crypto.getRandomValues(secretBytes);
  const localSecretB64 = existing?.localSecretB64 || bytesToBase64(secretBytes);

  return {
    deviceId: existing?.deviceId ? sanitizeId(existing.deviceId, 'node') : makeUniqueId('node'),
    displayName: (existing?.displayName?.trim() || 'Thiết bị của tôi').slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    deviceName: (existing?.deviceName?.trim() || `SONG-BLE-${suffix}`).slice(0, SCHEMA_LIMITS.DEVICE_NAME_MAX),
    deviceAddress: mac,
    publicKeyX,
    publicKeyY,
    privateKeyJwk: privateJwk,
    keyFingerprint,
    localSecretB64,
    createdAtMs: existing?.createdAtMs ?? Date.now(),
  };
}

async function importAesKeyFromBase64(secretB64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(secretB64);
  const normalized = new Uint8Array(32);
  normalized.set(raw.subarray(0, 32));
  return crypto.subtle.importKey('raw', toArrayBuffer(normalized), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * Derives a consistent 256-bit AES-GCM key for personal cloud backup decryption across sessions
 * of the same authenticated Firebase user, combined with a domain separator.
 */
export async function deriveUserSyncSecretB64(uid: string): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(enc.encode(`song-mesh-e2ee-vault-v1:${uid}`)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(enc.encode('song-ble-mesh-salt-2026')),
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

/**
 * Generates an unguessable 10-character uppercase alphanumeric room code
 * (32^10 ≈ 1.1 × 10^15 combinations, avoiding ambiguous characters 0/O/1/I).
 */
export function generateRoomCode(length = 10): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * Derives a shared 256-bit AES-GCM key between two distinct devices using
 * real Web Crypto ECDH P-256 + HKDF-SHA256. The derived secret never leaves either device.
 */
export async function deriveEcdhSharedSecretB64(
  localPrivateKeyJwk: JsonWebKey,
  remotePublicKeyX: string,
  remotePublicKeyY: string,
  contextLabel = 'song-e2ee-chat-v1',
): Promise<string> {
  const localPrivKey = await crypto.subtle.importKey(
    'jwk',
    { ...localPrivateKeyJwk, kty: 'EC', crv: 'P-256', ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );

  const remotePubKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: remotePublicKeyX,
      y: remotePublicKeyY,
      ext: true,
    },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: remotePubKey },
    localPrivKey,
    256,
  );

  const enc = new TextEncoder();
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(enc.encode('song-ecdh-p256-hkdf-salt-2026')),
      info: toArrayBuffer(enc.encode(contextLabel)),
    },
    hkdfKey,
    256,
  );

  return bytesToBase64(new Uint8Array(derived));
}

export async function encryptAesGcm(
  plaintext: string,
  secretB64: string,
): Promise<{ ciphertext: string; iv: string }> {
  const key = await importAesKeyFromBase64(secretB64);
  const ivBytes = new Uint8Array(12);
  crypto.getRandomValues(ivBytes);
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
    key,
    toArrayBuffer(encoded),
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(ivBytes),
  };
}

export async function decryptAesGcm(
  ciphertextB64: string,
  ivB64: string,
  secretB64: string,
): Promise<string | null> {
  try {
    const key = await importAesKeyFromBase64(secretB64);
    const ivBytes = base64ToBytes(ivB64);
    const cipherBytes = base64ToBytes(ciphertextB64);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
      key,
      toArrayBuffer(cipherBytes),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

const PIN_PBKDF2_ITERATIONS = 150_000;

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePinPbkdf2(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(enc.encode(`song-pin-v2:${pin.trim()}`)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPin(pin: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const derived = await derivePinPbkdf2(pin, salt, PIN_PBKDF2_ITERATIONS);
  return `pbkdf2$${PIN_PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

export async function verifyPin(
  pin: string,
  storedHash: string,
): Promise<{ valid: boolean; upgradedHash?: string }> {
  const cleaned = pin.trim();
  if (!cleaned || !storedHash) return { valid: false };

  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { valid: false };
    const iterations = Number(parts[1]);
    if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 2_000_000) {
      return { valid: false };
    }
    try {
      const salt = base64ToBytes(parts[2]);
      const expected = base64ToBytes(parts[3]);
      const actual = await derivePinPbkdf2(cleaned, salt, iterations);
      return { valid: timingSafeEqualBytes(actual, expected) };
    } catch {
      return { valid: false };
    }
  }

  // Legacy v1 unsalted SHA-256 verification — transparently upgrade to salted PBKDF2 on match
  const legacyDigest = await sha256Hex(`song-pin-v1:${cleaned}`);
  const enc = new TextEncoder();
  const valid = timingSafeEqualBytes(enc.encode(legacyDigest), enc.encode(storedHash));
  if (!valid) return { valid: false };
  const upgradedHash = await hashPin(cleaned);
  return { valid: true, upgradedHash };
}

export function generatePeerFingerprint(seed: string): string {
  // Deterministic 32-char hex placeholder fingerprint for newly added peers without ECDH handshake
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `${part(h1)}${part(h2)}${part(h1 ^ 0x9e3779b9)}${part(h2 ^ 0x85ebca6b)}`;
}
