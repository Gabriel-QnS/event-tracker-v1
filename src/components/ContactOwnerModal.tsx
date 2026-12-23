import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Clock, Mail, Send, WifiOff, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePreferences } from '../lib/preferences';
import { saveOwnerMessage } from '../services/boardService';
import { sendContactOwnerEmail } from '../services/emailService';
import type { Board, OwnerMessage } from '../types/tracker';

const COOLDOWN_MS = 12 * 3_600_000;

interface ContactOwnerModalProps {
  open: boolean;
  user: User;
  board: Board;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export const ContactOwnerModal: React.FC<ContactOwnerModalProps> = ({
  open,
  user,
  board,
  onClose,
  onNotify,
}) => {
  const { t } = usePreferences();
  const isOnline = useOnlineStatus();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [nextAllowedAtMs, setNextAllowedAtMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubject('');
    setMessage('');
    setNowMs(Date.now());

    const ref = doc(db, 'boards', board.boardId, 'ownerMessages', user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setNextAllowedAtMs(0);
          return;
        }
        const data = snap.data() as OwnerMessage;
        const sentMs = data.sentAt?.toMillis?.() ?? data.sentAtMs ?? 0;
        setNextAllowedAtMs(sentMs > 0 ? sentMs + COOLDOWN_MS : 0);
      },
      () => {
        setNextAllowedAtMs(0);
      }
    );

    return unsub;
  }, [open, board.boardId, user.uid]);

  const remainingMs = Math.max(0, nextAllowedAtMs - nowMs);
  const isCoolingDown = remainingMs > 0;

  useEffect(() => {
    if (!open || !isCoolingDown) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, isCoolingDown]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = subject.trim();
    const cleanBody = message.trim();

    if (!cleanSubject || !cleanBody) {
      setError(t.contactOwnerErrRequired);
      return;
    }
    if (!isOnline) {
      setError(t.pwaOfflineEmailNotice);
      return;
    }
    if (isCoolingDown) {
      setError(t.contactOwnerErrRateLimit);
      return;
    }

    setError(null);
    setSending(true);
    try {
      const { status, data } = await sendContactOwnerEmail(user, {
        boardId: board.boardId,
        boardTitle: board.title,
        subject: cleanSubject,
        message: cleanBody,
      });

      if (status === 429) {
        const nextAt = data.nextAllowedAtMs || Date.now() + COOLDOWN_MS;
        setNextAllowedAtMs(nextAt);
        setNowMs(Date.now());
        setError(t.contactOwnerErrRateLimit);
        return;
      }

      if (status >= 400) {
        setError(data.error || t.contactOwnerErrRequired);
        return;
      }

      const deliveryStatus = data.delivered ? 'sent' : 'saved_only';
      try {
        await saveOwnerMessage(user, board.boardId, cleanSubject, cleanBody, deliveryStatus);
      } catch (fsErr) {
        const fsMsg = fsErr instanceof Error ? fsErr.message : '';
        if (fsMsg.includes('permission-denied') || fsMsg.includes('Missing or insufficient')) {
          setNextAllowedAtMs(Date.now() + COOLDOWN_MS);
          setNowMs(Date.now());
          setError(t.contactOwnerErrRateLimit);
          return;
        }
        throw fsErr;
      }

      setSubject('');
      setMessage('');
      setNextAllowedAtMs(data.nextAllowedAtMs || Date.now() + COOLDOWN_MS);
      setNowMs(Date.now());
      onNotify(
        data.delivered ? t.contactOwnerSentToast : t.contactOwnerSavedOnlyToast,
        data.delivered ? 'success' : 'info'
      );
      onClose();
    } catch {
      setError(t.contactOwnerErrRateLimit);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-owner-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <h2
              id="contact-owner-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {t.contactOwnerTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            aria-label={t.closeDialog}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t.contactOwnerSubtitle}
          </p>

          {!isOnline && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-3 text-amber-900 dark:text-amber-200">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="text-xs">{t.pwaOfflineEmailNotice}</p>
            </div>
          )}

          {isCoolingDown && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-3 text-amber-900 dark:text-amber-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold">{t.contactOwnerCooldownTitle}</p>
                <p className="mt-0.5 text-xs tabular-nums">
                  {t.contactOwnerCooldownDesc(formatCountdown(remainingMs))}
                </p>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="owner-msg-subject"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.contactOwnerSubjectLabel}
            </label>
            <input
              id="owner-msg-subject"
              type="text"
              maxLength={100}
              disabled={!isOnline || isCoolingDown || sending}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t.contactOwnerSubjectPlaceholder}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:bg-slate-50 dark:disabled:bg-slate-950/60 disabled:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="owner-msg-body"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.contactOwnerBodyLabel}
            </label>
            <textarea
              id="owner-msg-body"
              rows={4}
              maxLength={1000}
              disabled={!isOnline || isCoolingDown || sending}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.contactOwnerBodyPlaceholder}
              className="mt-1.5 w-full resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:bg-slate-50 dark:disabled:bg-slate-950/60 disabled:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />
            <div className="mt-1 text-right text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              {message.length}/1000
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={!isOnline || isCoolingDown || sending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? t.emailSendingBtn : t.contactOwnerSendBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
