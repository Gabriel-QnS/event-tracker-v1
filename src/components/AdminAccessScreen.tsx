import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  ArrowRight,
  Check,
  LogOut,
  Mail,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { usePreferences } from '../lib/preferences';
import {
  addGlobalAuthorizedEmail,
  approveAccessRequest,
  denyAccessRequest,
  isValidEmailAddress,
  removeGlobalAuthorizedEmail,
} from '../services/boardService';
import { formatDateTimeCompact } from '../utils/schedule';
import type {
  AccessRequest,
  AuthorizedEmail,
  BoardRef,
  GlobalAuthorizedEmail,
  OwnerMessage,
} from '../types/tracker';

interface AdminAccessScreenProps {
  user: User;
  ownedBoardRefs: BoardRef[];
  onEnterWorkspace: (boardId?: string) => void;
  onCreateBoard: () => Promise<void>;
  onDeleteBoard: (boardRef: BoardRef) => void;
  onSignOut: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

interface OwnedBoardSnapshot {
  authorized: AuthorizedEmail[];
  requests: AccessRequest[];
  messages: OwnerMessage[];
}

export const AdminAccessScreen: React.FC<AdminAccessScreenProps> = ({
  user,
  ownedBoardRefs,
  onEnterWorkspace,
  onCreateBoard,
  onDeleteBoard,
  onSignOut,
  onNotify,
}) => {
  const { lang, setLang, locale, hour12, theme, toggleTheme, t } = usePreferences();
  const [globalList, setGlobalList] = useState<GlobalAuthorizedEmail[]>([]);
  const [boardSnapshots, setBoardSnapshots] = useState<Record<string, OwnedBoardSnapshot>>({});
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [applyAllBoards, setApplyAllBoards] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live global authorized emails directory
  useEffect(() => {
    const path = 'globalAuthorized';
    const q = query(collection(db, path), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as GlobalAuthorizedEmail);
        list.sort((a, b) => a.email.localeCompare(b.email));
        setGlobalList(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, []);

  // Live authorized emails & pending requests for each board owned by Gabriel
  const ownedIdsKey = ownedBoardRefs.map((b) => b.boardId).join(',');
  useEffect(() => {
    if (ownedBoardRefs.length === 0) {
      setBoardSnapshots({});
      return;
    }
    const unsubs: Array<() => void> = [];

    for (const ref of ownedBoardRefs) {
      const bid = ref.boardId;
      const authPath = `boards/${bid}/authorizedEmails`;
      const reqPath = `boards/${bid}/accessRequests`;
      const msgPath = `boards/${bid}/ownerMessages`;

      unsubs.push(
        onSnapshot(
          query(collection(db, authPath), limit(100)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as AuthorizedEmail);
            setBoardSnapshots((prev) => ({
              ...prev,
              [bid]: {
                authorized: items,
                requests: prev[bid]?.requests ?? [],
                messages: prev[bid]?.messages ?? [],
              },
            }));
          },
          (err) => console.warn('Could not load authorizedEmails:', bid, err)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, reqPath), limit(100)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as AccessRequest);
            setBoardSnapshots((prev) => ({
              ...prev,
              [bid]: {
                authorized: prev[bid]?.authorized ?? [],
                requests: items,
                messages: prev[bid]?.messages ?? [],
              },
            }));
          },
          (err) => console.warn('Could not load accessRequests:', bid, err)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, msgPath), limit(50)),
          (snap) => {
            const items = snap.docs.map((d) => d.data() as OwnerMessage);
            setBoardSnapshots((prev) => ({
              ...prev,
              [bid]: {
                authorized: prev[bid]?.authorized ?? [],
                requests: prev[bid]?.requests ?? [],
                messages: items,
              },
            }));
          },
          (err) => console.warn('Could not load ownerMessages:', bid, err)
        )
      );
    }

    return () => {
      for (const fn of unsubs) fn();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownedIdsKey]);

  const handleAddGlobalEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!isValidEmailAddress(cleaned)) {
      setFormError(t.invalidEmailErr);
      return;
    }
    setFormError(null);
    setBusy(true);
    try {
      const boardIds = applyAllBoards ? ownedBoardRefs.map((b) => b.boardId) : [];
      await addGlobalAuthorizedEmail(user, cleaned, labelInput, boardIds);
      setEmailInput('');
      setLabelInput('');
      onNotify(t.emailAuthorizedToast(cleaned), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeGlobal = async (email: string) => {
    setBusy(true);
    try {
      const idsWithEmail = ownedBoardRefs
        .map((b) => b.boardId)
        .filter((bid) => (boardSnapshots[bid]?.authorized ?? []).some((a) => a.email === email));
      await removeGlobalAuthorizedEmail(user, email, idsWithEmail);
      onNotify(t.emailRevokedToast(email), 'info');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (boardId: string, req: AccessRequest) => {
    setBusy(true);
    try {
      await approveAccessRequest(user, boardId, req);
      onNotify(t.requestApprovedToast(req.email), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleDeny = async (boardId: string, req: AccessRequest) => {
    setBusy(true);
    try {
      await denyAccessRequest(user, boardId, req);
      onNotify(t.requestDeniedToast(req.email), 'info');
    } finally {
      setBusy(false);
    }
  };

  const pendingItems: Array<{ boardRef: BoardRef; request: AccessRequest }> = [];
  const inboxItems: Array<{ boardRef: BoardRef; message: OwnerMessage }> = [];
  for (const ref of ownedBoardRefs) {
    const snap = boardSnapshots[ref.boardId];
    for (const r of snap?.requests ?? []) {
      if (r.status === 'pending') pendingItems.push({ boardRef: ref, request: r });
    }
    for (const m of snap?.messages ?? []) {
      inboxItems.push({ boardRef: ref, message: m });
    }
  }
  inboxItems.sort(
    (a, b) =>
      (b.message.sentAt?.toMillis?.() ?? b.message.sentAtMs ?? 0) -
      (a.message.sentAt?.toMillis?.() ?? a.message.sentAtMs ?? 0)
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-200 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <ShieldCheck className="h-5 w-5 text-slate-900 dark:text-slate-100" />
            <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {t.appName}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={t.languageLabel}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-0.5"
            >
              <button
                type="button"
                onClick={() => setLang('es')}
                className={`h-7.5 rounded-md px-2 text-xs font-medium cursor-pointer ${
                  lang === 'es'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`h-7.5 rounded-md px-2 text-xs font-medium cursor-pointer ${
                  lang === 'en'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.switchToLight : t.switchToDark}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t.signOut}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 lg:py-10">
        {/* Hero Intro & Primary Workspace CTA */}
        <div className="mb-8 flex flex-col gap-5 border-b border-slate-200 dark:border-slate-800 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.adminConsoleBadge} · {user.email}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              {t.adminConsoleTitle}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.adminConsoleSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onEnterWorkspace()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.openWorkspaceBtn}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Global Authorized Google Accounts Directory */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.globalDirTitle}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t.globalDirHelp}
            </p>

            <form onSubmit={handleAddGlobalEmail} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder={t.labelPlaceholder}
                  className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyAllBoards}
                    onChange={(e) => setApplyAllBoards(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100"
                  />
                  <span>{t.applyAllBoardsLabel}</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 text-xs font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {t.addAuthorizedBtn}
                </button>
              </div>

              {formError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>
              )}
            </form>

            <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4">
              {globalList.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t.noGlobalAuthorized}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {globalList.map((entry) => (
                    <li
                      key={entry.email}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {entry.email}
                        </p>
                        {entry.label && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {entry.label}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeGlobal(entry.email)}
                        className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.revokeBtn}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Right: Pending Requests + Own Boards */}
          <div className="lg:col-span-5 space-y-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.pendingRequestsTitle} ({pendingItems.length})
              </h2>
              {pendingItems.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  {t.noPendingRequests}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingItems.map(({ boardRef, request }) => (
                    <li key={`${boardRef.boardId}_${request.uid}`} className="py-3 space-y-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {request.displayName}
                        </p>
                        <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {request.email} · {boardRef.title}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprove(boardRef.boardId, request)}
                          className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t.approveBtn}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeny(boardRef.boardId, request)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          {t.denyBtn}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t.myOwnedBoardsTitle}
                </h2>
                <button
                  type="button"
                  onClick={onCreateBoard}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.newBoard}
                </button>
              </div>

              {ownedBoardRefs.length === 0 ? (
                <div className="mt-4 text-center py-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.noOwnedBoards}</p>
                  <button
                    type="button"
                    onClick={onCreateBoard}
                    className="mt-3 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                  >
                    {t.createFirstBoardBtn}
                  </button>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {ownedBoardRefs.map((ref) => {
                    const snap = boardSnapshots[ref.boardId];
                    const authCount = snap?.authorized.length ?? 0;
                    const pendCount = (snap?.requests ?? []).filter((r) => r.status === 'pending').length;
                    return (
                      <li
                        key={ref.boardId}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {ref.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {authCount} {t.authorizedEmailsTitle.toLowerCase()}
                            {pendCount > 0 ? ` · ${pendCount} pending` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEnterWorkspace(ref.boardId)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {t.openWorkspaceBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBoard(ref)}
                            title={t.deleteBoard}
                            aria-label={`${t.deleteBoard}: ${ref.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Full-width: Owner Messages Inbox */}
          <section className="lg:col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.ownerInboxTitle} ({inboxItems.length})
              </h2>
            </div>

            {inboxItems.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {t.ownerInboxEmpty}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {inboxItems.map(({ boardRef, message }) => {
                  const ts = message.sentAt?.toMillis?.() ?? message.sentAtMs;
                  const timeLabel = ts ? formatDateTimeCompact(ts, locale, hour12) : t.justNow;
                  return (
                    <li
                      key={`${boardRef.boardId}_${message.senderUid}`}
                      className="py-4 first:pt-2 last:pb-1 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {message.subject}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {message.senderName}
                            </span>{' '}
                            (<a
                              href={`mailto:${encodeURIComponent(message.senderEmail)}`}
                              className="font-mono underline hover:text-slate-900 dark:hover:text-slate-100"
                            >
                              {message.senderEmail}
                            </a>) · {boardRef.title}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs tabular-nums">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              message.deliveryStatus === 'sent'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {message.deliveryStatus === 'sent'
                              ? t.ownerInboxDeliverySent
                              : t.ownerInboxDeliverySaved}
                          </span>
                          <span className="font-mono text-slate-400 dark:text-slate-500">
                            {timeLabel}
                          </span>
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                        {message.body}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
