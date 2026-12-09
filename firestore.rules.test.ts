/**
 * Payload-First Security TDD specification for Sóng Firestore Rules.
 * Covers all 12 "Dirty Dozen" adversarial payloads documented in security_spec.md.
 * Run against Firebase Firestore Emulator with @firebase/rules-unit-testing when testing locally.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    operation: 'get',
    path: '/users/user_a',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: false },
    payload: { uid: 'user_a', displayName: 'Alice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant Identity Spoofing',
    operation: 'create',
    path: '/users/user_a/devices/dev_1',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { ownerId: 'user_a', deviceId: 'dev_1', deviceName: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection (isAdmin)',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      uid: 'user_a',
      displayName: 'Alice',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Plaintext Message Field Injection',
    operation: 'create',
    path: '/users/user_a/messages/msg_1',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      messageId: 'msg_1',
      plaintext: 'unencrypted leak',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned Subcollection Write Without Parent User',
    operation: 'create',
    path: '/users/user_no_parent/devices/dev_orphan',
    auth: { uid: 'user_no_parent', email: 'o@example.com', email_verified: true },
    payload: { ownerId: 'user_no_parent', deviceId: 'dev_orphan' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning (Invalid Characters)',
    operation: 'create',
    path: '/users/user_a/devices/bad$id!evil',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'user_a', deviceId: 'bad$id!evil' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/user_a/messages/msg_forge',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      messageId: 'msg_forge',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Ciphertext Tampering on Update',
    operation: 'update',
    path: '/users/user_a/messages/msg_1',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { ciphertext: 'tampered_base64==' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Reversion (synced -> queued)',
    operation: 'update',
    path: '/users/user_a/messages/msg_synced',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { status: 'queued' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded routePath Array Poisoning',
    operation: 'create',
    path: '/users/user_a/messages/msg_arr',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      messageId: 'msg_arr',
      routePath: Array.from({ length: 15 }, (_, i) => `node_${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'PII Cross-Tenant Read & Arbitrary Private Doc ID',
    operation: 'get',
    path: '/users/user_a/private/info',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
