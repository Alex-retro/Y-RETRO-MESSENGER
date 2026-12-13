# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **PII Isolation**: User email addresses are stored exclusively in `/users_private/{userId}` and are readable/writable only by `request.auth.uid == userId`. `/users/{userId}` and `/directory/{yahooId}` contain zero PII.
2. **Identity Integrity**: Every user-owned document (`UserPublic`, `UserPrivate`, `DirectoryEntry`, `Contact`, `Message`, `SharedItem`) strictly validates that `uid`/`ownerId`/`senderId` matches `request.auth.uid` on creation and cannot be reassigned on update.
3. **Master Gate on Subcollections**: `/users/{userId}/contacts/{contactUid}` requires `exists(/users/$(userId))` and `isOwner(userId)`. `/conversations/{conversationId}/messages/{messageId}` requires `request.auth.uid in get(/conversations/$(conversationId)).data.participants`.
4. **Bounded Arrays & Strict Keys**: `participants` arrays are strictly bounded (`size() >= 1 && size() <= 2`) and checked for string element types; `keys().hasAll(...)` and `keys().hasOnly(...)` block shadow fields.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on create/update.
6. **Verified Auth**: All read/write operations require authenticated users with `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Profile**: `{ uid: A, yahooId: "alice", ..., isAdmin: true }` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
2. **Identity Spoofing on Profile**: User A writes `/users/B` with `uid: B` -> `PERMISSION_DENIED` (blocked by `isOwner` & `uid == request.auth.uid`).
3. **PII Cross-Read**: User A reads `/users_private/B` -> `PERMISSION_DENIED`.
4. **Directory Hijack**: User A updates `/directory/bob_id` owned by User B -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Document ID > 128 chars or containing `$` / spaces -> `PERMISSION_DENIED` (`isValidId`).
6. **Sender Spoofing in Chat**: User A creates message in `/conversations/A__B/messages/m1` with `senderId: B` -> `PERMISSION_DENIED`.
7. **Non-Participant Snooping**: User C lists `/conversations/A__B/messages` -> `PERMISSION_DENIED`.
8. **Blanket Conversation Query**: User C runs `list` on `/conversations` without `participants` filter -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Message created with `createdAt: 2020-01-01T00:00:00Z` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Updating `createdAt` or `ownerId` on `/users/A/contacts/B` -> `PERMISSION_DENIED`.
11. **Oversized Payload DoW**: Message `text` of 5,000 characters -> `PERMISSION_DENIED` (`size() <= 2000`).
12. **Unverified Email Access**: Token with `email_verified: false` attempting any write -> `PERMISSION_DENIED`.
