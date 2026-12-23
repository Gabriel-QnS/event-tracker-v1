import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AuditAction, AuditLog } from '../types/tracker';
import { usePreferences } from '../lib/preferences';
import { formatDateTimeFull } from '../utils/schedule';

interface ActivityViewProps {
  logs: AuditLog[];
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'M'
  );
}

export const ActivityView: React.FC<ActivityViewProps> = ({ logs }) => {
  const { t, locale, hour12 } = usePreferences();
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (q) {
        const hay = `${log.actorName} ${log.summary} ${t.actionLabels[log.action]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, query, actionFilter, t]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.activityTitle}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {t.activitySubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.activitySearchPlaceholder}
              aria-label={t.activitySearchAria}
              className="h-9 w-52 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as 'all' | AuditAction)}
            aria-label={t.activityFilterAria}
            className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
          >
            <option value="all">{t.activityAllActions}</option>
            <option value="occurrence_completed">{t.actionLabels.occurrence_completed}</option>
            <option value="occurrence_unchecked">{t.actionLabels.occurrence_unchecked}</option>
            <option value="occurrence_created">{t.actionLabels.occurrence_created}</option>
            <option value="occurrence_rescheduled">{t.actionLabels.occurrence_rescheduled}</option>
            <option value="occurrence_deleted">{t.actionLabels.occurrence_deleted}</option>
            <option value="series_created">{t.actionLabels.series_created}</option>
            <option value="series_renamed">{t.actionLabels.series_renamed}</option>
            <option value="series_updated">{t.actionLabels.series_updated}</option>
            <option value="series_deleted">{t.actionLabels.series_deleted}</option>
            <option value="series_comment_added">{t.actionLabels.series_comment_added}</option>
            <option value="series_comment_deleted">{t.actionLabels.series_comment_deleted}</option>
            <option value="inventory_created">{t.actionLabels.inventory_created}</option>
            <option value="inventory_updated">{t.actionLabels.inventory_updated}</option>
            <option value="inventory_deleted">{t.actionLabels.inventory_deleted}</option>
            <option value="member_authorized">{t.actionLabels.member_authorized}</option>
            <option value="member_revoked">{t.actionLabels.member_revoked}</option>
            <option value="access_denied">{t.actionLabels.access_denied}</option>
            <option value="email_reminder_sent">{t.actionLabels.email_reminder_sent}</option>
            <option value="owner_message_sent">{t.actionLabels.owner_message_sent}</option>
            <option value="board_updated">{t.actionLabels.board_updated}</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.activityEmpty}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((log) => {
              const timestamp = log.createdAt?.toDate?.();
              const formattedTime = timestamp
                ? formatDateTimeFull(timestamp, locale, hour12)
                : t.justNow;

              return (
                <li key={log.logId} className="flex items-start gap-3.5 px-5 py-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {getInitials(log.actorName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm text-slate-900 dark:text-slate-100">
                        <span className="font-medium">{log.actorName}</span>{' '}
                        <span className="text-slate-600 dark:text-slate-400">{log.summary}</span>
                      </p>
                      <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                        {formattedTime}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {t.actionLabels[log.action]}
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
