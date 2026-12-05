# WeBlox Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner-Isolated Accounts**: `/users/{userId}` and `/users/{userId}/private/{docId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **PII Separation**: Email addresses are stored strictly in `/users/{userId}/private/info` and never in `/users/{userId}` or `/worlds/{worldId}`.
3. **Immutable Identity & Creation Timestamps**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Bounded Arrays & Strings**: `displayName` <= 24 chars, `title` <= 60 chars, `ownedIds` <= 64 strings, `likedIds` <= 64 strings, `blocks` <= 120 items.
5. **World Access**: `/worlds/{worldId}` allows `get` and `list` only when `resource.data.isPublic == true` or `resource.data.ownerId == request.auth.uid`. Mutations require verified owner match.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read on `/users/u1` -> PERMISSION_DENIED
2. Cross-user read on `/users/u2` while signed in as `u1` -> PERMISSION_DENIED
3. Cross-user read on `/users/u2/private/info` -> PERMISSION_DENIED
4. Unverified email (`email_verified: false`) attempting create on `/users/u1` -> PERMISSION_DENIED
5. Identity spoofing (`uid: "u2"` inside `/users/u1`) -> PERMISSION_DENIED
6. Shadow field injection (`isAdmin: true`) on `/users/u1` -> PERMISSION_DENIED
7. Oversized ID poisoning (200-char docId) on `/worlds/{id}` -> PERMISSION_DENIED
8. Client-forged `createdAt` timestamp not equal to `request.time` -> PERMISSION_DENIED
9. Unbounded `ownedIds` array (100 items) -> PERMISSION_DENIED
10. Non-owner update on `/worlds/w1` -> PERMISSION_DENIED
11. Modifying immutable `ownerId` or `createdAt` during world update -> PERMISSION_DENIED
12. Unscoped `list` attempt returning private `isPublic: false` worlds of another user -> PERMISSION_DENIED
