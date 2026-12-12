# PULSE Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Identity Gate**: All reads and writes to application data require an authenticated user with `request.auth.token.email_verified == true`.
2. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/info` and are readable/writable only by the owning user (`request.auth.uid == userId`). Public `/users/{userId}` documents contain zero PII.
3. **Unique Username Integrity**: `/usernames/{username}` enforces one-to-one ownership (`uid == request.auth.uid`) and forbids overwriting an existing claim.
4. **Master Gate Membership Sync**: Access to `/conversations/{conversationId}`, `/conversations/{conversationId}/members/{memberUid}`, and `/conversations/{conversationId}/messages/{messageId}` is strictly gated on active membership in `/conversations/{conversationId}/members/$(request.auth.uid)`. Removing a member immediately revokes all read/write access.
5. **Group Admin Privilege Containment**: Only members with `role == 'admin'` in a `group` conversation may edit group name/description, add/remove other members, or promote/demote roles.
6. **Sender & Timestamp Integrity**: Message `senderId` must equal `request.auth.uid` on creation and remain immutable. All `createdAt` and `updatedAt` timestamps must match `request.time`.
7. **Volumetric & Key Constraints**: Every document enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` on creation, `affectedKeys().hasOnly(...)` on action-scoped updates, and explicit `.size()` bounds on all strings, maps, and IDs (`isValidId`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified User Write**: `email_verified: false` attempts to create `/users/{uid}` -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Profile**: Authenticated user A attempts to write `/users/{uidB}` -> `PERMISSION_DENIED`.
3. **PII Read Leak**: Authenticated user A attempts `get` on `/users/{uidB}/private/info` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User creates `/users/{uid}` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Username Hijack**: User A attempts to overwrite existing `/usernames/alex` owned by User B -> `PERMISSION_DENIED`.
6. **Non-Member Conversation Snooping**: User C (not in members) attempts `get` on `/conversations/{convId}` or `list` on `/conversations/{convId}/messages` -> `PERMISSION_DENIED`.
7. **Message Impersonation**: Member A attempts to create a message in `/conversations/{convId}/messages/{msgId}` with `senderId: uidB` -> `PERMISSION_DENIED`.
8. **Message Tampering by Non-Sender**: Member B attempts to soft-delete or alter `text` of Member A's message -> `PERMISSION_DENIED`.
9. **Group Admin Escalation**: Regular `member` attempts to update their own `/conversations/{convId}/members/{myUid}` document to `role: 'admin'` -> `PERMISSION_DENIED`.
10. **Non-Admin Group Kick**: Regular `member` attempts to delete another member from `/conversations/{convId}/members/{otherUid}` -> `PERMISSION_DENIED`.
11. **ID Poisoning / Resource Exhaustion**: Attacker attempts to create a message with a 500-char ID or 100KB `text` string -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Attacker attempts to create a message with a backdated `createdAt` timestamp instead of `request.time` -> `PERMISSION_DENIED`.
