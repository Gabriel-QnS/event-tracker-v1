import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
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
  DEFAULT_DURATION_DAYS,
  DEFAULT_START_ISO,
  SCHEMA_LIMITS,
  type AuditAction,
  type Board,
  type EventSeries,
  type Occurrence,
  type SeriesFormInput,
} from '../types/tracker';
import {
  computeOccurrenceSlots,
  formatDateTimeCompact,
  generateSafeId,
  normalizeDateTimeIso,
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
  durationDays = DEFAULT_DURATION_DAYS
): Promise<string> {
  const boardId = generateSafeId('brd', 16);
  const cleanTitle = clampString(title, SCHEMA_LIMITS.BOARD_TITLE_MAX) || 'Weekly Schedule';
  const cleanStart = normalizeDateTimeIso(startDateIso);
  const cleanDuration = clampInt(durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const actorName = cleanDisplayName(user);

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
      name: 'Event A',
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
      name: 'Event B',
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

  ops.push(
    makeLogOp(
      boardId,
      'board_created',
      `Created "${cleanTitle}" with Event A (${slotsA.length} every 8h) and Event B (${slotsB.length} every 6h).`,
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
 * Join a shared board referenced via ?boardId=<id> if link sharing is enabled or user is already a member.
 */
export async function joinSharedBoard(user: User, boardId: string): Promise<Board | null> {
  if (!SCHEMA_LIMITS.ID_PATTERN.test(boardId) || boardId.length > SCHEMA_LIMITS.ID_MAX) {
    return null;
  }
  const boardPath = `boards/${boardId}`;
  try {
    const snap = await getDoc(doc(db, 'boards', boardId));
    if (!snap.exists()) return null;
    const board = snap.data() as Board;
    const actorName = cleanDisplayName(user);
    const isOwner = board.ownerId === user.uid;

    if (!isOwner && board.shareEnabled) {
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

    return board;
  } catch (error) {
    console.warn('Could not open shared board:', boardPath, error);
    return null;
  }
}

/**
 * Toggle a single occurrence checkbox and write an atomic immutable audit log entry.
 */
export async function toggleOccurrenceCompletion(
  user: User,
  boardId: string,
  occurrence: Occurrence,
  seriesName: string,
  nextCompleted: boolean
): Promise<void> {
  const path = `boards/${boardId}/occurrences/${occurrence.occurrenceId}`;
  const occRef = doc(db, 'boards', boardId, 'occurrences', occurrence.occurrenceId);
  const timeLabel = formatDateTimeCompact(occurrence.scheduledMs);
  const ops: Array<(batch: WriteBatch) => void> = [];

  if (nextCompleted) {
    ops.push((batch) =>
      batch.update(occRef, {
        completed: true,
        completedAt: serverTimestamp(),
        completedAtMs: Date.now(),
        completedByUid: user.uid,
        completedByName: cleanDisplayName(user),
        updatedAt: serverTimestamp(),
      })
    );
    ops.push(
      makeLogOp(
        boardId,
        'occurrence_completed',
        `Marked "${seriesName}" (${timeLabel}) as done.`,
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

  ops.push((batch) =>
    batch.set(doc(db, 'boards', board.boardId, 'series', seriesId), {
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
      createdByUid: user.uid,
      createdByName: cleanDisplayName(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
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
 * - If interval, start, or duration changed: regenerates occurrence cells while preserving completed states by index/timestamp.
 */
export async function updateEventSeries(
  user: User,
  board: Board,
  existing: EventSeries,
  input: SeriesFormInput
): Promise<void> {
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

  const scheduleChanged =
    intervalHours !== existing.intervalHours ||
    startDateIso !== existing.startDateIso ||
    durationDays !== existing.durationDays;

  const seriesRef = doc(db, 'boards', board.boardId, 'series', existing.seriesId);
  const isPureRename =
    !scheduleChanged &&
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
            updatedAt: serverTimestamp(),
          })
        );
        ops.push(
          makeLogOp(
            board.boardId,
            'series_updated',
            `Updated "${name}" appearance or reminder settings.`,
            user,
            { seriesId: existing.seriesId }
          )
        );
      }
      await commitBatches(ops);
      return;
    }

    // Schedule changed: delete previous occurrences and regenerate cleanly
    const occSnap = await getDocs(
      query(
        collection(db, 'boards', board.boardId, 'occurrences'),
        where('seriesId', '==', existing.seriesId)
      )
    );
    const slots = computeOccurrenceSlots(startDateIso, intervalHours, durationDays, board.startDateIso);

    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const d of occSnap.docs) {
      ops.push((batch) => batch.delete(d.ref));
    }

    ops.push((batch) =>
      batch.update(seriesRef, {
        name,
        intervalHours,
        startDateIso,
        durationDays,
        colorHex,
        reminderEnabled: Boolean(input.reminderEnabled),
        reminderOffsetMinutes,
        occurrenceCount: slots.length,
        updatedAt: serverTimestamp(),
      })
    );

    for (const slot of slots) {
      const occId = `${existing.seriesId}_${slot.index}`;
      ops.push((batch) =>
        batch.set(doc(db, 'boards', board.boardId, 'occurrences', occId), {
          occurrenceId: occId,
          boardId: board.boardId,
          seriesId: existing.seriesId,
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
        'series_updated',
        `Rescheduled "${name}" to every ${intervalHours}h for ${durationDays}d (${slots.length} events).`,
        user,
        { seriesId: existing.seriesId }
      )
    );

    await commitBatches(ops);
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
    const occSnap = await getDocs(
      query(collection(db, 'boards', boardId, 'occurrences'), where('seriesId', '==', series.seriesId))
    );
    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const d of occSnap.docs) {
      ops.push((batch) => batch.delete(d.ref));
    }
    ops.push((batch) => batch.delete(doc(db, 'boards', boardId, 'series', series.seriesId)));
    ops.push(
      makeLogOp(
        boardId,
        'series_deleted',
        `Deleted series "${series.name}" and ${occSnap.size} occurrences.`,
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
): Promise<void> {
  const path = `boards/${board.boardId}`;
  const cleanTitle = clampString(updates.title, SCHEMA_LIMITS.BOARD_TITLE_MAX) || board.title;
  const cleanStart = normalizeDateTimeIso(updates.startDateIso);
  const cleanDuration = clampInt(updates.durationDays, SCHEMA_LIMITS.DURATION_MIN, SCHEMA_LIMITS.DURATION_MAX);
  const ops: Array<(batch: WriteBatch) => void> = [];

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
      `Updated board "${cleanTitle}" (${cleanDuration}d window, sharing ${updates.shareEnabled ? 'on' : 'off'}).`,
      user
    )
  );

  try {
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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
    const [seriesSnap, occSnap, memberSnap] = await Promise.all([
      getDocs(collection(db, 'boards', boardId, 'series')),
      getDocs(collection(db, 'boards', boardId, 'occurrences')),
      getDocs(collection(db, 'boards', boardId, 'members')),
    ]);
    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const d of occSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of seriesSnap.docs) ops.push((batch) => batch.delete(d.ref));
    for (const d of memberSnap.docs) ops.push((batch) => batch.delete(d.ref));
    ops.push((batch) => batch.delete(doc(db, 'users', user.uid, 'boardRefs', boardId)));
    ops.push((batch) => batch.delete(doc(db, 'boards', boardId)));
    await commitBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
