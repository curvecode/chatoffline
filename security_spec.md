# Security Specification — Sóng Bluetooth Mesh Chat

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: All user profile, private PII, saved BLE devices, and encrypted message history documents require `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
2. **Master Gate Parent Sync**: No document in `/users/{userId}/private`, `/users/{userId}/devices`, or `/users/{userId}/messages` can be created, updated, or listed unless the parent `/users/{userId}` document exists and its `uid == request.auth.uid`.
3. **PII Isolation**: Sensitive attributes (`email`, `phoneNumber`, `authProvider`, `biometricEnabled`) are isolated inside `/users/{userId}/private/info` and forbidden on `/users/{userId}`.
4. **End-to-End Encrypted Cloud Storage**: `/users/{userId}/messages` stores only AES-256-GCM `ciphertext` and `iv`; plaintext body fields are rejected by strict `hasOnly(...)` schema gates.
5. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on both creation and update. `uid`, `ownerId`, `deviceId`, `messageId`, `peerDeviceId`, `direction`, `ciphertext`, `iv` are immutable after creation.
6. **Terminal State Lock**: Once a `SyncedMessage` reaches `status == 'synced'`, no further updates are permitted.
7. **Denial-of-Wallet & ID Hardening**: All single-document path IDs must satisfy `^[a-zA-Z0-9_\-]+$` with max length 128. Every string has an explicit size upper bound. `routePath` list is strictly bounded to `size() <= 10`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read/Write**: Read `/users/u1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Create `/users/u1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Identity Spoofing**: Authenticated `u2` creates `/users/u1/devices/dev1` or sets `ownerId: "u1"` -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: Create `/users/u1` with extra `isAdmin: true` or `role: "superadmin"` -> `PERMISSION_DENIED`.
5. **Plaintext Message Injection**: Create `/users/u1/messages/m1` with extra `plaintext: "secret"` field -> `PERMISSION_DENIED`.
6. **Orphaned Subcollection Write**: Create `/users/u1/devices/dev1` when `/users/u1` does not exist -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Create `/users/u1/devices/invalid$id!with..chars` or 200-char ID -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: Create `/users/u1/messages/m1` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Update `/users/u1/messages/m1` changing `ciphertext`, `ownerId`, or `createdAt` -> `PERMISSION_DENIED`.
10. **Terminal State Reversion**: Update `/users/u1/messages/m1` where `existing().status == 'synced'` back to `'queued'` -> `PERMISSION_DENIED`.
11. **Unbounded Array / Value Poisoning**: Create `/users/u1/messages/m1` with `routePath` containing 15 items or `routePath[0]` as integer -> `PERMISSION_DENIED`.
12. **PII Blanket Read & Wrong Private Doc ID**: `u2` calls `get` on `/users/u1/private/info`, or `u1` creates `/users/u1/private/other` -> `PERMISSION_DENIED`.


---

## Addendum: Pairwise E2EE LiveRoom & LiveRoomMessage Security Invariants

1. **No Room Enumeration (`allow list: if false`)**: `/rooms` disables `list` queries. Only verified users holding the exact 10-character room code (`32^10 ≈ 1.1e15` entropy) can `get` a `waiting` room to join.
2. **Instant Third-Party Lockout**: Once `guestUid` joins (`status: 'active'`), non-participants are blocked from reading or writing `/rooms/{roomId}` and `/rooms/{roomId}/messages/{messageId}`.
3. **Immutable Public Keys on Join**: Joining enforces `affectedKeys().hasOnly(['guestUid', 'guestDeviceId', 'guestName', 'guestPubX', 'guestPubY', 'guestFingerprint', 'status', 'updatedAt'])` and `isValidId(incoming().guestDeviceId)`, blocking creator key substitution.
4. **Master Gate + Bounded Participant Array**: `/rooms/{roomId}/messages` requires `participants.size() == 2` matching `[room.creatorUid, room.guestUid]` on `create`, and checks `request.auth.uid in existing().participants && isRoomParticipant(roomId)` on `get`/`list`.
5. **Terminal Receipt ACK Lock**: Messages enter with `status: 'sent'` and `receivedAtMs == 0`. Only `existing().recipientUid == request.auth.uid` can transition `sent -> received` (terminal lock; cannot regress or alter `ciphertext`/`iv`).
6. **Zero Plaintext / Zero PII**: Only non-PII display names, ECDH P-256 public key coordinates `(x, y)`, and AES-256-GCM `(ciphertext, iv)` are written.
