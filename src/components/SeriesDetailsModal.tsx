import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  CalendarPlus,
  Clock,
  Flag,
  MapPin,
  MessageSquare,
  Pencil,
  Send,
  Tag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type EventSeries,
  type Occurrence,
  type SeriesComment,
  type SeriesPriority,
} from '../types/tracker';
import { formatDateTimeCompact } from '../utils/schedule';
import { usePreferences } from '../lib/preferences';

interface SeriesDetailsModalProps {
  open: boolean;
  user: User;
  boardOwnerId: string;
  series: EventSeries | null;
  occurrences: Occurrence[];
  comments: SeriesComment[];
  onClose: () => void;
  onEdit: (series: EventSeries) => void;
  onDelete: (series: EventSeries) => void;
  onExportIcs: (seriesId: string) => void;
  onAddComment: (series: EventSeries, text: string) => Promise<void>;
  onDeleteComment: (comment: SeriesComment, seriesName: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<SeriesPriority, string> = {
  low: 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  normal: 'border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  high: 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
  critical: 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
};

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SeriesDetailsModal: React.FC<SeriesDetailsModalProps> = ({
  open,
  user,
  boardOwnerId,
  series,
  occurrences,
  comments,
  onClose,
  onEdit,
  onDelete,
  onExportIcs,
  onAddComment,
  onDeleteComment,
}) => {
  const { t, locale, hour12 } = usePreferences();
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  const stats = useMemo(() => {
    if (!series) return { total: 0, done: 0, pct: 0 };
    const items = occurrences.filter((o) => o.seriesId === series.seriesId);
    const done = items.filter((o) => o.completed).length;
    const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
    return { total: items.length, done, pct };
  }, [series, occurrences]);

  const seriesComments = useMemo(() => {
    if (!series) return [];
    return comments
      .filter((c) => c.seriesId === series.seriesId)
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [comments, series]);

  if (!open || !series) return null;

  const priority: SeriesPriority = series.priority ?? 'normal';
  const isOwner = boardOwnerId === user.uid;
  const hasMeta = Boolean(
    series.description || series.category || series.location || series.responsible
  );

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError(t.seriesCommentErrEmpty);
      return;
    }
    setCommentError(null);
    setCommentBusy(true);
    try {
      await onAddComment(series, trimmed);
      setCommentText('');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (comment: SeriesComment) => {
    setDeletingCommentId(comment.commentId);
    try {
      await onDeleteComment(comment, series.name);
    } finally {
      setDeletingCommentId(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="series-details-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: series.colorHex }}
              />
              <h2
                id="series-details-title"
                className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.seriesDetailsTitle(series.name)}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${PRIORITY_STYLES[priority]}`}
              >
                <Flag className="h-3 w-3" />
                {t.seriesMetaPriorityOptions[priority]}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {t.everyHours(series.intervalHours)} · {series.durationDays}{' '}
                {series.durationDays === 1 ? t.daySingular : t.days}
              </span>
              {series.reminderEnabled && (
                <span className="inline-flex items-center gap-1">
                  <Bell className="h-3.5 w-3.5" />
                  {series.reminderOffsetMinutes === 0
                    ? t.atTime
                    : t.minBefore(series.reminderOffsetMinutes)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeDialog}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(series)}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 text-xs font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t.seriesConfigBtn}
            </button>
            <button
              type="button"
              onClick={() => onExportIcs(series.seriesId)}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {t.exportIcs}
            </button>
            <button
              type="button"
              onClick={() => onDelete(series)}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.delete}
            </button>
          </div>

          {/* Progress */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {t.seriesDetailsProgressLabel}
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {stats.done}/{stats.total} ({stats.pct}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${stats.pct}%`, backgroundColor: series.colorHex }}
              />
            </div>
          </div>

          {/* Metadata Properties */}
          <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 p-4">
            {!hasMeta ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.seriesDetailsNoMeta}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
                  {series.category && (
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {t.seriesMetaCategoryLabel}:
                      </span>{' '}
                      {series.category}
                    </span>
                  )}
                  {series.responsible && (
                    <span className="inline-flex items-center gap-1.5">
                      <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {t.seriesMetaResponsibleLabel}:
                      </span>{' '}
                      {series.responsible}
                    </span>
                  )}
                  {series.location && (
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium text-slate-800 dark:text-slate-200 shrink-0">
                        {t.seriesMetaLocationLabel}:
                      </span>{' '}
                      {isSafeHttpUrl(series.location) ? (
                        <a
                          href={series.location}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-blue-600 dark:text-blue-400 underline hover:opacity-80"
                        >
                          {series.location}
                        </a>
                      ) : (
                        <span className="truncate">{series.location}</span>
                      )}
                    </span>
                  )}
                </div>

                {series.description && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {series.description}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Threaded Comments */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <MessageSquare className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <span>{t.seriesCommentsTitle(seriesComments.length)}</span>
            </div>

            {seriesComments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.seriesCommentsEmpty}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {seriesComments.map((comment) => {
                  const canDelete = isOwner || comment.authorUid === user.uid;
                  const ts = comment.createdAt?.toMillis?.() ?? comment.createdAtMs;
                  return (
                    <li
                      key={comment.commentId}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {comment.authorName}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              {formatDateTimeCompact(ts, locale, hour12)}
                            </span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-300">
                            {comment.text}
                          </p>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            disabled={deletingCommentId === comment.commentId}
                            onClick={() => handleDeleteComment(comment)}
                            aria-label={t.seriesCommentDeleteAria}
                            title={t.seriesCommentDeleteAria}
                            className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <form onSubmit={handlePostComment} className="space-y-2 pt-1">
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  maxLength={SCHEMA_LIMITS.SERIES_COMMENT_MAX}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={t.seriesCommentsPlaceholder}
                  className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
                />
                <button
                  type="submit"
                  disabled={commentBusy}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.seriesCommentsSendBtn}</span>
                </button>
              </div>
              {commentError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{commentError}</p>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
