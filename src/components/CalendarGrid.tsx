import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarPlus,
  Check,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import type { Board, EventSeries, Occurrence } from '../types/tracker';
import { buildDayBuckets, formatTimeShort } from '../utils/schedule';

interface CalendarGridProps {
  board: Board;
  seriesList: EventSeries[];
  occurrences: Occurrence[];
  togglingIds: Set<string>;
  onToggleOccurrence: (occ: Occurrence, nextCompleted: boolean) => void;
  onEditSeries: (series: EventSeries) => void;
  onDeleteSeries: (series: EventSeries) => void;
  onExportSeriesIcs: (seriesId?: string) => void;
  onNewSeries: () => void;
}

type StatusFilter = 'all' | 'remaining' | 'completed';

export const CalendarGrid: React.FC<CalendarGridProps> = ({
  board,
  seriesList,
  occurrences,
  togglingIds,
  onToggleOccurrence,
  onEditSeries,
  onDeleteSeries,
  onExportSeriesIcs,
  onNewSeries,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.seriesId, s])),
    [seriesList]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredOccurrences = useMemo(() => {
    return occurrences.filter((occ) => {
      if (selectedSeriesId !== 'all' && occ.seriesId !== selectedSeriesId) return false;
      if (statusFilter === 'remaining' && occ.completed) return false;
      if (statusFilter === 'completed' && !occ.completed) return false;
      if (normalizedQuery) {
        const s = seriesMap.get(occ.seriesId);
        const hay = `${s?.name ?? ''} ${occ.scheduledAtIso} day ${occ.dayNumber}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [occurrences, selectedSeriesId, statusFilter, normalizedQuery, seriesMap]);

  const dayBuckets = useMemo(
    () => buildDayBuckets(board, filteredOccurrences),
    [board, filteredOccurrences]
  );

  const allDayTotals = useMemo(() => {
    const map = new Map<number, { total: number; done: number }>();
    for (const occ of occurrences) {
      const entry = map.get(occ.dayNumber) ?? { total: 0, done: 0 };
      entry.total += 1;
      if (occ.completed) entry.done += 1;
      map.set(occ.dayNumber, entry);
    }
    return map;
  }, [occurrences]);

  const nowMs = Date.now();
  const nextDueId = useMemo(() => {
    const upcoming = occurrences
      .filter((o) => !o.completed && o.scheduledMs >= nowMs - 3_600_000)
      .sort((a, b) => a.scheduledMs - b.scheduledMs);
    return upcoming[0]?.occurrenceId ?? null;
  }, [occurrences, nowMs]);

  return (
    <div className="space-y-5">
      {/* Series Legend & Inline Management */}
      <section aria-label="Event series overview" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <span>Event Series ({seriesList.length})</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onExportSeriesIcs(selectedSeriesId === 'all' ? undefined : selectedSeriesId)}
              disabled={seriesList.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Export .ics
            </button>
          </div>
        </div>

        {seriesList.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-slate-600">No event series on this board yet.</p>
            <button
              type="button"
              onClick={onNewSeries}
              className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 cursor-pointer"
            >
              Add First Series
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {seriesList.map((series) => {
              const items = occurrences.filter((o) => o.seriesId === series.seriesId);
              const done = items.filter((o) => o.completed).length;
              const left = items.length - done;
              const isSelected = selectedSeriesId === series.seriesId;

              return (
                <div
                  key={series.seriesId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors sm:px-5 ${
                    isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSeriesId((prev) =>
                        prev === series.seriesId ? 'all' : series.seriesId
                      )
                    }
                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: series.colorHex }}
                    />
                    <span className="truncate text-sm font-medium text-slate-900">
                      {series.name}
                    </span>
                    <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden sm:inline text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      Every {series.intervalHours}h
                    </span>
                    <span className="hidden md:inline text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden md:inline text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {left} left of {items.length}
                    </span>
                    {series.reminderEnabled && (
                      <>
                        <span className="hidden lg:inline text-xs text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="hidden lg:inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          <Bell className="h-3 w-3" />
                          {series.reminderOffsetMinutes === 0
                            ? 'At time'
                            : `${series.reminderOffsetMinutes}m before`}
                        </span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditSeries(series)}
                      title={`Edit or rename ${series.name}`}
                      aria-label={`Edit or rename ${series.name}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSeries(series)}
                      title={`Delete ${series.name}`}
                      aria-label={`Delete ${series.name}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by series or day..."
            aria-label="Filter scheduled occurrences"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedSeriesId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedSeriesId('all')}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Show all series
            </button>
          )}
          <div
            role="group"
            aria-label="Filter by completion status"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          >
            {(['all', 'remaining', 'completed'] as StatusFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`h-8 rounded-md px-3 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Responsive Day Columns Grid */}
      <section aria-label="Calendar grid" className="overflow-x-auto pb-2">
        <div
          className={`grid gap-4 ${
            dayBuckets.length <= 7
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7'
              : 'grid-flow-col auto-cols-[minmax(200px,1fr)]'
          }`}
        >
          {dayBuckets.map((day) => {
            const totals = allDayTotals.get(day.dayNumber) ?? { total: 0, done: 0 };
            const pct = totals.total > 0 ? Math.round((totals.done / totals.total) * 100) : 0;

            return (
              <div
                key={day.dayNumber}
                className="flex min-w-[180px] flex-col rounded-xl border border-slate-200 bg-white"
              >
                <div className="border-b border-slate-200 px-3.5 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                      Day {day.dayNumber}
                    </h3>
                    <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                      {totals.done}/{totals.total}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {day.shortWeekday}, {day.shortDate}
                  </p>
                  <div
                    className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Day ${day.dayNumber} completion`}
                  >
                    <div
                      className="h-full rounded-full bg-slate-900 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-2 p-2.5">
                  {day.occurrences.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No matching events
                    </p>
                  ) : (
                    day.occurrences.map((occ) => {
                      const series = seriesMap.get(occ.seriesId);
                      if (!series) return null;
                      const isBusy = togglingIds.has(occ.occurrenceId);
                      const isNextDue = occ.occurrenceId === nextDueId;
                      const isOverdue = !occ.completed && occ.scheduledMs < nowMs - 3_600_000;
                      const timeText = formatTimeShort(occ.scheduledMs);
                      const doneTimeText = occ.completed
                        ? formatTimeShort(occ.completedAt?.toMillis?.() ?? occ.completedAtMs ?? occ.scheduledMs)
                        : '';

                      return (
                        <button
                          key={occ.occurrenceId}
                          type="button"
                          role="checkbox"
                          aria-checked={occ.completed}
                          aria-label={`${series.name} on Day ${occ.dayNumber} at ${timeText}, ${
                            occ.completed ? 'completed' : isOverdue ? 'overdue' : 'remaining'
                          }`}
                          disabled={isBusy}
                          onClick={() => onToggleOccurrence(occ, !occ.completed)}
                          className={`group flex min-h-[54px] w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900 ${
                            occ.completed
                              ? 'border-slate-100 bg-slate-50 text-slate-500 hover:bg-slate-100'
                              : isNextDue
                              ? 'border-blue-300 bg-blue-50/40 text-slate-900 hover:bg-blue-50/70'
                              : isOverdue
                              ? 'border-rose-200 bg-white text-slate-900 hover:bg-rose-50/40'
                              : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'
                          } ${isBusy ? 'opacity-60' : ''}`}
                        >
                          <span
                            className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                              occ.completed
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white group-hover:border-slate-500'
                            }`}
                          >
                            {occ.completed && <Check className="h-3 w-3" strokeWidth={2.75} />}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: series.colorHex }}
                              />
                              <span
                                className={`truncate text-xs font-medium ${
                                  occ.completed ? 'line-through text-slate-500' : 'text-slate-900'
                                }`}
                              >
                                {series.name}
                              </span>
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-tight tabular-nums">
                              <span className="font-mono text-slate-600">{timeText}</span>
                              {occ.completed ? (
                                <span className="text-emerald-700 font-medium truncate">
                                  Done · {doneTimeText}
                                </span>
                              ) : isNextDue ? (
                                <span className="text-blue-700 font-medium">Next due</span>
                              ) : isOverdue ? (
                                <span className="text-rose-700 font-medium">Overdue</span>
                              ) : (
                                <span className="text-slate-400">Due</span>
                              )}
                            </div>

                            {occ.completed && occ.completedByName && (
                              <p className="mt-0.5 truncate text-[10px] text-slate-400">
                                {occ.completedByName}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
