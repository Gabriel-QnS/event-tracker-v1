import React, { useEffect, useId, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import type { EventSeries, Occurrence } from '../types/tracker';
import { usePreferences } from '../lib/preferences';

interface BottomCounterBarProps {
  seriesList: EventSeries[];
  occurrences: Occurrence[];
}

export const BottomCounterBar: React.FC<BottomCounterBarProps> = ({
  seriesList,
  occurrences,
}) => {
  const { t } = usePreferences();
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const totalCount = occurrences.length;
  const completedCount = occurrences.filter((o) => o.completed).length;
  const remainingTotal = totalCount - completedCount;
  const overallPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const perSeries = seriesList.map((series) => {
    const items = occurrences.filter((o) => o.seriesId === series.seriesId);
    const done = items.filter((o) => o.completed).length;
    const left = items.length - done;
    const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
    return { series, done, left, total: items.length, pct };
  });

  return (
    <>
      {/* Subtle tap-outside backdrop on mobile when expanded */}
      {expanded && (
        <div
          aria-hidden="true"
          onClick={() => setExpanded(false)}
          className="no-print fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px] transition-opacity md:hidden"
        />
      )}

      <footer
        aria-label={t.liveCountersAria}
        className="no-print sticky bottom-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm transition-colors duration-200"
      >
        {/* Mobile: Growing upward menu on click + compact stationary bar (zero horizontal scrolling) */}
        <div className="md:hidden">
          <div
            id={panelId}
            aria-hidden={!expanded}
            className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
              expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
            }`}
          >
            <div className="overflow-hidden">
              <div className="max-h-[55vh] overflow-y-auto border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
                <div className="mb-3 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t.counterMenuTitle}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {completedCount}/{totalCount} ({overallPct}%)
                  </span>
                </div>

                {perSeries.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400 dark:text-slate-500">
                    {t.noActiveSeries}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {perSeries.map(({ series, done, left, total, pct }) => (
                      <li key={series.seriesId} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-3 tabular-nums">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: series.colorHex }}
                            />
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {series.name}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 shrink-0 text-xs">
                            <span
                              className={
                                left === 0
                                  ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                  : 'font-medium text-slate-700 dark:text-slate-200'
                              }
                            >
                              {left === 0 ? t.seriesComplete : t.seriesLeft(left)}
                            </span>
                            <span className="text-slate-400 dark:text-slate-500">
                              {done}/{total}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full transition-all duration-200"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: series.colorHex,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls={panelId}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors active:bg-slate-50 dark:active:bg-slate-800/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100 cursor-pointer"
          >
            <div className="flex min-w-0 items-baseline gap-2 tabular-nums">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {t.remainingCount(remainingTotal)}
              </span>
              <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                {t.ofTotal(totalCount)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="whitespace-nowrap">
                {expanded
                  ? t.counterDetailsClose
                  : perSeries.length > 0
                  ? t.seriesCountShort(perSeries.length)
                  : t.counterDetailsOpen}
              </span>
              <ChevronUp
                className={`h-4 w-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 motion-reduce:transition-none ${
                  expanded ? 'rotate-180' : ''
                }`}
              />
            </div>
          </button>
        </div>

        {/* Desktop (md+): Clean inline counter bar */}
        <div className="mx-auto hidden h-14 max-w-[1440px] items-center justify-between gap-6 px-6 md:flex">
          <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.remainingCount(remainingTotal)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t.ofTotal(totalCount)}
            </span>
          </div>

          <div className="flex items-center gap-4 overflow-x-auto py-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {perSeries.length === 0 ? (
              <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap">
                {t.noActiveSeries}
              </span>
            ) : (
              perSeries.map(({ series, left }, index) => (
                <React.Fragment key={series.seriesId}>
                  {index > 0 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 shrink-0">
                      |
                    </span>
                  )}
                  <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: series.colorHex }}
                    />
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {series.name}:
                    </span>
                    <span
                      className={
                        left === 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-slate-600 dark:text-slate-400'
                      }
                    >
                      {left === 0 ? t.seriesComplete : t.seriesLeft(left)}
                    </span>
                  </div>
                </React.Fragment>
              ))
            )}
          </div>
        </div>
      </footer>
    </>
  );
};
