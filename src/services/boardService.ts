import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ADMIN_EMAIL,
  DEFAULT_DURATION_DAYS,
  DEFAULT_START_ISO,
  SCHEMA_LIMITS,
  type AccessRequest,
  type AuditAction,
  type Board,
  type BoardMediaSlot,
  type CompletedArchiveItem,
  type EventSeries,
  type InventoryItem,
  type InventoryItemFormInput,
  type Occurrence,
  type SeriesComment,
  type SeriesFormInput,
  type SeriesPriority,
} from '../types/tracker';

const VALID_SERIES_PRIORITIES: readonly SeriesPriority[] = ['low', 'normal', 'high', 'critical'];

function normalizePriority(val: unknown): SeriesPriority {
  return VALID_SERIES_PRIORITIES.includes(val as SeriesPriority) ? (val as SeriesPriority) : 'normal';
}

const MS_PER_DAY = 86_400_000;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm.length >= 5 && norm.length <= SCHEMA_LIMITS.EMAIL_MAX && SCHEMA_LIMITS.EMAIL_PATTERN.test(norm);
}

export function isAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return normalizeEmail(user.email) === ADMIN_EMAIL;
}
import {
  computeOccurrenceSlots,
  formatDateTimeCompact,
  generateSafeId,
  normalizeDateTimeIso,
  parseLocalDateTime,
  toLocalDateTimeIso,
} from '../utils/schedule';

function cleanDisplayName(user: User): string {
  const raw = user.displayName?.trim() || user.email?.split('@')[0] || 'Member';
  return raw.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
}

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

async function commitBatches(ops: Array<(batch: WriteBatch) => void>): Promise<void> {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of chunk) apply(batch);
    await batch.commit();
  }
}

function makeLogOp(
  boardId: string,
  action: AuditAction,
  summary: string,
  user: User,
  meta?: { seriesId?: string; occurrenceId?: string }
): (batch: WriteBatch) => void {
  const logId = generateSafeId('log', 14);
  const logRef = doc(db, 'boards', boardId, 'logs', logId);
  const payload: Record<string, unknown> = {
    logId,
    boardId,
    action,
    summary: clampString(summary, SCHEMA_LIMITS.LOG_SUMMARY_MAX),
    actorUid: user.uid,
    actorName: cleanDisplayName(user),
    createdAt: serverTimestamp(),
  };
  if (meta?.seriesId && SCHEMA_LIMITS.ID_PATTERN.test(meta.seriesId)) {
    payload.seriesId = meta.seriesId;
  }
  if (meta?.occurrenceId && SCHEMA_LIMITS.ID_PATTERN.test(meta.occurrenceId)) {
    payload.occurrenceId = meta.occurrenceId;
  }
  return (batch) => batch.set(logRef, payload);
}

/**
 * Ensure private owner-only user display profile exists (zero PII stored).
 */
