import React, { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import type { Board, EventSeries, Occurrence } from '../types/tracker';
import {
  buildCsvContent,
  computeSeriesAnalytics,
  ON_TIME_WINDOW_MINUTES,
  safeFileName,
  triggerFileDownload,
} from '../utils/schedule';
import { usePreferences } from '../lib/preferences';

interface AnalyticsViewProps {
  board: Board;
  seriesList: EventSeries[];
  occurrences: Occurrence[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  board,
  seriesList,
  occurrences,
}) => {
  const { t, locale } = usePreferences();
  const analytics = useMemo(
    () => computeSeriesAnalytics(board, seriesList, occurrences, locale),
    [board, seriesList, occurrences, locale]
  );

  const totalCount = occurrences.length;
  const completedCount = occurrences.filter((o) => o.completed).length;
  const overallPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const totalOnTime = analytics.reduce((acc, a) => acc + a.onTimeCount, 0);
  const overallOnTimePct = completedCount > 0 ? Math.round((totalOnTime / completedCount) * 100) : 0;
  const bestOverallStreak = analytics.reduce((max, a) => Math.max(max, a.bestStreak), 0);

  const handleExportCsv = () => {
    const csv = buildCsvContent(board, seriesList, occurrences);
    triggerFileDownload(
      csv,
      `${safeFileName(board.title)}-report.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handlePrintSummary = () => {
    window.print();
  };

  if (seriesList.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-12 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t.analyticsEmpty}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.analyticsTitle}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {t.analyticsSubtitle(ON_TIME_WINDOW_MINUTES)}
          </p>
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={handlePrintSummary}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-xs font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            {t.printPdf}
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpiCompletion}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {overallPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t.kpiDoneOf(completedCount, totalCount)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpiOnTime}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {completedCount > 0 ? `${overallOnTimePct}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalOnTime} {t.kpiWithin(ON_TIME_WINDOW_MINUTES)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpiBestStreak}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {bestOverallStreak}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.kpiConsecutive}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpiRemaining}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalCount - completedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.kpiAcrossSeries(seriesList.length)}
          </p>
        </div>
      </div>

      {/* Per-Series Breakdown & Daily Bars */}
      <div className="space-y-4">
        {analytics.map((stat) => (
          <section
            key={stat.series.seriesId}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: stat.series.colorHex }}
                />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {stat.series.name}
                </h3>
                <span className="text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {t.everyHours(stat.series.intervalHours)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  {t.completedShort}:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {stat.completed}/{stat.total}
                  </strong>{' '}
                  ({stat.completionPct}%)
                </span>
                <span>
                  {t.onTimeShort}:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {stat.completed > 0 ? `${stat.onTimePct}%` : '—'}
                  </strong>
                </span>
                <span>
                  {t.currentStreakShort}:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {stat.currentStreak}
                  </strong>
                </span>
                <span>
                  {t.bestShort}:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {stat.bestStreak}
                  </strong>
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {stat.dailyStats.map((d) => (
                <div key={d.dayNumber} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {t.day} {d.dayNumber}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {d.completed}/{d.total} ({d.pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${d.pct}%`,
                        backgroundColor: stat.series.colorHex,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">{d.label}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
