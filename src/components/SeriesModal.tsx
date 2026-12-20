import React, { useEffect, useState } from 'react';
import { X, Bell } from 'lucide-react';
import {
  SCHEMA_LIMITS,
  SERIES_COLORS,
  type Board,
  type EventSeries,
  type SeriesFormInput,
} from '../types/tracker';
import { estimateOccurrenceCount, toInputDateTimeValue } from '../utils/schedule';
import { usePreferences } from '../lib/preferences';

interface SeriesModalProps {
  open: boolean;
  board: Board;
  editingSeries: EventSeries | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: SeriesFormInput) => Promise<void>;
}

export const SeriesModal: React.FC<SeriesModalProps> = ({
  open,
  board,
  editingSeries,
  busy,
  onClose,
  onSubmit,
}) => {
  const { t } = usePreferences();
  const [name, setName] = useState('');
  const [intervalHours, setIntervalHours] = useState(8);
  const [startDateInput, setStartDateInput] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [colorHex, setColorHex] = useState<string>(SERIES_COLORS[0].hex);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderOffsetMinutes, setReminderOffsetMinutes] = useState(15);
  const [shiftEntireBoard, setShiftEntireBoard] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShiftEntireBoard(true);
    if (editingSeries) {
      setName(editingSeries.name);
      setIntervalHours(editingSeries.intervalHours);
      setStartDateInput(toInputDateTimeValue(editingSeries.startDateIso));
      setDurationDays(editingSeries.durationDays);
      setColorHex(editingSeries.colorHex);
      setReminderEnabled(editingSeries.reminderEnabled);
      setReminderOffsetMinutes(editingSeries.reminderOffsetMinutes);
    } else {
      setName('');
      setIntervalHours(8);
      setStartDateInput(toInputDateTimeValue(board.startDateIso));
      setDurationDays(board.durationDays);
      setColorHex(SERIES_COLORS[2].hex);
      setReminderEnabled(true);
      setReminderOffsetMinutes(15);
    }
  }, [open, editingSeries, board]);

  if (!open) return null;

  const estimated = estimateOccurrenceCount(intervalHours, durationDays);
  const exceedsLimit = estimated > SCHEMA_LIMITS.MAX_OCCURRENCES_PER_SERIES;

  const startDateChanged =
    editingSeries !== null &&
    `${startDateInput}:00` !== editingSeries.startDateIso.slice(0, 19) &&
    startDateInput !== editingSeries.startDateIso.slice(0, 16);

  const scheduleChanged =
    editingSeries !== null &&
    (intervalHours !== editingSeries.intervalHours ||
      startDateChanged ||
      durationDays !== editingSeries.durationDays);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t.errNameRequired);
      return;
    }
    if (trimmed.length > SCHEMA_LIMITS.SERIES_NAME_MAX) {
      setError(t.errNameMax(SCHEMA_LIMITS.SERIES_NAME_MAX));
      return;
    }
    if (!Number.isFinite(intervalHours) || intervalHours < 1 || intervalHours > 168) {
      setError(t.errIntervalRange);
      return;
    }
    if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 31) {
      setError(t.errDurationRange);
      return;
    }
    if (!startDateInput) {
      setError(t.errStartRequired);
      return;
    }
    if (exceedsLimit) {
      setError(t.errMaxCells(estimated, SCHEMA_LIMITS.MAX_OCCURRENCES_PER_SERIES));
      return;
    }

    setError(null);
    await onSubmit({
      name: trimmed,
      intervalHours,
      startDateIso: startDateInput,
      durationDays,
      colorHex,
      reminderEnabled,
      reminderOffsetMinutes,
      shiftEntireBoard: editingSeries && startDateChanged ? shiftEntireBoard : undefined,
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="series-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h2 id="series-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingSeries ? t.editSeriesTitle(editingSeries.name) : t.newSeriesTitle}
          </h2>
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

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="series-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.seriesNameLabel}
            </label>
            <input
              id="series-name"
              type="text"
              maxLength={SCHEMA_LIMITS.SERIES_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.seriesNamePlaceholder}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="series-interval" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.intervalLabel}
              </label>
              <input
                id="series-interval"
                type="number"
                min={1}
                max={168}
                step={1}
                value={intervalHours}
                onChange={(e) => setIntervalHours(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
              />
            </div>

            <div>
              <label htmlFor="series-duration" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.durationLabel}
              </label>
              <input
                id="series-duration"
                type="number"
                min={1}
                max={31}
                step={1}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="series-start" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.startDateTimeLabel}
            </label>
            <input
              id="series-start"
              type="datetime-local"
              value={startDateInput}
              onChange={(e) => setStartDateInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.colorTagLabel}
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {SERIES_COLORS.map((c) => {
                const selected = colorHex.toLowerCase() === c.hex.toLowerCase();
                const label = t.colors[c.hex] ?? c.label;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setColorHex(c.hex)}
                    title={label}
                    aria-label={label}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform cursor-pointer ${
                      selected
                        ? 'border-slate-900 dark:border-slate-100 scale-105'
                        : 'border-transparent hover:scale-105'
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-full"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <label htmlFor="series-reminder-toggle" className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {t.smartReminderLabel}
                </label>
              </div>
              <input
                id="series-reminder-toggle"
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 focus:ring-slate-900 dark:focus:ring-slate-400 cursor-pointer"
              />
            </div>

            {reminderEnabled && (
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="reminder-offset" className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {t.notifyBeforeLabel}
                </label>
                <select
                  id="reminder-offset"
                  value={reminderOffsetMinutes}
                  onChange={(e) => setReminderOffsetMinutes(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none tabular-nums"
                >
                  <option value={0}>{t.offset0}</option>
                  <option value={5}>{t.offset5}</option>
                  <option value={10}>{t.offset10}</option>
                  <option value={15}>{t.offset15}</option>
                  <option value={30}>{t.offset30}</option>
                  <option value={60}>{t.offset60}</option>
                </select>
              </div>
            )}
          </div>

          {startDateChanged && (
            <label
              htmlFor="shift-entire-board"
              className="flex items-start gap-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 px-3.5 py-3 cursor-pointer"
            >
              <input
                id="shift-entire-board"
                type="checkbox"
                checked={shiftEntireBoard}
                onChange={(e) => setShiftEntireBoard(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 focus:ring-slate-900 dark:focus:ring-slate-400 cursor-pointer shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                  {t.shiftEntireBoardLabel}
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {t.shiftEntireBoardHelp}
                </span>
              </span>
            </label>
          )}

          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs tabular-nums ${
              exceedsLimit
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.generatesPrefix}{' '}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">{estimated}</strong>{' '}
            {t.generatesSuffix(estimated, intervalHours || 0, durationDays || 0)}
            {scheduleChanged && (
              <>
                <span className="mt-1.5 block text-amber-700 dark:text-amber-400">
                  {t.rescheduleWarning}
                </span>
                <span className="mt-1 block text-emerald-700 dark:text-emerald-400">
                  {t.reschedulePreserveHint}
                </span>
              </>
            )}
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || exceedsLimit}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
            >
              {busy ? t.saving : editingSeries ? t.saveChanges : t.createSeries}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
