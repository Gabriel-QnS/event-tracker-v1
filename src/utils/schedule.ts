import {
  SCHEMA_LIMITS,
  type Board,
  type DayBucket,
  type EventSeries,
  type Occurrence,
  type SeriesAnalytics,
  type SeriesDailyStat,
} from '../types/tracker';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/**
 * Grace window for calculating "On-Time %" adherence metrics.
 */
export const ON_TIME_WINDOW_MINUTES = 60;

/**
 * Parse a local ISO-like datetime string ("2026-12-19T00:00:00" or "2026-12-19T00:00")
 * into a local Date without UTC offset surprises.
 */
export function parseLocalDateTime(iso: string): Date {
  const clean = iso.trim();
  const [datePart, timePart = '00:00:00'] = clean.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour = 0, minute = 0, second = 0] = timePart.split(':').map(Number);
  return new Date(year, (month || 1) - 1, day || 1, hour, minute, second, 0);
}

/**
 * Format a local Date into "YYYY-MM-DDTHH:mm:ss" matching SCHEMA_LIMITS.ISO_DATETIME_PATTERN.
 */
export function toLocalDateTimeIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Convert "YYYY-MM-DDTHH:mm:ss" into HTML datetime-local input value "YYYY-MM-DDTHH:mm".
 */
export function toInputDateTimeValue(iso: string): string {
  return iso.slice(0, 16);
}

/**
 * Ensure input datetime-local string has seconds for consistent storage.
 */
export function normalizeDateTimeIso(input: string): string {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`;
  }
  return trimmed;
}

export function formatTimeShort(
  dateOrMs: Date | number,
  locale?: string,
  hour12 = true
): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  return d.toLocaleTimeString(locale, {
    hour: hour12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    hour12,
    ...(hour12 ? {} : { hourCycle: 'h23' }),
  });
}

export function formatDateTimeCompact(
  dateOrMs: Date | number,
  locale?: string,
  hour12 = true
): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  return d.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: hour12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    hour12,
    ...(hour12 ? {} : { hourCycle: 'h23' }),
  });
}

export function formatDateTimeFull(
  dateOrMs: Date | number,
  locale?: string,
  hour12 = true
): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  return d.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: hour12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12,
    ...(hour12 ? {} : { hourCycle: 'h23' }),
  });
}

export function formatBoardWindowLabel(
  startDateIso: string,
  durationDays: number,
  locale?: string
): string {
  const start = parseLocalDateTime(startDateIso);
  const end = new Date(start.getTime() + durationDays * MS_PER_DAY - 1000);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
  return `${start.toLocaleDateString(locale, opts)} – ${end.toLocaleDateString(locale, opts)}`;
}

export function getEffectiveCompletedMs(occ: Occurrence): number | undefined {
  if (typeof occ.completedAtMs === 'number' && occ.completedAtMs > 0) {
    return occ.completedAtMs;
  }
  const ts = occ.completedAt?.toMillis?.();
  return typeof ts === 'number' && ts > 0 ? ts : undefined;
}

export function formatSignedDurationMs(deltaMs: number): string {
  const totalMinutes = Math.round(deltaMs / MS_PER_MINUTE);
  if (totalMinutes === 0) return '0m';
  const sign = totalMinutes > 0 ? '+' : '-';
  const absMins = Math.abs(totalMinutes);
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  return `${sign}${parts.join(' ')}`;
}

export function generateSafeId(prefix: string, length = 12): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}_${out}`;
}

export interface GeneratedOccurrenceSlot {
  index: number;
  scheduledAtIso: string;
  scheduledMs: number;
  dayNumber: number;
}

/**
 * Generates repeating occurrence timestamps within [start, start + durationDays * 24h).
 * Example: 2026-12-19T00:00:00, interval 8h, duration 7d => exactly 21 occurrences.
 * Example: 2026-12-19T00:00:00, interval 6h, duration 7d => exactly 28 occurrences.
 */
