import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clock, X } from 'lucide-react';
import { usePreferences } from '../lib/preferences';
import { SCHEMA_LIMITS, type Board, type EventSeries, type Occurrence } from '../types/tracker';
import {
  formatDateTimeCompact,
  formatSignedDurationMs,
  getEffectiveCompletedMs,
  normalizeDateTimeIso,
  parseLocalDateTime,
  toInputDateTimeValue,
  toLocalDateTimeIso,
} from '../utils/schedule';

export interface EditOccurrenceSubmitPayload {
  scheduledChanged: boolean;
  newDateTimeIso: string;
  scope: 'single' | 'future';
  completionMetaChanged: boolean;
  completedTimeRecorded: boolean;
  completedAtMs: number;
}

interface EditOccurrenceModalProps {
  open: boolean;
  board: Board;
  occurrence: Occurrence | null;
  series: EventSeries | null;
  allOccurrences: Occurrence[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: EditOccurrenceSubmitPayload) => Promise<void>;
}

const QUICK_SHIFTS_MINUTES = [-60, -30, 30, 60, 120] as const;
const MS_PER_DAY = 86_400_000;

export const EditOccurrenceModal: React.FC<EditOccurrenceModalProps> = ({
  open,
  board,
  occurrence,
  series,
  allOccurrences,
  busy,
  onClose,
  onSubmit,
}) => {
  const { t, locale, hour12 } = usePreferences();

  const [dateTimeInput, setDateTimeInput] = useState('');
  const [scope, setScope] = useState<'single' | 'future'>('future');
  const [recordCompletionTime, setRecordCompletionTime] = useState(true);
  const [completedInput, setCompletedInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const futureUncompleted = useMemo(() => {
    if (!occurrence) return [];
    const sorted = allOccurrences
      .filter((o) => o.seriesId === occurrence.seriesId)
      .slice()
      .sort((a, b) =>
        a.scheduledMs !== b.scheduledMs ? a.scheduledMs - b.scheduledMs : a.index - b.index
      );
    const idx = sorted.findIndex((o) => o.occurrenceId === occurrence.occurrenceId);
    if (idx < 0) return [];
    return sorted.slice(idx + 1).filter((o) => !o.completed);
  }, [allOccurrences, occurrence]);

  useEffect(() => {
    if (!open || !occurrence) return;
    setDateTimeInput(toInputDateTimeValue(occurrence.scheduledAtIso));
    setScope(futureUncompleted.length > 0 ? 'future' : 'single');
    setRecordCompletionTime(occurrence.completedTimeRecorded !== false);
    const doneMs = getEffectiveCompletedMs(occurrence) ?? Date.now();
    setCompletedInput(toInputDateTimeValue(toLocalDateTimeIso(new Date(doneMs))));
    setError(null);
  }, [open, occurrence, futureUncompleted.length]);

  const parsedNewMs = useMemo(() => {
    if (!dateTimeInput) return null;
    const norm = normalizeDateTimeIso(dateTimeInput);
    if (!SCHEMA_LIMITS.ISO_DATETIME_PATTERN.test(norm)) return null;
    const ms = parseLocalDateTime(norm).getTime();
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms) : null;
  }, [dateTimeInput]);

  if (!open || !occurrence || !series) return null;

  const deltaMs = parsedNewMs !== null ? parsedNewMs - occurrence.scheduledMs : 0;
  const scheduledChanged = parsedNewMs !== null && Math.abs(deltaMs) >= 60_000;

  const boardStartMs = parseLocalDateTime(board.startDateIso).getTime();
  const newDayNumber =
    parsedNewMs !== null
      ? Math.min(
          SCHEMA_LIMITS.DURATION_MAX,
          Math.max(1, Math.floor((parsedNewMs - boardStartMs) / MS_PER_DAY) + 1)
        )
      : occurrence.dayNumber;

  const nextPreviewLabel =
    futureUncompleted.length > 0 && parsedNewMs !== null && scheduledChanged
      ? formatDateTimeCompact(Math.max(1, futureUncompleted[0].scheduledMs + deltaMs), locale, hour12)
      : null;

  const handleQuickShift = (minutes: number) => {
    const baseMs = parsedNewMs ?? occurrence.scheduledMs;
    const shifted = new Date(baseMs + minutes * 60_000);
    setDateTimeInput(toInputDateTimeValue(toLocalDateTimeIso(shifted)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateTimeInput || parsedNewMs === null) {
      setError(t.errStartRequired);
      return;
    }

    let completionMetaChanged = false;
    let nextCompletedMs = getEffectiveCompletedMs(occurrence) ?? Date.now();

    if (occurrence.completed) {
      const origRecorded = occurrence.completedTimeRecorded !== false;
      if (recordCompletionTime) {
        if (!completedInput) {
          setError(t.errStartRequired);
          return;
        }
        const normDone = normalizeDateTimeIso(completedInput);
        if (!SCHEMA_LIMITS.ISO_DATETIME_PATTERN.test(normDone)) {
          setError(t.errStartRequired);
          return;
        }
        nextCompletedMs = Math.max(1, Math.round(parseLocalDateTime(normDone).getTime()));
      }
      const origDoneMs = getEffectiveCompletedMs(occurrence) ?? 0;
      completionMetaChanged =
        origRecorded !== recordCompletionTime ||
        (recordCompletionTime && Math.abs(nextCompletedMs - origDoneMs) >= 60_000);
    }

    if (!scheduledChanged && !completionMetaChanged) {
      onClose();
      return;
    }

    setError(null);
    await onSubmit({
      scheduledChanged,
      newDateTimeIso: dateTimeInput,
      scope,
      completionMetaChanged,
      completedTimeRecorded: recordCompletionTime,
      completedAtMs: nextCompletedMs,
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-occurrence-title"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: series.colorHex }}
            />
            <div className="min-w-0">
              <h2
                id="edit-occurrence-title"
                className="truncate text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.editOccurrenceTitle}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {series.name} · {t.day} {occurrence.dayNumber} ·{' '}
                {formatDateTimeCompact(occurrence.scheduledMs, locale, hour12)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t.closeDialog}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5">
          {/* Scheduled Date/Time Input */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="edit-occ-datetime"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.editOccurrenceNewTimeLabel}
              </label>
              {scheduledChanged && (
                <div className="flex items-center gap-1.5 text-xs tabular-nums">
                  <span className="rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-1.5 py-0.5 font-medium text-blue-700 dark:text-blue-300">
                    {t.editOccurrenceShiftBadge(formatSignedDurationMs(deltaMs))}
                  </span>
                  {newDayNumber !== occurrence.dayNumber && (
                    <span className="rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
                      {t.editOccurrenceMovesToDay(newDayNumber)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <input
              id="edit-occ-datetime"
              type="datetime-local"
              value={dateTimeInput}
              onChange={(e) => setDateTimeInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                {t.editOccurrenceQuickShiftLabel}:
              </span>
              {QUICK_SHIFTS_MINUTES.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => handleQuickShift(mins)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 py-0.5 text-[11px] font-mono font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {mins > 0 ? `+${mins >= 60 ? `${mins / 60}h` : `${mins}m`}` : `${mins <= -60 ? `${mins / 60}h` : `${mins}m`}`}
                </button>
              ))}
            </div>
          </div>

          {/* Scope Selector: Single vs Prospective Future Shift */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.editOccurrenceScopeLabel}
            </legend>

            <label
              className={`flex items-start gap-2.5 rounded-lg border p-3 transition-colors cursor-pointer ${
                scope === 'single'
                  ? 'border-slate-900 dark:border-slate-200 bg-slate-50 dark:bg-slate-800/60'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
              }`}
            >
              <input
                type="radio"
                name="reschedule-scope"
                value="single"
                checked={scope === 'single'}
                onChange={() => setScope('single')}
                className="mt-0.5 accent-slate-900 dark:accent-slate-100"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.editOccurrenceScopeSingleTitle}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.editOccurrenceScopeSingleDesc}
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 rounded-lg border p-3 transition-colors cursor-pointer ${
                scope === 'future'
                  ? 'border-slate-900 dark:border-slate-200 bg-slate-50 dark:bg-slate-800/60'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
              }`}
            >
              <input
                type="radio"
                name="reschedule-scope"
                value="future"
                checked={scope === 'future'}
                onChange={() => setScope('future')}
                className="mt-0.5 accent-slate-900 dark:accent-slate-100"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.editOccurrenceScopeFutureTitle}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.editOccurrenceScopeFutureDesc(futureUncompleted.length, series.name)}
                </p>
                {scope === 'future' && nextPreviewLabel && (
                  <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 tabular-nums">
                    <ArrowRight className="h-3 w-3 shrink-0" />
                    {t.editOccurrenceNextPreview(nextPreviewLabel)}
                  </p>
                )}
              </div>
            </label>
          </fieldset>

          {/* Optional Completion Record Editor (only when occurrence is already completed) */}
          {occurrence.completed && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t.editOccurrenceCompletionSection}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecordCompletionTime(true)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    recordCompletionTime
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {t.completionModeTimed}
                </button>
                <button
                  type="button"
                  onClick={() => setRecordCompletionTime(false)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    !recordCompletionTime
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.completionModeSimple}
                </button>
              </div>

              {recordCompletionTime && (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="edit-occ-completed-at"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.editOccurrenceCompletedAtLabel}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCompletedInput(toInputDateTimeValue(toLocalDateTimeIso(new Date())))
                        }
                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {t.completeModalNowBtn}
                      </button>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <button
                        type="button"
                        onClick={() => setCompletedInput(dateTimeInput)}
                        className="text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                      >
                        {t.completeModalScheduledBtn}
                      </button>
                    </div>
                  </div>
                  <input
                    id="edit-occ-completed-at"
                    type="datetime-local"
                    value={completedInput}
                    onChange={(e) => setCompletedInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              {busy ? t.saving : t.editOccurrenceSaveBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