export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const name = cleanDisplayName(user);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: name,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data().displayName !== name) {
      await updateDoc(ref, {
        displayName: name,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Create a brand-new board seeded atomically with Event A (every 8h, 21 cells)
 * and Event B (every 6h, 28 cells) over the default 7-day window starting Dec 19, 2026 00:00.
 */
export async function createDefaultBoard(
  user: User,
  title = 'Weekly Schedule',
  startDateIso = DEFAULT_START_ISO,
  durationDays = DEFAULT_DURATION_DAYS,
  defaultSeriesNames: { a: string; b: string } = { a: 'Event A', b: 'Event B' }
): Promise<string> {
  const boardId = generateSafeId('brd', 16);
  const cleanTitle = clampString(title, SCHEMA_LIMITS.BOARD_TITLE_MAX) || 'Weekly Schedule';
  const cleanStart = normalizeDateTimeIso(startDateIso);
  const cleanDuration = clampInt(durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const actorName = cleanDisplayName(user);
  const nameA = clampString(defaultSeriesNames.a, SCHEMA_LIMITS.SERIES_NAME_MAX) || 'Event A';
  const nameB = clampString(defaultSeriesNames.b, SCHEMA_LIMITS.SERIES_NAME_MAX) || 'Event B';

  const seriesAId = generateSafeId('ser', 10);
  const seriesBId = generateSafeId('ser', 10);

  const slotsA = computeOccurrenceSlots(cleanStart, 8, cleanDuration, cleanStart);
  const slotsB = computeOccurrenceSlots(cleanStart, 6, cleanDuration, cleanStart);

  const ops: Array<(batch: WriteBatch) => void> = [];

  ops.push((batch) =>
    batch.set(doc(db, 'boards', boardId), {
      boardId,
      title: cleanTitle,
      ownerId: user.uid,
      createdByName: actorName,
      startDateIso: cleanStart,
      durationDays: cleanDuration,
      shareEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  ops.push((batch) =>
    batch.set(doc(db, 'boards', boardId, 'members', user.uid), {
      uid: user.uid,
      displayName: actorName,
      role: 'owner',
      joinedAt: serverTimestamp(),
    })
  );

  ops.push((batch) =>
    batch.set(doc(db, 'users', user.uid, 'boardRefs', boardId), {
      boardId,
      title: cleanTitle,
      role: 'owner',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  ops.push((batch) =>
    batch.set(doc(db, 'boards', boardId, 'series', seriesAId), {
      seriesId: seriesAId,
      boardId,
      name: nameA,
      intervalHours: 8,
      startDateIso: cleanStart,
      durationDays: cleanDuration,
      colorHex: '#2563eb',
      reminderEnabled: true,
      reminderOffsetMinutes: 15,
      occurrenceCount: slotsA.length,
      createdByUid: user.uid,
      createdByName: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  ops.push((batch) =>
    batch.set(doc(db, 'boards', boardId, 'series', seriesBId), {
      seriesId: seriesBId,
      boardId,
      name: nameB,
      intervalHours: 6,
      startDateIso: cleanStart,
      durationDays: cleanDuration,
      colorHex: '#0d9488',
      reminderEnabled: true,
      reminderOffsetMinutes: 15,
      occurrenceCount: slotsB.length,
      createdByUid: user.uid,
      createdByName: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  for (const slot of slotsA) {
    const occId = `${seriesAId}_${slot.index}`;
    ops.push((batch) =>
      batch.set(doc(db, 'boards', boardId, 'occurrences', occId), {
        occurrenceId: occId,
        boardId,
        seriesId: seriesAId,
        index: slot.index,
        scheduledAtIso: slot.scheduledAtIso,
        scheduledMs: slot.scheduledMs,
        dayNumber: slot.dayNumber,
        completed: false,
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const slot of slotsB) {
    const occId = `${seriesBId}_${slot.index}`;
    ops.push((batch) =>
      batch.set(doc(db, 'boards', boardId, 'occurrences', occId), {
        occurrenceId: occId,
        boardId,
        seriesId: seriesBId,
        index: slot.index,
        scheduledAtIso: slot.scheduledAtIso,
        scheduledMs: slot.scheduledMs,
        dayNumber: slot.dayNumber,
        completed: false,
        updatedAt: serverTimestamp(),
      })
    );
  }

  // Seed 2 default inventory items: ITEM 1 and ITEM 2
  const item1Id = generateSafeId('itm', 10);
  const item2Id = generateSafeId('itm', 10);
  for (const [id, itemName] of [
    [item1Id, 'ITEM 1'],
    [item2Id, 'ITEM 2'],
  ] as const) {
    ops.push((batch) =>
      batch.set(doc(db, 'boards', boardId, 'inventory', id), {
        itemId: id,
        boardId,
        name: itemName,
        quantity: 0,
        totalNeeded: 0,
        used: 0,
        pending: 0,
        hasImage: false,
        createdByUid: user.uid,
        updatedByUid: user.uid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  ops.push(
    makeLogOp(
      boardId,
      'board_created',
      `Created "${cleanTitle}" with ${nameA} (${slotsA.length} every 8h) and ${nameB} (${slotsB.length} every 6h).`,
      user
    )
  );

  try {
    await commitBatches(ops);
    return boardId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}`);
  }
}

/**
 * Attempt to open a shared board referenced via ?boardId=<id>.
 * Returns { status: 'allowed', board } if the user is owner or authorized by verified email,
 * or { status: 'denied' } if the user needs to request access from the board owner.
 */
export async function joinSharedBoard(
  user: User,
  boardId: string
): Promise<{ status: 'allowed'; board: Board } | { status: 'denied' }> {
  if (!SCHEMA_LIMITS.ID_PATTERN.test(boardId) || boardId.length > SCHEMA_LIMITS.ID_MAX) {
    return { status: 'denied' };
  }
  try {
    const snap = await getDoc(doc(db, 'boards', boardId));
    if (!snap.exists()) return { status: 'denied' };
    const board = snap.data() as Board;
    const actorName = cleanDisplayName(user);
    const isOwner = board.ownerId === user.uid;

    if (!isOwner) {
      const memberRef = doc(db, 'boards', boardId, 'members', user.uid);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid: user.uid,
          displayName: actorName,
          role: 'member',
          joinedAt: serverTimestamp(),
        });
      }
    }

    const refDoc = doc(db, 'users', user.uid, 'boardRefs', boardId);
    const refSnap = await getDoc(refDoc);
    if (!refSnap.exists()) {
      await setDoc(refDoc, {
        boardId,
        title: clampString(board.title, SCHEMA_LIMITS.BOARD_TITLE_MAX),
        role: isOwner ? 'owner' : 'member',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (refSnap.data().title !== board.title) {
      await updateDoc(refDoc, {
        title: clampString(board.title, SCHEMA_LIMITS.BOARD_TITLE_MAX),
        updatedAt: serverTimestamp(),
      });
    }

    return { status: 'allowed', board };
  } catch {
    return { status: 'denied' };
  }
}

/**
 * Authorize a Google email address on a specific board (owner-only).
 */
export async function authorizeEmailOnBoard(
  user: User,
  boardId: string,
  rawEmail: string,
  label?: string
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address');
  }
  const cleanLabel = label ? clampString(label, SCHEMA_LIMITS.DISPLAY_NAME_MAX) : '';
  const ops: Array<(batch: WriteBatch) => void> = [];
  const docData: Record<string, unknown> = {
    email,
    authorizedByUid: user.uid,
    createdAt: serverTimestamp(),
  };
  if (cleanLabel) docData.label = cleanLabel;

  ops.push((batch) => batch.set(doc(db, 'boards', boardId, 'authorizedEmails', email), docData));
  ops.push(
    makeLogOp(
      boardId,
      'member_authorized',
      `Authorized ${email}${cleanLabel ? ` (${cleanLabel})` : ''} to access this board.`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}/authorizedEmails/${email}`);
  }
}

/**
 * Revoke a Google email address from a specific board (owner-only; instant loss of access).
 */
export async function revokeEmailOnBoard(
  user: User,
  boardId: string,
  rawEmail: string
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  const ops: Array<(batch: WriteBatch) => void> = [];
  ops.push((batch) => batch.delete(doc(db, 'boards', boardId, 'authorizedEmails', email)));
  ops.push(
    makeLogOp(
      boardId,
      'member_revoked',
      `Revoked access for ${email}.`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `boards/${boardId}/authorizedEmails/${email}`);
  }
}

/**
 * Submit an access request for a board link the visitor is not yet authorized to open.
 */
export async function submitAccessRequest(user: User, boardId: string): Promise<void> {
  if (!user.email || !user.emailVerified) {
    throw new Error('Verified Google email required');
  }
  const email = normalizeEmail(user.email);
  const reqRef = doc(db, 'boards', boardId, 'accessRequests', user.uid);
  const path = `boards/${boardId}/accessRequests/${user.uid}`;
  try {
    const existing = await getDoc(reqRef);
    if (existing.exists() && existing.data().status === 'denied') {
      await updateDoc(reqRef, {
        status: 'pending',
        displayName: cleanDisplayName(user),
        updatedAt: serverTimestamp(),
      });
    } else if (!existing.exists()) {
      await setDoc(reqRef, {
        uid: user.uid,
        email,
        displayName: cleanDisplayName(user),
        status: 'pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Cancel/withdraw a user's own pending access request.
 */
export async function cancelAccessRequest(user: User, boardId: string): Promise<void> {
  const path = `boards/${boardId}/accessRequests/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'boards', boardId, 'accessRequests', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Owner approves a pending access request (atomically adds email to allowlist + updates request + logs).
 */
export async function approveAccessRequest(
  user: User,
  boardId: string,
  req: AccessRequest
): Promise<void> {
  const email = normalizeEmail(req.email);
  const ops: Array<(batch: WriteBatch) => void> = [];
  ops.push((batch) =>
    batch.set(doc(db, 'boards', boardId, 'authorizedEmails', email), {
      email,
      label: clampString(req.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
      authorizedByUid: user.uid,
      createdAt: serverTimestamp(),
    })
  );
  ops.push((batch) =>
    batch.update(doc(db, 'boards', boardId, 'accessRequests', req.uid), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    })
  );
  ops.push(
    makeLogOp(
      boardId,
      'member_authorized',
      `Approved access request for ${req.displayName} (${email}).`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}/accessRequests/${req.uid}`);
  }
}

/**
 * Owner denies a pending access request.
 */
export async function denyAccessRequest(
  user: User,
  boardId: string,
  req: AccessRequest
): Promise<void> {
  const ops: Array<(batch: WriteBatch) => void> = [];
  ops.push((batch) =>
    batch.update(doc(db, 'boards', boardId, 'accessRequests', req.uid), {
      status: 'denied',
      updatedAt: serverTimestamp(),
    })
  );
  ops.push(
    makeLogOp(
      boardId,
      'access_denied',
      `Denied access request for ${req.displayName} (${req.email}).`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `boards/${boardId}/accessRequests/${req.uid}`);
  }
}

/**
 * Admin global directory: add an authorized Google email (gabrielrengifo211@gmail.com only).
 */
export async function addGlobalAuthorizedEmail(
  user: User,
  rawEmail: string,
  label?: string,
  alsoApplyToBoardIds: string[] = []
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address');
  }
  const cleanLabel = label ? clampString(label, SCHEMA_LIMITS.DISPLAY_NAME_MAX) : '';
  const data: Record<string, unknown> = {
    email,
    addedByUid: user.uid,
    createdAt: serverTimestamp(),
  };
  if (cleanLabel) data.label = cleanLabel;

  try {
    await setDoc(doc(db, 'globalAuthorized', email), data);
    for (const boardId of alsoApplyToBoardIds) {
      await authorizeEmailOnBoard(user, boardId, email, cleanLabel);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `globalAuthorized/${email}`);
  }
}

/**
 * Admin global directory: remove an authorized Google email (optionally revoke across admin-owned boards).
 */
export async function removeGlobalAuthorizedEmail(
  user: User,
  rawEmail: string,
  revokeFromBoardIds: string[] = []
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  try {
    await deleteDoc(doc(db, 'globalAuthorized', email));
    for (const boardId of revokeFromBoardIds) {
      await revokeEmailOnBoard(user, boardId, email);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `globalAuthorized/${email}`);
  }
}

/**
 * Toggle a single occurrence checkbox and write an atomic immutable audit log entry.
 * Supports either simple completion (without displaying a specific time) or custom recorded completion time.
 */
export async function toggleOccurrenceCompletion(
  user: User,
  boardId: string,
  occurrence: Occurrence,
  seriesName: string,
  nextCompleted: boolean,
  options?: {
    completedAtMs?: number;
    completedTimeRecorded?: boolean;
  }
): Promise<void> {
  const path = `boards/${boardId}/occurrences/${occurrence.occurrenceId}`;
  const occRef = doc(db, 'boards', boardId, 'occurrences', occurrence.occurrenceId);
  const timeLabel = formatDateTimeCompact(occurrence.scheduledMs);
  const ops: Array<(batch: WriteBatch) => void> = [];

  if (nextCompleted) {
    const safeCompletedMs = Math.max(
      1,
      Math.round(
        typeof options?.completedAtMs === 'number' && Number.isFinite(options.completedAtMs)
          ? options.completedAtMs
          : Date.now()
      )
    );
    const recordedTime = options?.completedTimeRecorded !== false;
    ops.push((batch) =>
      batch.update(occRef, {
        completed: true,
        completedAt: serverTimestamp(),
        completedAtMs: safeCompletedMs,
        completedTimeRecorded: recordedTime,
        completedByUid: user.uid,
        completedByName: cleanDisplayName(user),
        updatedAt: serverTimestamp(),
      })
    );
    const doneSummary = recordedTime
      ? `Marked "${seriesName}" (${timeLabel}) as done at ${formatDateTimeCompact(safeCompletedMs)}.`
      : `Marked "${seriesName}" (${timeLabel}) as completed.`;
    ops.push(
      makeLogOp(
        boardId,
        'occurrence_completed',
        doneSummary,
        user,
        { seriesId: occurrence.seriesId, occurrenceId: occurrence.occurrenceId }
      )
    );
  } else {
    ops.push((batch) =>
      batch.update(occRef, {
        completed: false,
        completedAt: deleteField(),
        completedAtMs: deleteField(),
        completedTimeRecorded: deleteField(),
        completedByUid: deleteField(),
        completedByName: deleteField(),
        updatedAt: serverTimestamp(),
      })
    );
    ops.push(
      makeLogOp(
        boardId,
        'occurrence_unchecked',
        `Reopened "${seriesName}" (${timeLabel}).`,
        user,
        { seriesId: occurrence.seriesId, occurrenceId: occurrence.occurrenceId }
      )
    );
  }

  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Update only the recorded completion time / simple-vs-timed flag on an already-completed occurrence.
 */
export async function updateOccurrenceCompletionMeta(
  user: User,
  boardId: string,
  occurrence: Occurrence,
  seriesName: string,
  completedTimeRecorded: boolean,
  completedAtMs?: number
): Promise<void> {
  const path = `boards/${boardId}/occurrences/${occurrence.occurrenceId}`;
  const occRef = doc(db, 'boards', boardId, 'occurrences', occurrence.occurrenceId);
  const safeCompletedMs = Math.max(
    1,
    Math.round(
      typeof completedAtMs === 'number' && Number.isFinite(completedAtMs)
        ? completedAtMs
        : occurrence.completedAtMs ?? Date.now()
    )
  );
  const timeLabel = formatDateTimeCompact(occurrence.scheduledMs);
  const summary = completedTimeRecorded
    ? `Updated completion time for "${seriesName}" (${timeLabel}) to ${formatDateTimeCompact(safeCompletedMs)}.`
    : `Set "${seriesName}" (${timeLabel}) as completed without a specific time.`;

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.update(occRef, {
        completed: true,
        completedAt: serverTimestamp(),
        completedAtMs: safeCompletedMs,
        completedTimeRecorded,
        completedByUid: user.uid,
        completedByName: cleanDisplayName(user),
        updatedAt: serverTimestamp(),
      }),
    makeLogOp(boardId, 'occurrence_completed', summary, user, {
      seriesId: occurrence.seriesId,
      occurrenceId: occurrence.occurrenceId,
    }),
  ];

  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Reschedule a single occurrence or prospectively shift it together with all subsequent
 * uncompleted occurrences in the same series by the exact same time offset.
 */
export async function rescheduleOccurrence(
  user: User,
  board: Board,
  occurrence: Occurrence,
  seriesName: string,
  newDateTimeInput: string,
  scope: 'single' | 'future',
  allOccurrences: Occurrence[]
): Promise<{ updatedCount: number; deltaMs: number }> {
  const cleanIso = normalizeDateTimeIso(newDateTimeInput);
  if (!SCHEMA_LIMITS.ISO_DATETIME_PATTERN.test(cleanIso)) {
    throw new Error('Invalid date/time format.');
  }
  const newDate = parseLocalDateTime(cleanIso);
  const newScheduledMs = Math.max(1, Math.round(newDate.getTime()));
  const deltaMs = newScheduledMs - occurrence.scheduledMs;
  const boardStartMs = parseLocalDateTime(board.startDateIso).getTime();

  const targets: Occurrence[] = [occurrence];
  if (scope === 'future') {
    const sameSeriesSorted = allOccurrences
      .filter((o) => o.seriesId === occurrence.seriesId)
      .slice()
      .sort((a, b) => (a.scheduledMs !== b.scheduledMs ? a.scheduledMs - b.scheduledMs : a.index - b.index));
    const startIdx = sameSeriesSorted.findIndex((o) => o.occurrenceId === occurrence.occurrenceId);
    if (startIdx >= 0) {
      for (let i = startIdx + 1; i < sameSeriesSorted.length; i++) {
        const candidate = sameSeriesSorted[i];
        if (!candidate.completed) {
          targets.push(candidate);
        }
      }
    }
  }

  const ops: Array<(batch: WriteBatch) => void> = [];
  for (const target of targets) {
    const targetMs =
      target.occurrenceId === occurrence.occurrenceId
        ? newScheduledMs
        : Math.max(1, Math.round(target.scheduledMs + deltaMs));
    const targetIso =
      target.occurrenceId === occurrence.occurrenceId
        ? cleanIso
        : toLocalDateTimeIso(new Date(targetMs));
    const dayOffset = Math.floor((targetMs - boardStartMs) / MS_PER_DAY);
    const dayNumber = clampInt(dayOffset + 1, 1, SCHEMA_LIMITS.DURATION_MAX);
    const occRef = doc(db, 'boards', board.boardId, 'occurrences', target.occurrenceId);
    ops.push((batch) =>
      batch.update(occRef, {
        scheduledAtIso: targetIso,
        scheduledMs: targetMs,
        dayNumber,
        updatedAt: serverTimestamp(),
      })
    );
  }

  const oldLabel = formatDateTimeCompact(occurrence.scheduledMs);
  const newLabel = formatDateTimeCompact(newScheduledMs);
  const summary =
    scope === 'future' && targets.length > 1
      ? `Rescheduled "${seriesName}" from ${oldLabel} to ${newLabel} and shifted ${targets.length - 1} future events.`
      : `Rescheduled "${seriesName}" from ${oldLabel} to ${newLabel}.`;

  ops.push(
    makeLogOp(board.boardId, 'occurrence_rescheduled', summary, user, {
      seriesId: occurrence.seriesId,
      occurrenceId: occurrence.occurrenceId,
    })
  );

  try {
    await commitBatches(ops);
    return { updatedCount: targets.length, deltaMs };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `boards/${board.boardId}/occurrences/${occurrence.occurrenceId}`
    );
  }
}

/**
 * Create a new independent event series and auto-generate its occurrence cells.
 */
export async function createEventSeries(
  user: User,
  board: Board,
  input: SeriesFormInput
): Promise<string> {
  const seriesId = generateSafeId('ser', 10);
  const name = clampString(input.name, SCHEMA_LIMITS.SERIES_NAME_MAX);
  const intervalHours = Math.max(
    SCHEMA_LIMITS.INTERVAL_MIN,
    Math.min(SCHEMA_LIMITS.INTERVAL_MAX, Number(input.intervalHours) || 8)
  );
  const startDateIso = normalizeDateTimeIso(input.startDateIso);
  const durationDays = clampInt(input.durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const colorHex = SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(input.colorHex) ? input.colorHex : '#2563eb';
  const reminderOffsetMinutes = clampInt(
    input.reminderOffsetMinutes,
    SCHEMA_LIMITS.REMINDER_OFFSET_MIN,
    SCHEMA_LIMITS.REMINDER_OFFSET_MAX
  );

  const slots = computeOccurrenceSlots(startDateIso, intervalHours, durationDays, board.startDateIso);
  const ops: Array<(batch: WriteBatch) => void> = [];

  const description = input.description ? clampString(input.description, SCHEMA_LIMITS.SERIES_DESCRIPTION_MAX) : '';
  const category = input.category ? clampString(input.category, SCHEMA_LIMITS.SERIES_CATEGORY_MAX) : '';
  const location = input.location ? clampString(input.location, SCHEMA_LIMITS.SERIES_LOCATION_MAX) : '';
  const responsible = input.responsible ? clampString(input.responsible, SCHEMA_LIMITS.SERIES_RESPONSIBLE_MAX) : '';
  const priority = normalizePriority(input.priority);

  const seriesPayload: Record<string, unknown> = {
    seriesId,
    boardId: board.boardId,
    name,
    intervalHours,
    startDateIso,
    durationDays,
    colorHex,
    reminderEnabled: Boolean(input.reminderEnabled),
    reminderOffsetMinutes,
    occurrenceCount: slots.length,
    priority,
    createdByUid: user.uid,
    createdByName: cleanDisplayName(user),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (description) seriesPayload.description = description;
  if (category) seriesPayload.category = category;
  if (location) seriesPayload.location = location;
  if (responsible) seriesPayload.responsible = responsible;

  ops.push((batch) =>
    batch.set(doc(db, 'boards', board.boardId, 'series', seriesId), seriesPayload)
  );

  for (const slot of slots) {
    const occId = `${seriesId}_${slot.index}`;
    ops.push((batch) =>
      batch.set(doc(db, 'boards', board.boardId, 'occurrences', occId), {
        occurrenceId: occId,
        boardId: board.boardId,
        seriesId,
        index: slot.index,
        scheduledAtIso: slot.scheduledAtIso,
        scheduledMs: slot.scheduledMs,
        dayNumber: slot.dayNumber,
        completed: false,
        updatedAt: serverTimestamp(),
      })
    );
  }

  ops.push(
    makeLogOp(
      board.boardId,
      'series_created',
      `Added series "${name}" (${slots.length} events, every ${intervalHours}h for ${durationDays}d).`,
      user,
      { seriesId }
    )
  );

  try {
    await commitBatches(ops);
    return seriesId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${board.boardId}/series/${seriesId}`);
  }
}

/**
 * Update an existing event series.
 * - If only metadata changed (name, color, reminders): single doc write (quota efficient!).
 * - If interval, start, or duration changed:
 *   1. Archives every completed occurrence of the edited series into completedArchive so it stays visible on the board.
 *   2. If start date/time changed and shiftEntireBoard !== false, retroactively shifts the board start date
 *      (for owners), all other series' start dates, and all other series' occurrences while preserving their completion states.
 *   3. Regenerates occurrence cells cleanly for the edited series using fresh IDs (no delete+set collision).
 */
export async function updateEventSeries(
  user: User,
  board: Board,
  existing: EventSeries,
  input: SeriesFormInput
): Promise<{ archivedCount: number; shiftedBoard: boolean }> {
  const name = clampString(input.name, SCHEMA_LIMITS.SERIES_NAME_MAX);
  const intervalHours = Math.max(
    SCHEMA_LIMITS.INTERVAL_MIN,
    Math.min(SCHEMA_LIMITS.INTERVAL_MAX, Number(input.intervalHours) || existing.intervalHours)
  );
  const startDateIso = normalizeDateTimeIso(input.startDateIso);
  const durationDays = clampInt(input.durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const colorHex = SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(input.colorHex) ? input.colorHex : existing.colorHex;
  const reminderOffsetMinutes = clampInt(
    input.reminderOffsetMinutes,
    SCHEMA_LIMITS.REMINDER_OFFSET_MIN,
    SCHEMA_LIMITS.REMINDER_OFFSET_MAX
  );

  const description = input.description ? clampString(input.description, SCHEMA_LIMITS.SERIES_DESCRIPTION_MAX) : '';
  const category = input.category ? clampString(input.category, SCHEMA_LIMITS.SERIES_CATEGORY_MAX) : '';
  const location = input.location ? clampString(input.location, SCHEMA_LIMITS.SERIES_LOCATION_MAX) : '';
  const responsible = input.responsible ? clampString(input.responsible, SCHEMA_LIMITS.SERIES_RESPONSIBLE_MAX) : '';
  const priority = normalizePriority(input.priority);

  const metaChanged =
    description !== (existing.description ?? '') ||
    category !== (existing.category ?? '') ||
    location !== (existing.location ?? '') ||
    responsible !== (existing.responsible ?? '') ||
    priority !== normalizePriority(existing.priority);

  const startDateChanged = startDateIso !== existing.startDateIso;
  const scheduleChanged =
    intervalHours !== existing.intervalHours ||
    startDateChanged ||
    durationDays !== existing.durationDays;

  const seriesRef = doc(db, 'boards', board.boardId, 'series', existing.seriesId);
  const isPureRename =
    !scheduleChanged &&
    !metaChanged &&
    name !== existing.name &&
    colorHex === existing.colorHex &&
    Boolean(input.reminderEnabled) === existing.reminderEnabled &&
    reminderOffsetMinutes === existing.reminderOffsetMinutes;

  try {
    if (!scheduleChanged) {
      const ops: Array<(batch: WriteBatch) => void> = [];
      if (isPureRename) {
        ops.push((batch) =>
          batch.update(seriesRef, {
            name,
            updatedAt: serverTimestamp(),
          })
        );
        ops.push(
          makeLogOp(
            board.boardId,
            'series_renamed',
            `Renamed "${existing.name}" to "${name}".`,
            user,
            { seriesId: existing.seriesId }
          )
        );
      } else {
        ops.push((batch) =>
          batch.update(seriesRef, {
            name,
            colorHex,
            reminderEnabled: Boolean(input.reminderEnabled),
            reminderOffsetMinutes,
            priority,
            description: description ? description : deleteField(),
            category: category ? category : deleteField(),
            location: location ? location : deleteField(),
            responsible: responsible ? responsible : deleteField(),
            updatedAt: serverTimestamp(),
          })
        );
        ops.push(
          makeLogOp(
            board.boardId,
            'series_updated',
            `Updated "${name}" properties or reminder settings.`,
            user,
            { seriesId: existing.seriesId }
          )
        );
      }
      await commitBatches(ops);
      return { archivedCount: 0, shiftedBoard: false };
    }

    const oldStartMs = parseLocalDateTime(existing.startDateIso).getTime();
    const newStartMs = parseLocalDateTime(startDateIso).getTime();
    const deltaMs = newStartMs - oldStartMs;
    const shouldShiftBoard = startDateChanged && input.shiftEntireBoard !== false && deltaMs !== 0;

    const oldBoardStartMs = parseLocalDateTime(board.startDateIso).getTime();
    const effectiveBoardStartMs = shouldShiftBoard ? oldBoardStartMs + deltaMs : oldBoardStartMs;
    const effectiveBoardStartIso = toLocalDateTimeIso(new Date(effectiveBoardStartMs));

    const archiveOps: Array<(batch: WriteBatch) => void> = [];
    const deleteOps: Array<(batch: WriteBatch) => void> = [];
    const shiftOps: Array<(batch: WriteBatch) => void> = [];
    const createOps: Array<(batch: WriteBatch) => void> = [];
    const actorFallbackName = cleanDisplayName(user);
    let archivedCount = 0;
    let maxDay = board.durationDays;

    // Fetch occurrences (all board occurrences if shifting whole board, else only this series)
    const occSnap = shouldShiftBoard
      ? await getDocs(collection(db, 'boards', board.boardId, 'occurrences'))
      : await getDocs(
          query(
            collection(db, 'boards', board.boardId, 'occurrences'),
            where('seriesId', '==', existing.seriesId)
          )
        );

    if (shouldShiftBoard) {
      const allSeriesSnap = await getDocs(collection(db, 'boards', board.boardId, 'series'));
      for (const sDoc of allSeriesSnap.docs) {
        if (sDoc.id === existing.seriesId) continue;
        const sData = sDoc.data() as EventSeries;
        const shiftedSeriesStartMs = parseLocalDateTime(sData.startDateIso).getTime() + deltaMs;
        const shiftedSeriesStartIso = toLocalDateTimeIso(new Date(shiftedSeriesStartMs));
        shiftOps.push((batch) =>
          batch.update(sDoc.ref, {
            startDateIso: shiftedSeriesStartIso,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const d of occSnap.docs) {
      const occ = d.data() as Occurrence;
      if (occ.seriesId === existing.seriesId) {
        if (occ.completed) {
          const archiveId = generateSafeId('arc', 14);
          const safeUid =
            occ.completedByUid && SCHEMA_LIMITS.ID_PATTERN.test(occ.completedByUid)
              ? occ.completedByUid
              : user.uid;
          const safeCompletedMs = Math.max(
            1,
            Math.round(occ.completedAtMs ?? occ.completedAt?.toMillis?.() ?? Date.now())
          );
          const safeCompletedByName =
            clampString(occ.completedByName || actorFallbackName, SCHEMA_LIMITS.DISPLAY_NAME_MAX) ||
            'Member';
          archiveOps.push((batch) =>
            batch.set(doc(db, 'boards', board.boardId, 'completedArchive', archiveId), {
              archiveId,
              boardId: board.boardId,
              seriesId: existing.seriesId,
              seriesName: clampString(existing.name, SCHEMA_LIMITS.SERIES_NAME_MAX) || 'Series',
              seriesColor: SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(existing.colorHex)
                ? existing.colorHex
                : '#2563eb',
              originalScheduledAtIso: normalizeDateTimeIso(occ.scheduledAtIso),
              originalScheduledMs: Math.max(1, Math.round(occ.scheduledMs)),
              originalDayNumber: clampInt(occ.dayNumber, 1, 31),
              completedAtMs: safeCompletedMs,
              completedByUid: safeUid,
              completedByName: safeCompletedByName,
              archivedByUid: user.uid,
              archivedAt: serverTimestamp(),
              reason: startDateChanged ? 'start_shifted' : 'rescheduled',
            })
          );
          archivedCount += 1;
        }
        deleteOps.push((batch) => batch.delete(d.ref));
      } else if (shouldShiftBoard) {
        const shiftedOccMs = Math.max(1, Math.round(occ.scheduledMs + deltaMs));
        const shiftedOccIso = toLocalDateTimeIso(new Date(shiftedOccMs));
        const dayOffset = Math.floor((shiftedOccMs - effectiveBoardStartMs) / MS_PER_DAY);
        const shiftedDayNumber = clampInt(dayOffset + 1, 1, 31);
        if (shiftedDayNumber > maxDay) maxDay = shiftedDayNumber;
        shiftOps.push((batch) =>
          batch.update(d.ref, {
            scheduledAtIso: shiftedOccIso,
            scheduledMs: shiftedOccMs,
            dayNumber: shiftedDayNumber,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    const slots = computeOccurrenceSlots(
      startDateIso,
      intervalHours,
      durationDays,
      effectiveBoardStartIso
    );
    for (const slot of slots) {
      if (slot.dayNumber > maxDay) maxDay = slot.dayNumber;
    }

    if (shouldShiftBoard && board.ownerId === user.uid) {
      const nextDurationDays = clampInt(
        Math.max(board.durationDays, maxDay),
        SCHEMA_LIMITS.DURATION_MIN,
        SCHEMA_LIMITS.DURATION_MAX
      );
      shiftOps.push((batch) =>
        batch.update(doc(db, 'boards', board.boardId), {
          startDateIso: effectiveBoardStartIso,
          durationDays: nextDurationDays,
          updatedAt: serverTimestamp(),
        })
      );
    }

    createOps.push((batch) =>
      batch.update(seriesRef, {
        name,
        intervalHours,
        startDateIso,
        durationDays,
        colorHex,
        reminderEnabled: Boolean(input.reminderEnabled),
        reminderOffsetMinutes,
        priority,
        description: description ? description : deleteField(),
        category: category ? category : deleteField(),
        location: location ? location : deleteField(),
        responsible: responsible ? responsible : deleteField(),
        occurrenceCount: slots.length,
        updatedAt: serverTimestamp(),
      })
    );

    // Use a fresh generation suffix so regenerated docs never collide with delete() of old docs
    const genSuffix = generateSafeId('g', 4).slice(2);
    for (const slot of slots) {
      const occId = `${existing.seriesId}_${genSuffix}_${slot.index}`;
      createOps.push((batch) =>
        batch.set(doc(db, 'boards', board.boardId, 'occurrences', occId), {
          occurrenceId: occId,
          boardId: board.boardId,
          seriesId: existing.seriesId,
          index: slot.index,
          scheduledAtIso: slot.scheduledAtIso,
          scheduledMs: Math.max(1, Math.round(slot.scheduledMs)),
          dayNumber: slot.dayNumber,
          completed: false,
          updatedAt: serverTimestamp(),
        })
      );
    }

    const summaryParts = [
      shouldShiftBoard
        ? `Shifted board schedule with "${name}" (${slots.length} events, every ${intervalHours}h for ${durationDays}d)`
        : `Rescheduled "${name}" to every ${intervalHours}h for ${durationDays}d (${slots.length} events)`,
    ];
    if (archivedCount > 0) {
      summaryParts.push(`archived ${archivedCount} completed`);
    }
    const logOp = makeLogOp(
      board.boardId,
      'series_updated',
      `${summaryParts.join('; ')}.`,
      user,
      { seriesId: existing.seriesId }
    );

    await commitBatches([...archiveOps, ...deleteOps, ...shiftOps, ...createOps, logOp]);
    return { archivedCount, shiftedBoard: shouldShiftBoard };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `boards/${board.boardId}/series/${existing.seriesId}`);
  }
}

/**
 * Cascade-delete an event series and all of its occurrence cells, logging the deletion atomically.
 */
export async function deleteEventSeries(
  user: User,
  boardId: string,
  series: EventSeries
): Promise<void> {
  const path = `boards/${boardId}/series/${series.seriesId}`;
  try {
    const [occSnap, commentSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'boards', boardId, 'occurrences'), where('seriesId', '==', series.seriesId))
      ),
      getDocs(
        query(collection(db, 'boards', boardId, 'seriesComments'), where('seriesId', '==', series.seriesId))
      ),
    ]);
    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const d of occSnap.docs) {
      ops.push((batch) => batch.delete(d.ref));
    }
    for (const d of commentSnap.docs) {
      ops.push((batch) => batch.delete(d.ref));
    }
    ops.push((batch) => batch.delete(doc(db, 'boards', boardId, 'series', series.seriesId)));
    ops.push(
      makeLogOp(
        boardId,
        'series_deleted',
        `Deleted repeatable event "${series.name}" and ${occSnap.size} occurrences.`,
        user,
        { seriesId: series.seriesId }
      )
    );
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateBoardSettings(
  user: User,
  board: Board,
  updates: {
    title: string;
    startDateIso: string;
    durationDays: number;
    shareEnabled: boolean;
  }
): Promise<{ shiftedBoard: boolean }> {
  const path = `boards/${board.boardId}`;
  const cleanTitle = clampString(updates.title, SCHEMA_LIMITS.BOARD_TITLE_MAX) || board.title;
  const cleanStart = normalizeDateTimeIso(updates.startDateIso);
  const cleanDuration = clampInt(updates.durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const oldStartMs = parseLocalDateTime(board.startDateIso).getTime();
  const newStartMs = parseLocalDateTime(cleanStart).getTime();
  const deltaMs = newStartMs - oldStartMs;
  const shiftedBoard = cleanStart !== board.startDateIso && deltaMs !== 0;

  try {
    const ops: Array<(batch: WriteBatch) => void> = [];

    if (shiftedBoard) {
      const [seriesSnap, occSnap] = await Promise.all([
        getDocs(collection(db, 'boards', board.boardId, 'series')),
        getDocs(collection(db, 'boards', board.boardId, 'occurrences')),
      ]);
      for (const sDoc of seriesSnap.docs) {
        const sData = sDoc.data() as EventSeries;
        const shiftedSeriesStartMs = parseLocalDateTime(sData.startDateIso).getTime() + deltaMs;
        ops.push((batch) =>
          batch.update(sDoc.ref, {
            startDateIso: toLocalDateTimeIso(new Date(shiftedSeriesStartMs)),
            updatedAt: serverTimestamp(),
          })
        );
      }
      for (const oDoc of occSnap.docs) {
        const occ = oDoc.data() as Occurrence;
        const shiftedOccMs = Math.max(1, Math.round(occ.scheduledMs + deltaMs));
        const dayOffset = Math.floor((shiftedOccMs - newStartMs) / MS_PER_DAY);
        const shiftedDayNumber = clampInt(dayOffset + 1, 1, 31);
        ops.push((batch) =>
          batch.update(oDoc.ref, {
            scheduledAtIso: toLocalDateTimeIso(new Date(shiftedOccMs)),
            scheduledMs: shiftedOccMs,
            dayNumber: shiftedDayNumber,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    ops.push((batch) =>
      batch.update(doc(db, 'boards', board.boardId), {
        title: cleanTitle,
        startDateIso: cleanStart,
        durationDays: cleanDuration,
        shareEnabled: updates.shareEnabled,
        updatedAt: serverTimestamp(),
      })
    );

    ops.push((batch) =>
      batch.update(doc(db, 'users', user.uid, 'boardRefs', board.boardId), {
        title: cleanTitle,
        updatedAt: serverTimestamp(),
      })
    );

    ops.push(
      makeLogOp(
        board.boardId,
        'board_updated',
        shiftedBoard
          ? `Updated board "${cleanTitle}" and retroactively shifted schedule (${cleanDuration}d window).`
          : `Updated board "${cleanTitle}" (${cleanDuration}d window, sharing ${updates.shareEnabled ? 'on' : 'off'}).`,
        user
      )
    );

    await commitBatches(ops);
    return { shiftedBoard };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCompletedArchiveItem(boardId: string, archiveId: string): Promise<void> {
  const path = `boards/${boardId}/completedArchive/${archiveId}`;
  try {
    await deleteDoc(doc(db, 'boards', boardId, 'completedArchive', archiveId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCompletedArchive(
  boardId: string,
  items: CompletedArchiveItem[]
): Promise<void> {
  const path = `boards/${boardId}/completedArchive`;
  try {
    const ops = items.map(
      (item) => (batch: WriteBatch) =>
        batch.delete(doc(db, 'boards', boardId, 'completedArchive', item.archiveId))
    );
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeBoardMember(boardId: string, memberUid: string): Promise<void> {
  const path = `boards/${boardId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'boards', boardId, 'members', memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteBoardCascade(user: User, boardId: string): Promise<void> {
  const path = `boards/${boardId}`;
  try {
    const [
      seriesSnap,
      commentSnap,
      occSnap,
      memberSnap,
      archiveSnap,
      invSnap,
      invImgSnap,
      mediaSnap,
      emailSubSnap,
      msgSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'boards', boardId, 'series')),
      getDocs(collection(db, 'boards', boardId, 'seriesComments')),
      getDocs(collection(db, 'boards', boardId, 'occurrences')),
      getDocs(collection(db, 'boards', boardId, 'members')),
      getDocs(collection(db, 'boards', boardId, 'completedArchive')),
      getDocs(collection(db, 'boards', boardId, 'inventory')),
      getDocs(collection(db, 'boards', boardId, 'inventoryImages')),
      getDocs(collection(db, 'boards', boardId, 'media')),
      getDocs(collection(db, 'boards', boardId, 'emailSubscriptions')),
      getDocs(collection(db, 'boards', boardId, 'ownerMessages')),
    ]);
    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const d of occSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of commentSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of archiveSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of invImgSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of invSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of mediaSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of emailSubSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of msgSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of seriesSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of memberSnap.docs) ops.push((batch) => batch.delete(d.ref));
    ops.push((batch) => batch.delete(doc(db, 'users', user.uid, 'boardRefs', boardId)));
    ops.push((batch) => batch.delete(doc(db, 'boards', boardId)));
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Seed the 2 default inventory items (ITEM 1 and ITEM 2) on an existing board.
 */
export async function seedDefaultInventoryItems(user: User, boardId: string): Promise<void> {
  const actorName = cleanDisplayName(user);
  const item1Id = generateSafeId('itm', 10);
  const item2Id = generateSafeId('itm', 10);
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const [id, itemName] of [
    [item1Id, 'ITEM 1'],
    [item2Id, 'ITEM 2'],
  ] as const) {
    ops.push((batch) =>
      batch.set(doc(db, 'boards', boardId, 'inventory', id), {
        itemId: id,
        boardId,
        name: itemName,
        quantity: 0,
        totalNeeded: 0,
        used: 0,
        pending: 0,
        hasImage: false,
        createdByUid: user.uid,
        updatedByUid: user.uid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  ops.push(
    makeLogOp(
      boardId,
      'inventory_created',
      'Initialized default inventory items: ITEM 1 and ITEM 2.',
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}/inventory`);
  }
}

/**
 * Create a new inventory item with optional compressed image stored in inventoryImages/{itemId}.
 */
export async function createInventoryItem(
  user: User,
  boardId: string,
  input: InventoryItemFormInput
): Promise<string> {
  const itemId = generateSafeId('itm', 10);
  const actorName = cleanDisplayName(user);
  const name = clampString(input.name, SCHEMA_LIMITS.INVENTORY_NAME_MAX) || 'ITEM';
  const quantity = clampInt(Number(input.quantity) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const totalNeeded = clampInt(Number(input.totalNeeded) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const used = clampInt(Number(input.used) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const pending = clampInt(Number(input.pending) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const unit = input.unit ? clampString(input.unit, SCHEMA_LIMITS.INVENTORY_UNIT_MAX) : '';
  const category = input.category ? clampString(input.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) : '';
  const notes = input.notes ? clampString(input.notes, SCHEMA_LIMITS.INVENTORY_NOTES_MAX) : '';
  const hasMinStock =
    input.minStock !== null &&
    input.minStock !== undefined &&
    Number.isFinite(Number(input.minStock));
  const minStock = hasMinStock
    ? clampInt(Number(input.minStock), 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX)
    : null;
  const validImage =
    typeof input.imageDataUrl === 'string' &&
    input.imageDataUrl.length <= SCHEMA_LIMITS.ITEM_IMAGE_MAX_LEN &&
    SCHEMA_LIMITS.IMAGE_DATA_URL_PATTERN.test(input.imageDataUrl)
      ? input.imageDataUrl
      : null;

  const payload: Record<string, unknown> = {
    itemId,
    boardId,
    name,
    quantity,
    totalNeeded,
    used,
    pending,
    hasImage: validImage !== null,
    createdByUid: user.uid,
    updatedByUid: user.uid,
    updatedByName: actorName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (unit) payload.unit = unit;
  if (category) payload.category = category;
  if (notes) payload.notes = notes;
  if (minStock !== null) payload.minStock = minStock;

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.set(doc(db, 'boards', boardId, 'inventory', itemId), payload),
  ];
  if (validImage) {
    ops.push((batch) =>
      batch.set(doc(db, 'boards', boardId, 'inventoryImages', itemId), {
        itemId,
        boardId,
        dataUrl: validImage,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      })
    );
  }
  ops.push(
    makeLogOp(
      boardId,
      'inventory_created',
      `Added inventory item "${name}" (qty ${quantity}, pending ${pending}).`,
      user
    )
  );

  try {
    await commitBatches(ops);
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}/inventory/${itemId}`);
  }
}

/**
 * Update an existing inventory item and optionally replace or remove its image.
 */
export async function updateInventoryItem(
  user: User,
  boardId: string,
  existing: InventoryItem,
  input: InventoryItemFormInput
): Promise<void> {
  const actorName = cleanDisplayName(user);
  const name = clampString(input.name, SCHEMA_LIMITS.INVENTORY_NAME_MAX) || existing.name;
  const quantity = clampInt(Number(input.quantity) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const totalNeeded = clampInt(Number(input.totalNeeded) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const used = clampInt(Number(input.used) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const pending = clampInt(Number(input.pending) || 0, 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX);
  const unit = input.unit ? clampString(input.unit, SCHEMA_LIMITS.INVENTORY_UNIT_MAX) : '';
  const category = input.category ? clampString(input.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) : '';
  const notes = input.notes ? clampString(input.notes, SCHEMA_LIMITS.INVENTORY_NOTES_MAX) : '';
  const hasMinStock =
    input.minStock !== null &&
    input.minStock !== undefined &&
    Number.isFinite(Number(input.minStock));
  const minStock = hasMinStock
    ? clampInt(Number(input.minStock), 0, SCHEMA_LIMITS.INVENTORY_QTY_MAX)
    : null;

  const validImage =
    typeof input.imageDataUrl === 'string' &&
    input.imageDataUrl.length <= SCHEMA_LIMITS.ITEM_IMAGE_MAX_LEN &&
    SCHEMA_LIMITS.IMAGE_DATA_URL_PATTERN.test(input.imageDataUrl)
      ? input.imageDataUrl
      : null;

  const nextHasImage = input.imageChanged ? validImage !== null : existing.hasImage;
  const updates: Record<string, unknown> = {
    name,
    quantity,
    totalNeeded,
    used,
    pending,
    hasImage: nextHasImage,
    updatedByUid: user.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
    unit: unit ? unit : deleteField(),
    category: category ? category : deleteField(),
    notes: notes ? notes : deleteField(),
    minStock: minStock !== null ? minStock : deleteField(),
  };

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.update(doc(db, 'boards', boardId, 'inventory', existing.itemId), updates),
  ];

  if (input.imageChanged) {
    const imgRef = doc(db, 'boards', boardId, 'inventoryImages', existing.itemId);
    if (validImage) {
      ops.push((batch) =>
        batch.set(imgRef, {
          itemId: existing.itemId,
          boardId,
          dataUrl: validImage,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        })
      );
    } else if (existing.hasImage) {
      ops.push((batch) => batch.delete(imgRef));
    }
  }

  ops.push(
    makeLogOp(
      boardId,
      'inventory_updated',
      `Updated inventory item "${name}" (qty ${quantity}, pending ${pending}).`,
      user
    )
  );

  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `boards/${boardId}/inventory/${existing.itemId}`);
  }
}

/**
 * Fast atomic counter adjustment for quantity/totalNeeded/used/pending (+/- buttons).
 * Uses Firestore increment() so concurrent offline edits merge instead of overwriting.
 */
export async function adjustInventoryCounter(
  user: User,
  boardId: string,
  item: InventoryItem,
  field: 'quantity' | 'totalNeeded' | 'used' | 'pending',
  delta: number
): Promise<void> {
  const safeDelta = Math.round(delta);
  if (!Number.isFinite(safeDelta) || safeDelta === 0) return;
  const currentVal = Number(item[field] ?? 0) || 0;
  const projected = currentVal + safeDelta;
  if (projected < 0 || projected > SCHEMA_LIMITS.INVENTORY_QTY_MAX) return;
  const actorName = cleanDisplayName(user);
  const path = `boards/${boardId}/inventory/${item.itemId}`;
  const sign = safeDelta > 0 ? `+${safeDelta}` : String(safeDelta);
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.update(doc(db, path), {
        [field]: increment(safeDelta),
        updatedByUid: user.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      }),
    makeLogOp(
      boardId,
      'inventory_updated',
      `Adjusted "${item.name}" ${field} by ${sign}.`,
      user
    ),
  ];

  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryItem(
  user: User,
  boardId: string,
  item: InventoryItem
): Promise<void> {
  const path = `boards/${boardId}/inventory/${item.itemId}`;
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.delete(doc(db, path)),
  ];
  if (item.hasImage) {
    ops.push((batch) => batch.delete(doc(db, 'boards', boardId, 'inventoryImages', item.itemId)));
  }
  ops.push(
    makeLogOp(
      boardId,
      'inventory_deleted',
      `Deleted inventory item "${item.name}".`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Save or replace a board's profile avatar or banner image (owner-only).
 */
export async function saveBoardMedia(
  user: User,
  boardId: string,
  slot: BoardMediaSlot,
  dataUrl: string
): Promise<void> {
  if (
    dataUrl.length > SCHEMA_LIMITS.BOARD_MEDIA_MAX_LEN ||
    !SCHEMA_LIMITS.IMAGE_DATA_URL_PATTERN.test(dataUrl)
  ) {
    throw new Error('Invalid or oversized image data.');
  }
  const path = `boards/${boardId}/media/${slot}`;
  try {
    await setDoc(doc(db, path), {
      slot,
      boardId,
      dataUrl,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBoardMedia(boardId: string, slot: BoardMediaSlot): Promise<void> {
  const path = `boards/${boardId}/media/${slot}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribe or unsubscribe an authorized Google email for next-event reminder emails.
 */
export async function setEmailSubscription(
  boardId: string,
  rawEmail: string,
  subscribed: boolean,
  displayName?: string
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address');
  }
  const path = `boards/${boardId}/emailSubscriptions/${email}`;
  const ref = doc(db, path);
  const cleanName = displayName ? clampString(displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX) : '';
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        email,
        boardId,
        subscribed,
        updatedAt: serverTimestamp(),
      };
      if (cleanName) payload.displayName = cleanName;
      await setDoc(ref, payload);
    } else {
      const updates: Record<string, unknown> = {
        subscribed,
        updatedAt: serverTimestamp(),
      };
      if (cleanName) updates.displayName = cleanName;
      await updateDoc(ref, updates);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Record timestamp of last reminder sent to an email and append an audit log entry.
 */
export async function markEmailReminderSent(
  user: User,
  boardId: string,
  recipients: string[],
  nextEventName: string
): Promise<void> {
  const nowMs = Date.now();
  const ops: Array<(batch: WriteBatch) => void> = [];
  for (const rawEmail of recipients) {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmailAddress(email)) continue;
    const ref = doc(db, 'boards', boardId, 'emailSubscriptions', email);
    ops.push((batch) =>
      batch.set(
        ref,
        {
          email,
          boardId,
          subscribed: true,
          lastSentAtMs: nowMs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  }
  ops.push(
    makeLogOp(
      boardId,
      'email_reminder_sent',
      `Sent next-event email reminder for "${clampString(nextEventName, 60)}" to ${recipients.length} account(s).`,
      user
    )
  );
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${boardId}/emailSubscriptions`);
  }
}

/**
 * Save a user's message to the board owner inside Firestore (strictly rate-limited 1 / 12h by security rules).
 */
export async function saveOwnerMessage(
  user: User,
  boardId: string,
  subject: string,
  body: string,
  deliveryStatus: 'sent' | 'saved_only'
): Promise<void> {
  if (!user.email || !user.emailVerified) {
    throw new Error('Verified Google email required.');
  }
  const cleanSubject = clampString(subject, 100);
  const cleanBody = clampString(body, 1000);
  const senderEmail = normalizeEmail(user.email);
  const senderName = cleanDisplayName(user);
  const path = `boards/${boardId}/ownerMessages/${user.uid}`;
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.set(doc(db, path), {
        senderUid: user.uid,
        boardId,
        senderEmail,
        senderName,
        subject: cleanSubject,
        body: cleanBody,
        deliveryStatus,
        sentAtMs: Date.now(),
        sentAt: serverTimestamp(),
      }),
    makeLogOp(
      boardId,
      'owner_message_sent',
      `Sent a message to the board owner: "${cleanSubject}".`,
      user
    ),
  ];
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Add a single custom event occurrence to an existing series without regenerating the series.
 */
export async function addSingleOccurrence(
  user: User,
  board: Board,
  series: EventSeries,
  scheduledDateTimeInput: string,
  existingOccurrences: Occurrence[]
): Promise<string> {
  const cleanIso = normalizeDateTimeIso(scheduledDateTimeInput);
  const scheduledDate = parseLocalDateTime(cleanIso);
  const scheduledMs = Math.max(1, Math.round(scheduledDate.getTime()));
  const boardStartMs = parseLocalDateTime(board.startDateIso).getTime();
  const dayOffset = Math.floor((scheduledMs - boardStartMs) / MS_PER_DAY);
  const dayNumber = clampInt(dayOffset + 1, 1, SCHEMA_LIMITS.DURATION_MAX);

  // Pick a valid unique index within [0, 249]
  const usedIndices = new Set(
    existingOccurrences
      .filter((o) => o.seriesId === series.seriesId)
      .map((o) => o.index)
  );
  let nextIndex = 0;
  for (let i = 0; i < SCHEMA_LIMITS.MAX_OCCURRENCES_PER_SERIES; i++) {
    if (!usedIndices.has(i)) {
      nextIndex = i;
      break;
    }
  }

  const occId = generateSafeId('occ', 12);
  const timeLabel = formatDateTimeCompact(scheduledMs);
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.set(doc(db, 'boards', board.boardId, 'occurrences', occId), {
        occurrenceId: occId,
        boardId: board.boardId,
        seriesId: series.seriesId,
        index: nextIndex,
        scheduledAtIso: cleanIso,
        scheduledMs,
        dayNumber,
        completed: false,
        updatedAt: serverTimestamp(),
      }),
    makeLogOp(
      board.boardId,
      'occurrence_created',
      `Added single event for "${series.name}" (${timeLabel}, Day ${dayNumber}).`,
      user,
      { seriesId: series.seriesId, occurrenceId: occId }
    ),
  ];

  try {
    await commitBatches(ops);
    return occId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${board.boardId}/occurrences/${occId}`);
  }
}

/**
 * Remove a single occurrence cell from a board without affecting the rest of its series.
 */
export async function deleteSingleOccurrence(
  user: User,
  boardId: string,
  occurrence: Occurrence,
  seriesName: string
): Promise<void> {
  const path = `boards/${boardId}/occurrences/${occurrence.occurrenceId}`;
  const timeLabel = formatDateTimeCompact(occurrence.scheduledMs);
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.delete(doc(db, path)),
    makeLogOp(
      boardId,
      'occurrence_deleted',
      `Removed event "${seriesName}" (${timeLabel}, Day ${occurrence.dayNumber}).`,
      user,
      { seriesId: occurrence.seriesId, occurrenceId: occurrence.occurrenceId }
    ),
  ];
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Update a board's per-board email reminder lead time in minutes (owner-only, 0 to 10080).
 */
export async function updateBoardEmailLeadMinutes(
  user: User,
  boardId: string,
  leadMinutes: number
): Promise<number> {
  const safeMinutes = clampInt(
    Number(leadMinutes) || 0,
    SCHEMA_LIMITS.EMAIL_LEAD_MIN,
    SCHEMA_LIMITS.EMAIL_LEAD_MAX
  );
  const path = `boards/${boardId}`;
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.update(doc(db, path), {
        emailReminderLeadMinutes: safeMinutes,
        updatedAt: serverTimestamp(),
      }),
    makeLogOp(
      boardId,
      'board_updated',
      `Set email reminder lead time to ${safeMinutes} minute(s) before the next event.`,
      user
    ),
  ];
  try {
    await commitBatches(ops);
    return safeMinutes;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Add a collaborative comment to a repeatable event series.
 */
export async function addSeriesComment(
  user: User,
  boardId: string,
  series: EventSeries,
  rawText: string
): Promise<string> {
  const text = clampString(rawText, SCHEMA_LIMITS.SERIES_COMMENT_MAX);
  if (!text) {
    throw new Error('Comment text is required.');
  }
  const commentId = generateSafeId('cmt', 12);
  const path = `boards/${boardId}/seriesComments/${commentId}`;
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.set(doc(db, path), {
        commentId,
        boardId,
        seriesId: series.seriesId,
        text,
        authorUid: user.uid,
        authorName: cleanDisplayName(user),
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      }),
    makeLogOp(
      boardId,
      'series_comment_added',
      `Commented on "${series.name}": "${clampString(text, 80)}".`,
      user,
      { seriesId: series.seriesId }
    ),
  ];
  try {
    await commitBatches(ops);
    return commentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Delete a comment from a repeatable event series (author or board owner only).
 */
export async function deleteSeriesComment(
  user: User,
  boardId: string,
  comment: SeriesComment,
  seriesName: string
): Promise<void> {
  const path = `boards/${boardId}/seriesComments/${comment.commentId}`;
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.delete(doc(db, path)),
    makeLogOp(
      boardId,
      'series_comment_deleted',
      `Deleted a comment on "${seriesName}".`,
      user,
      { seriesId: comment.seriesId }
    ),
  ];
  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePushSubscription(
  user: User,
  boardId: string,
  input: {
    subId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
  }
): Promise<void> {
  const path = `boards/${boardId}/pushSubscriptions/${input.subId}`;
  const payload: Record<string, unknown> = {
    subId: input.subId,
    boardId,
    uid: user.uid,
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    updatedAt: serverTimestamp(),
  };
  if (input.userAgent && input.userAgent.trim()) {
    payload.userAgent = input.userAgent.trim().slice(0, 160);
  }
  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePushSubscription(
  boardId: string,
  subId: string
): Promise<void> {
  const path = `boards/${boardId}/pushSubscriptions/${subId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

