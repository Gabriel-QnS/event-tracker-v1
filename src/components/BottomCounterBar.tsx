import React from 'react';
import type { EventSeries, Occurrence } from '../types/tracker';

interface BottomCounterBarProps {
  seriesList: EventSeries[];
  occurrences: Occurrence[];
}

export const BottomCounterBar: React.FC<BottomCounterBarProps> = ({
  seriesList,
  occurrences,
}) => {
  const totalCount = occurrences.length;
  const completedCount = occurrences.filter((o) => o.completed).length;
  const remainingTotal = totalCount - completedCount;

  const perSeries = seriesList.map((series) => {
    const items = occurrences.filter((o) => o.seriesId === series.seriesId);
    const left = items.filter((o) => !o.completed).length;
    return { series, left, total: items.length };
  });

  return (
    <footer
      aria-label="Live remaining event counters"
      className="no-print sticky bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6">
        <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
          <span className="text-sm font-semibold text-slate-900">
            {remainingTotal} remaining
          </span>
          <span className="text-xs text-slate-500">
            of {totalCount} total
          </span>
        </div>

        <div className="flex items-center gap-4 overflow-x-auto py-1 text-xs text-slate-600 tabular-nums">
          {perSeries.length === 0 ? (
            <span className="text-slate-400 whitespace-nowrap">No active series</span>
          ) : (
            perSeries.map(({ series, left }, index) => (
              <React.Fragment key={series.seriesId}>
                {index > 0 && (
                  <span aria-hidden="true" className="text-slate-300 shrink-0">
                    |
                  </span>
                )}
                <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: series.colorHex }}
                  />
                  <span className="font-medium text-slate-800">{series.name}:</span>
                  <span className={left === 0 ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                    {left === 0 ? 'Complete' : `${left} left`}
                  </span>
                </div>
              </React.Fragment>
            ))
          )}
        </div>
      </div>
    </footer>
  );
};
