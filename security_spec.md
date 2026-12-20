# CadenceGrid Security Specification

## 1. Data Invariants
1. All reads and writes require an authenticated Firebase user (`request.auth != null`); standard writes also mandate `request.auth.token.email_verified == true`.
2. Zero PII (`email`, `phone`, `address`) is stored in Firestore. Only `uid` and public `displayName` strings (`<= 80` chars) are persisted.
3. All document ID path variables (`userId`, `boardId`, `seriesId`, `occurrenceId`, `logId`) must match `^[a-zA-Z0-9_\\-]+$` and have length `<= 128`.
4. `users/{userId}` and `users/{userId}/boardRefs/{boardId}` are strictly accessible only to `userId == request.auth.uid`.
5. `boards` `allow list` is strictly restricted to `resource.data.ownerId == request.auth.uid` (no blanket signed-in list queries).
6. Access to a board's subcollections (`series`, `occurrences`, `logs`, `members`) requires `canAccessBoard(boardId)`: user is `ownerId`, OR `board.shareEnabled == true`, OR user exists in `boards/{boardId}/members/{uid}`.
7. `boards/{boardId}` `ownerId` and `createdAt` are immutable after creation. Only the board owner may update board settings, toggle `shareEnabled`, remove collaborators, or delete the board.
8. `boards/{boardId}/series/{seriesId}` and `occurrences/{occurrenceId}` enforce parent `boardId` matching path, bounded `intervalHours` (`1..168`), bounded `durationDays` (`1..31`), and `occurrenceCount` (`1..250`).
9. `boards/{boardId}/occurrences/{occurrenceId}` toggling strictly validates `completedByUid == request.auth.uid` when marking completed and uses server timestamp `request.time` for `updatedAt` and `completedAt`.
10. `boards/{boardId}/logs/{logId}` is strictly append-only and immutable (`allow update, delete: if false`), with `actorUid == request.auth.uid` and `createdAt == request.time`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read of board**: `GET /boards/board_abc` with `auth == null`.
2. **Shadow field on Board creation**: `CREATE /boards/board_1` including unexpected field `{ isAdmin: true }`.
3. **Spoofed ownerId on Board creation**: User A creates `/boards/board_2` with `{ ownerId: "user_B" }`.
4. **Unverified email write**: User with `email_verified: false` tries `CREATE /boards/board_3`.
5. **Blanket list query on boards**: User A queries `collection('boards')` without `where('ownerId', '==', uid)`.
6. **Private board snooping**: User B tries `GET /boards/board_private/occurrences/occ_1` when `shareEnabled == false` and User B is not a member.
7. **Owner hijack / shadow update**: Member tries `UPDATE /boards/board_1` changing `ownerId` or `shareEnabled`.
8. **ID poisoning attack**: `CREATE /boards/` with a 200-char ID or ID containing spaces/`$`.
9. **Value poisoning on Series**: `UPDATE /boards/board_1/series/ser_1` with `{ intervalHours: 0 }` or `{ colorHex: "red" }` or 500-char `name`.
10. **Forged audit log actor**: User A tries `CREATE /boards/board_1/logs/log_1` with `{ actorUid: "user_B" }`.
11. **Tampering with immutable audit log**: Board owner tries `UPDATE` or `DELETE` on `/boards/board_1/logs/log_1`.
12. **Client-spoofed timestamp**: User tries `CREATE /boards/board_1/logs/log_2` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
