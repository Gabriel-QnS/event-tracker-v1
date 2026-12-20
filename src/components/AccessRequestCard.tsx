import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Lock, LogOut, RefreshCw, Send } from 'lucide-react';
import { db } from '../lib/firebase';
import { usePreferences } from '../lib/preferences';
import { cancelAccessRequest, submitAccessRequest } from '../services/boardService';
import type { AccessRequest } from '../types/tracker';

interface AccessRequestCardProps {
  user: User;
  boardId: string;
  onApproved: () => void;
  onGoToOwnBoards: () => void;
  onSignOut: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

export const AccessRequestCard: React.FC<AccessRequestCardProps> = ({
  user,
  boardId,
  onApproved,
  onGoToOwnBoards,
  onSignOut,
  onNotify,
}) => {
  const { t } = usePreferences();
  const [request, setRequest] = useState<AccessRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const reqRef = doc(db, 'boards', boardId, 'accessRequests', user.uid);
    const unsub = onSnapshot(
      reqRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as AccessRequest;
          setRequest(data);
          if (data.status === 'approved') {
            onApproved();
          }
        } else {
          setRequest(null);
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return unsub;
  }, [boardId, user.uid, onApproved]);

  const handleSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      await submitAccessRequest(user, boardId);
      onNotify(t.requestSubmittedToast, 'success');
    } catch {
      setError(t.errSharedBoard);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await cancelAccessRequest(user, boardId);
      onNotify(t.requestCanceledToast, 'info');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.accessDeniedTitle}
            </h1>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {t.boardIdLabel}: {boardId}
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {request?.status === 'pending'
            ? t.requestSentDesc
            : request?.status === 'denied'
            ? t.requestDeniedDesc
            : t.accessDeniedDesc}
        </p>

        <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
          <span>{t.signedInAsLabel}: </span>
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
            {user.email}
          </span>
        </div>

        {error && (
          <p className="mt-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        <div className="mt-6 space-y-2.5">
          {!loading && request?.status === 'pending' ? (
            <>
              <div className="flex items-center justify-between rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                <span>{t.requestSentStatus}</span>
                <button
                  type="button"
                  onClick={onApproved}
                  className="inline-flex items-center gap-1 underline hover:no-underline cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  {t.checkAccessBtn}
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleCancel}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.cancelRequestBtn}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy || loading}
              onClick={handleSubmit}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              {request?.status === 'denied' ? t.requestAccessBtn : t.requestAccessBtn}
            </button>
          )}

          <button
            type="button"
            onClick={onGoToOwnBoards}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {t.goToMyWorkspaceBtn}
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400">
          <span>{t.isolationNote}</span>
          <button
            type="button"
            onClick={onSignOut}
            className="ml-3 inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.signOut}
          </button>
        </div>
      </div>
    </div>
  );
};
