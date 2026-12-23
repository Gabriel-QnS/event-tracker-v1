import type { Timestamp } from 'firebase/firestore';

/**
 * Admin owner email for the special access authorization console.
 * Strictly grants management over admin-owned boards and the global pre-approved list;
 * other users' private boards remain completely isolated.
 */
export const ADMIN_EMAIL = 'gabrielrengifo211@gmail.com';

/**
 * Validation constants synced verbatim with firebase-blueprint.json & firestore.rules.
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  EMAIL_PATTERN: /^[^/\s]+@[^/\s]+\.[^/\s]+$/,
  EMAIL_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  BOARD_TITLE_MAX: 80,
  SERIES_NAME_MAX: 60,
  SERIES_DESCRIPTION_MAX: 500,
  SERIES_CATEGORY_MAX: 40,
  SERIES_LOCATION_MAX: 120,
  SERIES_RESPONSIBLE_MAX: 80,
  SERIES_COMMENT_MAX: 500,
  LOG_SUMMARY_MAX: 240,
  ISO_DATETIME_PATTERN: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
  INTERVAL_MIN: 1,
  INTERVAL_MAX: 168,
  DURATION_MIN: 1,
  DURATION_MAX: 31,
  REMINDER_OFFSET_MIN: 0,
  REMINDER_OFFSET_MAX: 180,
  EMAIL_LEAD_MIN: 0,
  EMAIL_LEAD_MAX: 10080,
  MAX_OCCURRENCES_PER_SERIES: 250,
  INVENTORY_NAME_MAX: 80,
  INVENTORY_UNIT_MAX: 30,
  INVENTORY_CATEGORY_MAX: 40,
  INVENTORY_NOTES_MAX: 300,
  INVENTORY_QTY_MAX: 999999,
  ITEM_IMAGE_MAX_LEN: 180000,
  BOARD_MEDIA_MAX_LEN: 240000,
  IMAGE_DATA_URL_PATTERN: /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/,
} as const;

export const DEFAULT_START_ISO = '2026-12-19T00:00:00';
export const DEFAULT_DURATION_DAYS = 7;
export const DEFAULT_EMAIL_LEAD_MINUTES = 60;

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
  | 'series_comment_added'
  | 'series_comment_deleted'
  | 'occurrence_completed'
  | 'occurrence_unchecked'
  | 'occurrence_created'
  | 'occurrence_rescheduled'
  | 'occurrence_deleted'
  | 'member_authorized'
  | 'member_revoked'
  | 'access_denied'
  | 'inventory_created'
  | 'inventory_updated'
  | 'inventory_deleted'
  | 'email_reminder_sent'
  | 'owner_message_sent';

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
  emailReminderLeadMinutes?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AuthorizedEmail {
  email: string;
  label?: string;
  authorizedByUid: string;
  createdAt?: Timestamp | null;
}

export interface GlobalAuthorizedEmail {
  email: string;
  label?: string;
  addedByUid: string;
  createdAt?: Timestamp | null;
}

export interface AccessRequest {
  uid: string;
  email: string;
  displayName: string;
  status: 'pending' | 'approved' | 'denied';
  requestedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BoardMember {
  uid: string;
  displayName: string;
  role: 'owner' | 'member';
  joinedAt?: Timestamp | null;
}

export type SeriesPriority = 'low' | 'normal' | 'high' | 'critical';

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
  description?: string;
  category?: string;
  location?: string;
  priority?: SeriesPriority;
  responsible?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SeriesComment {
  commentId: string;
  boardId: string;
  seriesId: string;
  text: string;
  authorUid: string;
  authorName: string;
  createdAtMs: number;
  createdAt?: Timestamp | null;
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
  completedTimeRecorded?: boolean;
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

export interface CompletedArchiveItem {
  archiveId: string;
  boardId: string;
  seriesId: string;
  seriesName: string;
  seriesColor: string;
  originalScheduledAtIso: string;
  originalScheduledMs: number;
  originalDayNumber: number;
  completedAtMs: number;
  completedByUid: string;
  completedByName: string;
  archivedByUid: string;
  archivedAt?: Timestamp | null;
  reason: string;
}

export interface SeriesFormInput {
  name: string;
  intervalHours: number;
  startDateIso: string;
  durationDays: number;
  colorHex: string;
  reminderEnabled: boolean;
  reminderOffsetMinutes: number;
  description?: string;
  category?: string;
  location?: string;
  priority?: SeriesPriority;
  responsible?: string;
  shiftEntireBoard?: boolean;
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

export type BoardMediaSlot = 'profile' | 'banner';

export interface BoardMedia {
  slot: BoardMediaSlot;
  boardId: string;
  dataUrl: string;
  updatedByUid: string;
  updatedAt?: Timestamp | null;
}

export interface InventoryItem {
  itemId: string;
  boardId: string;
  name: string;
  quantity: number;
  totalNeeded?: number;
  used?: number;
  pending: number;
  unit?: string;
  category?: string;
  minStock?: number;
  notes?: string;
  hasImage: boolean;
  createdByUid: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function computeInventoryMissing(item: {
  quantity: number;
  totalNeeded?: number;
  used?: number;
}): number {
  const needed = Math.max(0, Number(item.totalNeeded ?? 0) || 0);
  const inStock = Math.max(0, Number(item.quantity) || 0);
  const used = Math.max(0, Number(item.used ?? 0) || 0);
  return Math.max(0, needed - (inStock + used));
}

export interface InventoryImage {
  itemId: string;
  boardId: string;
  dataUrl: string;
  updatedByUid: string;
  updatedAt?: Timestamp | null;
}

export interface InventoryItemFormInput {
  name: string;
  quantity: number;
  totalNeeded: number;
  used: number;
  pending: number;
  unit?: string;
  category?: string;
  minStock?: number | null;
  notes?: string;
  imageDataUrl?: string | null;
  imageChanged?: boolean;
}

export interface EmailSubscription {
  email: string;
  boardId: string;
  displayName?: string;
  subscribed: boolean;
  lastSentAtMs?: number;
  updatedAt?: Timestamp | null;
}

export interface OwnerMessage {
  senderUid: string;
  boardId: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  body: string;
  deliveryStatus: 'sent' | 'saved_only';
  sentAtMs: number;
  sentAt?: Timestamp | null;
}

export interface PushSubscriptionRecord {
  subId: string;
  boardId: string;
  uid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  updatedAt?: Timestamp | null;
}

