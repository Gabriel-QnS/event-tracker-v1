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
  const [name, setName] = useState('');
  const [intervalHours, setIntervalHours] = useState(8);
  const [startDateInput, setStartDateInput] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [colorHex, setColorHex] = useState<string>(SERIES_COLORS[0].hex);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderOffsetMinutes, setReminderOffsetMinutes] = useState(15);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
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

  const scheduleChanged =
    editingSeries !== null &&
    (intervalHours !== editingSeries.intervalHours ||
      `${startDateInput}:00` !== editingSeries.startDateIso.slice(0, 19) &&
      startDateInput !== editingSeries.startDateIso.slice(0, 16) ||
      durationDays !== editingSeries.durationDays);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name for this event series.');
      return;
    }
    if (trimmed.length > SCHEMA_LIMITS.SERIES_NAME_MAX) {
      setError(`Series name must be ${SCHEMA_LIMITS.SERIES_NAME_MAX} characters or fewer.`);
      return;
    }
    if (!Number.isFinite(intervalHours) || intervalHours < 1 || intervalHours > 168) {
      setError('Interval must be between 1 and 168 hours.');
      return;
    }
    if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 31) {
      setError('Duration must be between 1 and 31 days.');
      return;
    }
    if (!startDateInput) {
      setError('Choose a start date and time.');
      return;
    }
    if (exceedsLimit) {
      setError(
        `This schedule generates ${estimated} cells (maximum is ${SCHEMA_LIMITS.MAX_OCCURRENCES_PER_SERIES} per series). Increase the interval or shorten the duration.`
      );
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
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="series-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="series-modal-title" className="text-base font-semibold text-slate-900">
            {editingSeries ? `Edit "${editingSeries.name}"` : 'New Event Series'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="series-name" className="block text-sm font-medium text-slate-800">
              Series Name
            </label>
            <input
              id="series-name"
              type="text"
              maxLength={SCHEMA_LIMITS.SERIES_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Antibiotic Dose, Hydration Check"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="series-interval" className="block text-sm font-medium text-slate-800">
                Repeat Interval (hours)
              </label>
              <input
                id="series-interval"
                type="number"
                min={1}
                max={168}
                step={1}
                value={intervalHours}
                onChange={(e) => setIntervalHours(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label htmlFor="series-duration" className="block text-sm font-medium text-slate-800">
                Duration (days)
              </label>
              <input
                id="series-duration"
                type="number"
                min={1}
                max={31}
                step={1}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="series-start" className="block text-sm font-medium text-slate-800">
              Start Date & Time
            </label>
            <input
              id="series-start"
              type="datetime-local"
              value={startDateInput}
              onChange={(e) => setStartDateInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800">Color Tag</span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {SERIES_COLORS.map((c) => {
                const selected = colorHex.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setColorHex(c.hex)}
                    title={c.label}
                    aria-label={`Color ${c.label}`}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform cursor-pointer ${
                      selected ? 'border-slate-900 scale-105' : 'border-transparent hover:scale-105'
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

          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-slate-500" />
                <label htmlFor="series-reminder-toggle" className="text-sm font-medium text-slate-800">
                  Smart Reminder Alert
                </label>
              </div>
              <input
                id="series-reminder-toggle"
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
              />
            </div>

            {reminderEnabled && (
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="reminder-offset" className="text-xs text-slate-600 whitespace-nowrap">
                  Notify before event:
                </label>
                <select
                  id="reminder-offset"
                  value={reminderOffsetMinutes}
                  onChange={(e) => setReminderOffsetMinutes(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none tabular-nums"
                >
                  <option value={0}>At scheduled time</option>
                  <option value={5}>5 minutes before</option>
                  <option value={10}>10 minutes before</option>
                  <option value={15}>15 minutes before</option>
                  <option value={30}>30 minutes before</option>
                  <option value={60}>1 hour before</option>
                </select>
              </div>
            )}
          </div>

          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs tabular-nums ${
              exceedsLimit
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            Generates <strong className="font-semibold text-slate-900">{estimated}</strong> occurrence{' '}
            {estimated === 1 ? 'cell' : 'cells'} (every {intervalHours || 0}h across {durationDays || 0} day
            {durationDays === 1 ? '' : 's'}).
            {scheduleChanged && (
              <span className="mt-1 block text-amber-700">
                Changing the interval, start date, or duration will regenerate this series&apos; occurrence cells.
              </span>
            )}
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || exceedsLimit}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving...' : editingSeries ? 'Save Changes' : 'Create Series'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