export function computeOccurrenceSlots(
  startDateIso: string,
  intervalHours: number,
  durationDays: number,
  boardStartIso?: string
): GeneratedOccurrenceSlot[] {
  const startDate = parseLocalDateTime(startDateIso);
  const startMs = startDate.getTime();
  const safeIntervalMs = Math.max(1, intervalHours) * MS_PER_HOUR;
  const endMs = startMs + durationDays * MS_PER_DAY;
  const boardAnchorMs = boardStartIso ? parseLocalDateTime(boardStartIso).getTime() : startMs;

  const slots: GeneratedOccurrenceSlot[] = [];
  let currentMs = startMs;
  let index = 0;

  while (currentMs < endMs && index < SCHEMA_LIMITS.MAX_OCCURRENCES_PER_SERIES) {
    const dayOffset = Math.floor((currentMs - boardAnchorMs) / MS_PER_DAY);
    const dayNumber = Math.min(SCHEMA_LIMITS.DURATION_MAX, Math.max(1, dayOffset + 1));
    slots.push({
      index,
      scheduledAtIso: toLocalDateTimeIso(new Date(currentMs)),
      scheduledMs: currentMs,
      dayNumber,
    });
    index += 1;
    currentMs = startMs + index * safeIntervalMs;
  }

  return slots;
}

export function estimateOccurrenceCount(intervalHours: number, durationDays: number): number {
  if (!Number.isFinite(intervalHours) || intervalHours < 1 || !Number.isFinite(durationDays) || durationDays < 1) {
    return 0;
  }
  const totalHours = durationDays * 24;
  return Math.ceil(totalHours / intervalHours);
}

/**
 * Group occurrences into sequential Day buckets derived from board startDateIso and durationDays.
 */
export function buildDayBuckets(
  board: Board,
  occurrences: Occurrence[],
  locale?: string
): DayBucket[] {
  const start = parseLocalDateTime(board.startDateIso);
  const bucketMap = new Map<number, Occurrence[]>();

  let maxDay = board.durationDays;
  for (const occ of occurrences) {
    if (occ.dayNumber > maxDay) maxDay = occ.dayNumber;
    const list = bucketMap.get(occ.dayNumber) ?? [];
    list.push(occ);
    bucketMap.set(occ.dayNumber, list);
  }

  const days: DayBucket[] = [];
  for (let d = 1; d <= maxDay; d++) {
    const date = new Date(start.getTime() + (d - 1) * MS_PER_DAY);
    const dateKey = toLocalDateTimeIso(date).slice(0, 10);
    const dayOccurrences = (bucketMap.get(d) ?? []).slice().sort((a, b) => a.scheduledMs - b.scheduledMs);
    days.push({
      dayNumber: d,
      dateKey,
      shortWeekday: date.toLocaleDateString(locale, { weekday: 'short' }),
      shortDate: date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
      fullLabel: date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' }),
      occurrences: dayOccurrences,
    });
  }

  return days;
}

