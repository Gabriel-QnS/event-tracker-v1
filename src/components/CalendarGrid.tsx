import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  CalendarPlus,
  Check,
  Clock,
  CloudUpload,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Board,
  CompletedArchiveItem,
  EventSeries,
  Occurrence,
  SeriesComment,
} from '../types/tracker';
import {
  buildDayBuckets,
  formatDateTimeCompact,
  formatTimeShort,
  getEffectiveCompletedMs,
} from '../utils/schedule';
import { usePreferences } from '../lib/preferences';

interface CalendarGridProps {
  board: Board;
  seriesList: EventSeries[];
  occurrences: Occurrence[];
  seriesComments: SeriesComment[];
  completedArchive: CompletedArchiveItem[];
  togglingIds: Set<string>;
  pendingSyncIds?: Set<string>;
  onToggleOccurrence: (occ: Occurrence, nextCompleted: boolean) => void;
  onEditSeries: (series: EventSeries) => void;
  onDeleteSeries: (series: EventSeries) => void;
  onOpenSeriesDetails: (series: EventSeries) => void;
  onExportSeriesIcs: (seriesId?: string) => void;
  onNewSeries: () => void;
  onAddOccurrence: (dayNumber: number, dateKey: string) => void;
  onEditOccurrence: (occ: Occurrence) => void;
  onDeleteOccurrence: (occ: Occurrence) => void;
  onRemoveArchiveItem: (archiveId: string) => void;
  onClearArchive: () => void;
}

type StatusFilter = 'all' | 'remaining' | 'completed';

