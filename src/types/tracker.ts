import type { Timestamp } from 'firebase/firestore';

/**
 * Validation constants synced verbatim with firebase-blueprint.json & firestore.rules.
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  BOARD_TITLE_MAX: 80,
  SERIES_NAME_MAX: 60,
  LOG_SUMMARY_MAX: 240,
  ISO_DATETIME_PATTERN: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
  INTERVAL_MIN: 1,
  INTERVAL_MAX: 168,
  DURATION_MIN: 1,
  DURATION_MAX: 31,
  REMINDER_OFFSET_MIN: 0,
  REMINDER_OFFSET_MAX: 180,
  MAX_OCCURRENCES_PER_SERIES: 250,
} as const;

export const DEFAULT_START_ISO = '2026-12-19T00:00:00';
export const DEFAULT_DURATION_DAYS = 7;

export const SERIES_COLORS = [
  { hex: '#2563eb', label: 'Cobalt' },
  { hex: '#0d9488', label: 'Teal' },
  { hex: '#7c3aed', label: 'Violet' },
  { hex: '#d97706', label: 'Amber' },
  { hex: '#e11d48', label: 'Rose' },
  { hex: '#059669', label: 'Emerald' },
  { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#475569', label: 'Slate' },
] as const;

export type AuditAction =
  | 'board_created'
  | 'board_updated'
  | 'series_created'
  | 'series_renamed'
  | 'series_updated'
  | 'series_deleted'
  | 'occurrence_completed'
  | 'occurrence_unchecked';

export interface BoardRef {
  boardId: string;
  title: string;
  role: 'owner' | 'member';
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Board {
  boardId: string;
  title: string;
  ownerId: string;
  createdByName: string;
  startDateIso: string;
  durationDays: number;
  shareEnabled: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BoardMember {
  uid: string;
  displayName: string;
  role: 'owner' | 'member';
  joinedAt?: Timestamp | null;
}

export interface EventSeries {
  seriesId: string;
  boardId: string;
  name: string;
  intervalHours: number;
  startDateIso: string;
  durationDays: number;
  colorHex: string;
  reminderEnabled: boolean;
  reminderOffsetMinutes: number;
  occurrenceCount: number;
  createdByUid: string;
  createdByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Occurrence {
  occurrenceId: string;
  boardId: string;
  seriesId: string;
  index: number;
  scheduledAtIso: string;
  scheduledMs: number;
  dayNumber: number;
  completed: boolean;
  completedAt?: Timestamp | null;
  completedAtMs?: number;
  completedByUid?: string;
  completedByName?: string;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  logId: string;
  boardId: string;
  action: AuditAction;
  summary: string;
  seriesId?: string;
  occurrenceId?: string;
  actorUid: string;
  actorName: string;
  createdAt?: Timestamp | null;
}

export interface SeriesFormInput {
  name: string;
  intervalHours: number;
  startDateIso: string;
  durationDays: number;
  colorHex: string;
  reminderEnabled: boolean;
  reminderOffsetMinutes: number;
}

export interface DayBucket {
  dayNumber: number;
  dateKey: string;
  shortWeekday: string;
  shortDate: string;
  fullLabel: string;
  occurrences: Occurrence[];
}

export interface SeriesDailyStat {
  dayNumber: number;
  label: string;
  total: number;
  completed: number;
  pct: number;
}

export interface SeriesAnalytics {
  series: EventSeries;
  total: number;
  completed: number;
  remaining: number;
  completionPct: number;
  onTimeCount: number;
  onTimePct: number;
  currentStreak: number;
  bestStreak: number;
  dailyStats: SeriesDailyStat[];
}
