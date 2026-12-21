import React, { useEffect, useState } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import { usePreferences } from '../lib/preferences';
import type { EventSeries } from '../types/tracker';

interface OccurrenceModalProps {
  open: boolean;
  seriesList: EventSeries[];
  defaultDateIso: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (series: EventSeries, dateTimeIso: string) => Promise<void>;
}

export const OccurrenceModal: React.FC<OccurrenceModalProps> = ({
  open,
  seriesList,
  defaultDateIso,
  busy,
  onClose,
  onSubmit,
}) => {
  const { t } = usePreferences();
  const [selectedSeriesId, setSelectedSeriesId] = useState('');
  const [dateTimeInput, setDateTimeInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedSeriesId(seriesList[0]?.seriesId ?? '');
    setDateTimeInput(defaultDateIso.slice(0, 16));
    setError(null);
  }, [open, seriesList, defaultDateIso]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const series = seriesList.find((s) => s.seriesId === selectedSeriesId);
    if (!series) {
      setError(t.addSingleEventNeedSeries);
      return;
    }
    if (!dateTimeInput) {
      setError(t.errStartRequired);
      return;
    }
    setError(null);
    await onSubmit(series, dateTimeInput);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-occurrence-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <h2
              id="add-occurrence-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {t.addSingleEventTitle}
            </h2>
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
          {seriesList.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.addSingleEventNeedSeries}
            </p>
          ) : (
            <>
              <div>
                <label
                  htmlFor="occ-series-select"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.addSingleEventSeriesLabel}
                </label>
                <select
                  id="occ-series-select"
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                >
                  {seriesList.map((s) => (
                    <option key={s.seriesId} value={s.seriesId}>
                      {s.name} ({t.everyHours(s.intervalHours)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="occ-datetime-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.addSingleEventDateTimeLabel}
                </label>
                <input
                  id="occ-datetime-input"
                  type="datetime-local"
                  value={dateTimeInput}
                  onChange={(e) => setDateTimeInput(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>
            </>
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
            {seriesList.length > 0 && (
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                {busy ? t.saving : t.addSingleEventConfirmBtn}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