export const CalendarGrid: React.FC<CalendarGridProps> = ({
  board,
  seriesList,
  occurrences,
  seriesComments,
  completedArchive,
  togglingIds,
  pendingSyncIds,
  onToggleOccurrence,
  onEditSeries,
  onDeleteSeries,
  onOpenSeriesDetails,
  onExportSeriesIcs,
  onNewSeries,
  onAddOccurrence,
  onEditOccurrence,
  onDeleteOccurrence,
  onRemoveArchiveItem,
  onClearArchive,
}) => {
  const { t, locale, hour12 } = usePreferences();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.seriesId, s])),
    [seriesList]
  );

  const commentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of seriesComments) {
      map.set(c.seriesId, (map.get(c.seriesId) ?? 0) + 1);
    }
    return map;
  }, [seriesComments]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredOccurrences = useMemo(() => {
    return occurrences.filter((occ) => {
      if (selectedSeriesId !== 'all' && occ.seriesId !== selectedSeriesId) return false;
      if (statusFilter === 'remaining' && occ.completed) return false;
      if (statusFilter === 'completed' && !occ.completed) return false;
      if (normalizedQuery) {
        const s = seriesMap.get(occ.seriesId);
        const hay = `${s?.name ?? ''} ${s?.category ?? ''} ${s?.responsible ?? ''} ${s?.location ?? ''} ${s?.description ?? ''} ${occ.scheduledAtIso} day dia ${occ.dayNumber}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [occurrences, selectedSeriesId, statusFilter, normalizedQuery, seriesMap]);

  const dayBuckets = useMemo(
    () => buildDayBuckets(board, filteredOccurrences, locale),
    [board, filteredOccurrences, locale]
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

  const statusLabels: Record<StatusFilter, string> = {
    all: t.statusAll,
    remaining: t.statusRemaining,
    completed: t.statusCompleted,
  };

  return (
    <div className="space-y-5">
      {/* Series Legend & Inline Management */}
      <section
        aria-label={t.seriesOverviewTitle(seriesList.length)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            <span>{t.seriesOverviewTitle(seriesList.length)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewSeries}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 text-xs font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.addRepeatableBtn}</span>
              <span className="sm:hidden">{t.newSeries}</span>
            </button>
            <button
              type="button"
              onClick={() => onExportSeriesIcs(selectedSeriesId === 'all' ? undefined : selectedSeriesId)}
              disabled={seriesList.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {t.exportIcs}
            </button>
          </div>
        </div>

        {seriesList.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.noSeriesYet}</p>
            <button
              type="button"
              onClick={onNewSeries}
              className="mt-3 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white cursor-pointer"
            >
              {t.addFirstSeries}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {seriesList.map((series) => {
              const items = occurrences.filter((o) => o.seriesId === series.seriesId);
              const done = items.filter((o) => o.completed).length;
              const left = items.length - done;
              const isSelected = selectedSeriesId === series.seriesId;
              const commentCount = commentCounts.get(series.seriesId) ?? 0;
              const priority = series.priority ?? 'normal';
              const priorityTone =
                priority === 'critical'
                  ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : priority === 'high'
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';

              return (
                <div
                  key={series.seriesId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors sm:px-5 ${
                    isSelected
                      ? 'bg-slate-50 dark:bg-slate-800/60'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSeriesId((prev) =>
                        prev === series.seriesId ? 'all' : series.seriesId
                      )
                    }
                    className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left cursor-pointer"
                  >
                    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: series.colorHex }}
                      />
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {series.name}
                      </span>
                      {priority !== 'normal' && (
                        <span className={`inline-flex items-center rounded border px-1.5 py-0 text-[10px] font-medium ${priorityTone}`}>
                          {t.seriesMetaPriorityOptions[priority]}
                        </span>
                      )}
                      {series.category && (
                        <span className="hidden sm:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-1.5 py-0 text-[10px] text-slate-600 dark:text-slate-300">
                          {series.category}
                        </span>
                      )}
                      <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {t.everyHours(series.intervalHours)}
                      </span>
                      <span className="hidden md:inline text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {t.leftOfTotal(left, items.length)}
                      </span>
                      {series.reminderEnabled && (
                        <>
                          <span className="hidden lg:inline text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="hidden lg:inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            <Bell className="h-3 w-3" />
                            {series.reminderOffsetMinutes === 0
                              ? t.atTime
                              : t.minBefore(series.reminderOffsetMinutes)}
                          </span>
                        </>
                      )}
                    </div>

                    {(series.responsible || series.description) && (
                      <p className="w-full truncate pl-5 text-xs text-slate-500 dark:text-slate-400">
                        {series.responsible ? `${series.responsible}` : ''}
                        {series.responsible && series.description ? ' · ' : ''}
                        {series.description ?? ''}
                      </p>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenSeriesDetails(series)}
                      title={t.seriesDetailsAria(series.name)}
                      aria-label={t.seriesDetailsAria(series.name)}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span className="tabular-nums">
                        {commentCount > 0 ? commentCount : <span className="hidden sm:inline">{t.seriesDetailsBtn}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSeries(series)}
                      title={t.editOrRename(series.name)}
                      aria-label={t.editOrRename(series.name)}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{t.edit}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSeries(series)}
                      title={t.deleteSeriesAria(series.name)}
                      aria-label={t.deleteSeriesAria(series.name)}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{t.delete}</span>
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
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.filterPlaceholder}
            aria-label={t.filterAria}
            className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedSeriesId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedSeriesId('all')}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.showAllSeries}
            </button>
          )}
          <div
            role="group"
            aria-label={t.statusFilterAria}
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-0.5"
          >
            {(['all', 'remaining', 'completed'] as StatusFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`h-8 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {statusLabels[key]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Responsive Day Columns Grid */}
      <section aria-label={t.tabSchedule} className="overflow-x-auto pb-2">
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
                className="flex min-w-[180px] flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.day} {day.dayNumber}
                    </h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {totals.done}/{totals.total}
                      </span>
                      {seriesList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onAddOccurrence(day.dayNumber, day.dateKey)}
                          title={t.addSingleEventOnDay(day.dayNumber)}
                          aria-label={t.addSingleEventOnDay(day.dayNumber)}
                          className="no-print inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {day.shortWeekday}, {day.shortDate}
                  </p>
                  <div
                    className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${t.day} ${day.dayNumber}`}
                  >
                    <div
                      className="h-full rounded-full bg-slate-900 dark:bg-slate-100 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-2 p-2.5">
                  {day.occurrences.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                      {t.noMatchingEvents}
                    </p>
                  ) : (
                    day.occurrences.map((occ) => {
                      const series = seriesMap.get(occ.seriesId);
                      if (!series) return null;
                      const isBusy = togglingIds.has(occ.occurrenceId);
                      const isPendingSync = Boolean(pendingSyncIds?.has(occ.occurrenceId));
                      const isNextDue = occ.occurrenceId === nextDueId;
                      const isOverdue = !occ.completed && occ.scheduledMs < nowMs - 3_600_000;
                      const timeText = formatTimeShort(occ.scheduledMs, locale, hour12);
                      const hasRecordedDoneTime = occ.completedTimeRecorded !== false;
                      const doneTimeText =
                        occ.completed && hasRecordedDoneTime
                          ? formatTimeShort(
                              getEffectiveCompletedMs(occ) ?? occ.scheduledMs,
                              locale,
                              hour12
                            )
                          : '';

                      return (
                        <div
                          key={occ.occurrenceId}
                          className={`group relative flex min-h-[54px] w-full items-start gap-1 rounded-lg border transition-colors ${
                            occ.completed
                              ? 'border-slate-100 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/60 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                              : isNextDue
                              ? 'border-blue-300 dark:border-blue-500/50 bg-blue-50/40 dark:bg-blue-950/35 text-slate-900 dark:text-slate-100 hover:bg-blue-50/70 dark:hover:bg-blue-950/55'
                              : isOverdue
                              ? 'border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-rose-50/40 dark:hover:bg-rose-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          } ${isBusy ? 'opacity-60' : ''}`}
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={occ.completed}
                            aria-label={`${series.name} ${t.day} ${occ.dayNumber} ${timeText}, ${
                              occ.completed ? t.doneLabel : isOverdue ? t.overdueLabel : t.dueLabel
                            }`}
                            disabled={isBusy}
                            onClick={() => onToggleOccurrence(occ, !occ.completed)}
                            className="flex min-w-0 flex-1 items-start gap-2.5 px-2.5 py-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 rounded-lg"
                          >
                            <span
                              className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                                occ.completed
                                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 group-hover:border-slate-500 dark:group-hover:border-slate-400'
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
                                    occ.completed
                                      ? 'line-through text-slate-500 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {series.name}
                                </span>
                              </div>

                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-tight tabular-nums">
                                <span className="font-mono text-slate-600 dark:text-slate-400">
                                  {timeText}
                                </span>
                                {occ.completed ? (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-medium truncate">
                                    {hasRecordedDoneTime
                                      ? `${t.doneLabel} · ${doneTimeText}`
                                      : t.completedSimpleLabel}
                                  </span>
                                ) : isNextDue ? (
                                  <span className="text-blue-700 dark:text-blue-400 font-medium">
                                    {t.nextDueLabel}
                                  </span>
                                ) : isOverdue ? (
                                  <span className="text-rose-700 dark:text-rose-400 font-medium">
                                    {t.overdueLabel}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">
                                    {t.dueLabel}
                                  </span>
                                )}
                                {isPendingSync && (
                                  <span
                                    title={t.pwaPendingSyncBadge}
                                    className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium"
                                  >
                                    <CloudUpload className="h-3 w-3 shrink-0" />
                                    {t.pwaPendingSyncShort}
                                  </span>
                                )}
                              </div>

                              {occ.completed && occ.completedByName && (
                                <p className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                                  {occ.completedByName}
                                </p>
                              )}
                            </div>
                          </button>

                          <div className="no-print flex shrink-0 flex-col items-center gap-0.5 pt-1 pr-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onEditOccurrence(occ)}
                              title={t.editOccurrenceAria(series.name)}
                              aria-label={t.editOccurrenceAria(series.name)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 dark:text-slate-500 opacity-80 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 sm:opacity-40 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                            >
                              <Clock className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onDeleteOccurrence(occ)}
                              title={t.deleteOccurrenceAria(series.name)}
                              aria-label={t.deleteOccurrenceAria(series.name)}
                              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 dark:text-slate-600 opacity-70 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Saved Completed Events Archive (preserved across schedule shifts) */}
      {completedArchive.length > 0 && (
        <section
          aria-label={t.savedCompletionsTitle(completedArchive.length)}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-start gap-2.5">
              <Archive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {t.savedCompletionsTitle(completedArchive.length)}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.savedCompletionsSubtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearArchive}
              className="no-print inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.clearArchiveLabel}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:p-5">
            {completedArchive.map((item) => (
              <div
                key={item.archiveId}
                className="flex items-start justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.seriesColor }}
                    />
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.seriesName}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                    {t.savedOriginalLabel}: {formatDateTimeCompact(item.originalScheduledMs, locale, hour12)}
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    {t.day} {item.originalDayNumber}
                  </p>
                  <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {t.savedCompletedAtLabel}: {formatDateTimeCompact(item.completedAtMs, locale, hour12)}
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">{item.completedByName}</span>
                  </p>
                  {item.reason && (
                    <p className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                      {item.reason === 'start_shifted' || item.reason === 'rescheduled'
                        ? t.rescheduleReasonLabel
                        : item.reason}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveArchiveItem(item.archiveId)}
                  title={t.removeArchivedLabel}
                  aria-label={t.removeArchivedLabel}
                  className="no-print shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
