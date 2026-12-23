import React, { useEffect, useState } from 'react';
import { Check, Clock, X } from 'lucide-react';
import { usePreferences } from '../lib/preferences';
import { SCHEMA_LIMITS, type EventSeries, type Occurrence } from '../types/tracker';
import {
  formatDateTimeCompact,
  normalizeDateTimeIso,
  parseLocalDateTime,
  toInputDateTimeValue,
  toLocalDateTimeIso,
} from '../utils/schedule';

interface CompleteOccurrenceModalProps {
  open: boolean;
  occurrence: Occurrence | null;
  series: EventSeries | null;
  busy: boolean;
  onClose: () => void;
  onConfirmTimed: (completedAtMs: number) => Promise<void>;
  onConfirmSimple: () => Promise<void>;
}

export const CompleteOccurrenceModal: React.FC<CompleteOccurrenceModalProps> = ({
  open,
  occurrence,
  series,
  busy,
  onClose,
  onConfirmTimed,
  onConfirmSimple,
}) => {
  const { t, locale, hour12 } = usePreferences();
  const [dateTimeInput, setDateTimeInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !occurrence) return;
    setDateTimeInput(toInputDateTimeValue(toLocalDateTimeIso(new Date())));
    setError(null);
  }, [open, occurrence]);

  if (!open || !occurrence || !series) return null;

  const handleSubmitTimed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateTimeInput) {
      setError(t.errStartRequired);
      return;
    }
    const norm = normalizeDateTimeIso(dateTimeInput);
    if (!SCHEMA_LIMITS.ISO_DATETIME_PATTERN.test(norm)) {
      setError(t.errStartRequired);
      return;
    }
    const ms = Math.round(parseLocalDateTime(norm).getTime());
    if (!Number.isFinite(ms) || ms <= 0) {
      setError(t.errStartRequired);
      return;
    }
    setError(null);
    await onConfirmTimed(ms);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-occurrence-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: series.colorHex }}
            />
            <div className="min-w-0">
              <h2
                id="complete-occurrence-title"
                className="truncate text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.completeModalTitle}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {series.name} · {t.completeModalScheduledLabel}:{' '}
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

        <form onSubmit={handleSubmitTimed} className="space-y-4 px-5 py-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="complete-occ-datetime"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.completeModalWhenLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDateTimeInput(toInputDateTimeValue(toLocalDateTimeIso(new Date())))
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t.completeModalNowBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setDateTimeInput(toInputDateTimeValue(occurrence.scheduledAtIso))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t.completeModalScheduledBtn}
                </button>
              </div>
            </div>

            <input
              id="complete-occ-datetime"
              type="datetime-local"
              value={dateTimeInput}
              onChange={(e) => setDateTimeInput(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              <Clock className="h-4 w-4" />
              {busy ? t.saving : t.completeModalConfirmTimedBtn}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onConfirmSimple()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {t.completeModalConfirmSimpleBtn}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