export function computeSeriesAnalytics(
  board: Board,
  seriesList: EventSeries[],
  occurrences: Occurrence[],
  locale?: string
): SeriesAnalytics[] {
  const start = parseLocalDateTime(board.startDateIso);
  const maxDays = Math.max(
    board.durationDays,
    ...occurrences.map((o) => o.dayNumber)
  );

  return seriesList.map((series) => {
    const items = occurrences
      .filter((o) => o.seriesId === series.seriesId)
      .sort((a, b) => a.scheduledMs - b.scheduledMs);

    const total = items.length;
    const completedItems = items.filter((o) => o.completed);
    const completed = completedItems.length;
    const remaining = total - completed;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    // On-time: completed within ±ON_TIME_WINDOW_MINUTES of scheduled time
    const graceMs = ON_TIME_WINDOW_MINUTES * MS_PER_MINUTE;
    let onTimeCount = 0;
    for (const o of completedItems) {
      const doneMs = getEffectiveCompletedMs(o) ?? o.scheduledMs;
      if (Math.abs(doneMs - o.scheduledMs) <= graceMs) {
        onTimeCount += 1;
      }
    }
    const onTimePct = completed > 0 ? Math.round((onTimeCount / completed) * 100) : 0;

    // Best streak (longest consecutive completed run across chronological schedule)
    let bestStreak = 0;
    let run = 0;
    for (const o of items) {
      if (o.completed) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }

    // Current streak (consecutive completed ending at latest completed or past occurrence)
    let currentStreak = 0;
    let lastCompletedIndex = -1;
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].completed) {
        lastCompletedIndex = i;
        break;
      }
    }
    if (lastCompletedIndex >= 0) {
      for (let i = lastCompletedIndex; i >= 0; i--) {
        if (items[i].completed) currentStreak += 1;
        else break;
      }
    }

    // Daily stats across board days
    const dailyStats: SeriesDailyStat[] = [];
    for (let d = 1; d <= maxDays; d++) {
      const dayItems = items.filter((o) => o.dayNumber === d);
      const dayDone = dayItems.filter((o) => o.completed).length;
      const date = new Date(start.getTime() + (d - 1) * MS_PER_DAY);
      dailyStats.push({
        dayNumber: d,
        label: date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
        total: dayItems.length,
        completed: dayDone,
        pct: dayItems.length > 0 ? Math.round((dayDone / dayItems.length) * 100) : 0,
      });
    }

    return {
      series,
      total,
      completed,
      remaining,
      completionPct,
      onTimeCount,
      onTimePct,
      currentStreak,
      bestStreak,
      dailyStats,
    };
  });
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function toIcsDateUtc(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/**
 * Generates an RFC 5545 .ics calendar file with VALARM reminders for direct import into Google/Apple Calendar.
 */
export function buildIcsContent(
  board: Board,
  seriesList: EventSeries[],
  occurrences: Occurrence[],
  onlySeriesId?: string
): string {
  const seriesMap = new Map(seriesList.map((s) => [s.seriesId, s]));
  const filtered = onlySeriesId
    ? occurrences.filter((o) => o.seriesId === onlySeriesId)
    : occurrences;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rastreador de Eventos//Sequential Event Tracker//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(board.title)}`,
  ];

  const dtStamp = toIcsDateUtc(Date.now());
  for (const occ of filtered.sort((a, b) => a.scheduledMs - b.scheduledMs)) {
    const series = seriesMap.get(occ.seriesId);
    if (!series) continue;
    const summary = `${series.name}${occ.completed ? ' (Completed)' : ''}`;
    const desc = `Board: ${board.title} | Day ${occ.dayNumber} | Every ${series.intervalHours}h | Status: ${
      occ.completed ? `Done by ${occ.completedByName || 'Member'}` : 'Remaining'
    }`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${occ.occurrenceId}@cadencegrid.local`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${toIcsDateUtc(occ.scheduledMs)}`);
    lines.push(`DTEND:${toIcsDateUtc(occ.scheduledMs + 15 * MS_PER_MINUTE)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    if (series.reminderEnabled && !occ.completed) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(series.name)} due soon`);
      lines.push(`TRIGGER:-PT${Math.max(0, series.reminderOffsetMinutes)}M`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  board: Board,
  seriesList: EventSeries[],
  occurrences: Occurrence[]
): string {
  const seriesMap = new Map(seriesList.map((s) => [s.seriesId, s]));
  const header = [
    'Board',
    'Series',
    'Interval (Hours)',
    'Day',
    'Scheduled Time',
    'Status',
    'Completed By',
    'Completed At',
    'On Time (+/-60m)',
  ];

  const rows = occurrences
    .slice()
    .sort((a, b) => a.scheduledMs - b.scheduledMs)
    .map((occ) => {
      const series = seriesMap.get(occ.seriesId);
      const doneMs = getEffectiveCompletedMs(occ);
      const hasRecordedTime = occ.completedTimeRecorded !== false;
      const isOnTime =
        occ.completed && hasRecordedTime && doneMs !== undefined
          ? Math.abs(doneMs - occ.scheduledMs) <= ON_TIME_WINDOW_MINUTES * MS_PER_MINUTE
            ? 'Yes'
            : 'No'
          : '';
      return [
        board.title,
        series?.name ?? occ.seriesId,
        series?.intervalHours ?? '',
        occ.dayNumber,
        occ.scheduledAtIso.replace('T', ' '),
        occ.completed ? 'Completed' : 'Remaining',
        occ.completed ? occ.completedByName ?? '' : '',
        occ.completed && hasRecordedTime && doneMs ? new Date(doneMs).toISOString() : '',
        isOnTime,
      ].map(escapeCsvCell);
    });

  return [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

/**
 * Play a gentle chime using the Web Audio API (no external audio assets needed).
 */
export function playReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.14); // A5

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc1.stop(now + 0.25);
    osc2.start(now + 0.14);
    osc2.stop(now + 0.62);
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch {
    // Ignore audio context blocks in restricted environments
  }
}

export function safeFileName(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'rastreador-de-eventos';
}
