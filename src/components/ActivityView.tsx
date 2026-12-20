import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AuditAction, AuditLog } from '../types/tracker';

interface ActivityViewProps {
  logs: AuditLog[];
}

const ACTION_LABELS: Record<AuditAction, string> = {
  board_created: 'Board created',
  board_updated: 'Board updated',
  series_created: 'Series added',
  series_renamed: 'Series renamed',
  series_updated: 'Series updated',
  series_deleted: 'Series deleted',
  occurrence_completed: 'Completed',
  occurrence_unchecked: 'Reopened',
};

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'M';
}

export const ActivityView: React.FC<ActivityViewProps> = ({ logs }) => {
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (q) {
        const hay = `${log.actorName} ${log.summary} ${ACTION_LABELS[log.action]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, query, actionFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Activity & Audit Log</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Immutable record of who checked off, renamed, or changed items on this board.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search user or event..."
              aria-label="Search activity logs"
              className="h-9 w-52 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as 'all' | AuditAction)}
            aria-label="Filter activity by action type"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">All actions</option>
            <option value="occurrence_completed">Completed</option>
            <option value="occurrence_unchecked">Reopened</option>
            <option value="series_created">Series added</option>
            <option value="series_renamed">Series renamed</option>
            <option value="series_updated">Series updated</option>
            <option value="series_deleted">Series deleted</option>
            <option value="board_updated">Board updated</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No matching activity entries recorded yet.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((log) => {
              const timestamp = log.createdAt?.toDate?.();
              const formattedTime = timestamp
                ? timestamp.toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    second: '2-digit',
                  })
                : 'Just now';

              return (
                <li key={log.logId} className="flex items-start gap-3.5 px-5 py-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                    {getInitials(log.actorName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm text-slate-900">
                        <span className="font-medium">{log.actorName}</span>{' '}
                        <span className="text-slate-600">{log.summary}</span>
                      </p>
                      <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formattedTime}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {ACTION_LABELS[log.action]}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
