import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  LogOut,
  Plus,
  Settings2,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  createDefaultBoard,
  createEventSeries,
  deleteBoardCascade,
  deleteEventSeries,
  ensureUserProfile,
  joinSharedBoard,
  removeBoardMember,
  toggleOccurrenceCompletion,
  updateBoardSettings,
  updateEventSeries,
} from './services/boardService';
import type {
  AuditLog,
  Board,
  BoardMember,
  BoardRef,
  EventSeries,
  Occurrence,
  SeriesFormInput,
} from './types/tracker';
import {
  buildIcsContent,
  formatBoardWindowLabel,
  formatTimeShort,
  playReminderChime,
  safeFileName,
  triggerFileDownload,
} from './utils/schedule';
import { AuthGate } from './components/AuthGate';
import { CalendarGrid } from './components/CalendarGrid';
import { AnalyticsView } from './components/AnalyticsView';
import { ActivityView } from './components/ActivityView';
import { BottomCounterBar } from './components/BottomCounterBar';
import { SeriesModal } from './components/SeriesModal';
import { BoardSettingsModal } from './components/BoardSettingsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';

type ActiveTab = 'schedule' | 'analytics' | 'activity';

interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning';
}

function getInitialBoardIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('boardId')?.trim() || '';
    return /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function setBoardIdInUrl(boardId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (boardId) url.searchParams.set('boardId', boardId);
    else url.searchParams.delete('boardId');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API issues
  }
}

function TrackerWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingUrlBoardId] = useState<string | null>(() => getInitialBoardIdFromUrl());
  const [boardRefs, setBoardRefs] = useState<BoardRef[]>([]);
  const [boardRefsLoaded, setBoardRefsLoaded] = useState(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [initializingBoard, setInitializingBoard] = useState(false);
  const autoProvisionedRef = useRef(false);

  const [board, setBoard] = useState<Board | null>(null);
  const [seriesList, setSeriesList] = useState<EventSeries[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [boardLoadError, setBoardLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');
  const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set());

  // Modals
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<EventSeries | null>(null);
  const [seriesBusy, setSeriesBusy] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const [deletingSeries, setDeletingSeries] = useState<EventSeries | null>(null);
  const [deleteSeriesBusy, setDeleteSeriesBusy] = useState(false);

  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false);
  const [deleteBoardBusy, setDeleteBoardBusy] = useState(false);

  // Smart Reminders
  const [alarmMode, setAlarmMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cadencegrid_alarm_mode') === '1';
    } catch {
      return false;
    }
  });
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const [toast, setToast] = useState<ToastNotice | null>(null);
  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = String(Date.now());
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4000);
  }, []);

  // Startup connection validation
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setBoardRefs([]);
        setBoardRefsLoaded(false);
        setActiveBoardId(null);
        setBoard(null);
        setSeriesList([]);
        setOccurrences([]);
        setMembers([]);
        setLogs([]);
        autoProvisionedRef.current = false;
      }
    });
    return unsub;
  }, []);

  // Subscribe to user's personal boardRefs list
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}/boardRefs`;
    const q = query(collection(db, path), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const refs = snap.docs.map((d) => d.data() as BoardRef);
        refs.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setBoardRefs(refs);
        setBoardRefsLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Resolve initial active board (URL ?boardId= > existing boardRef > auto-create default board once)
  useEffect(() => {
    if (!authReady || !user || !boardRefsLoaded || activeBoardId || initializingBoard) return;

    let cancelled = false;
    const resolve = async () => {
      if (pendingUrlBoardId) {
        setInitializingBoard(true);
        const joined = await joinSharedBoard(user, pendingUrlBoardId);
        if (!cancelled) {
          if (joined) {
            setBoardLoadError(null);
            setActiveBoardId(joined.boardId);
            setBoardIdInUrl(joined.boardId);
          } else {
            setBoardLoadError('That shared board link could not be opened or link sharing is disabled.');
            if (boardRefs.length > 0) {
              setActiveBoardId(boardRefs[0].boardId);
              setBoardIdInUrl(boardRefs[0].boardId);
            }
          }
          setInitializingBoard(false);
        }
        return;
      }

      if (boardRefs.length > 0) {
        const nextId = boardRefs[0].boardId;
        setActiveBoardId(nextId);
        setBoardIdInUrl(nextId);
        return;
      }

      if (!autoProvisionedRef.current) {
        autoProvisionedRef.current = true;
        setInitializingBoard(true);
        try {
          const newId = await createDefaultBoard(user);
          if (!cancelled) {
            setActiveBoardId(newId);
            setBoardIdInUrl(newId);
          }
        } catch (err) {
          console.error('Failed to create default board:', err);
          if (!cancelled) {
            setBoardLoadError('Unable to create your initial schedule board.');
          }
        } finally {
          if (!cancelled) setInitializingBoard(false);
        }
      }
    };

    resolve();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, boardRefsLoaded, boardRefs, activeBoardId, pendingUrlBoardId, initializingBoard]);

  // Real-time listeners for active board
  useEffect(() => {
    if (!authReady || !uid || !activeBoardId) return;

    setBoardLoadError(null);
    const boardPath = `boards/${activeBoardId}`;
    const unsubBoard = onSnapshot(
      doc(db, boardPath),
      (snap) => {
        if (!snap.exists()) {
          setBoard(null);
          setBoardLoadError('This board no longer exists.');
          return;
        }
        setBoard(snap.data() as Board);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, boardPath);
      }
    );

    const seriesPath = `boards/${activeBoardId}/series`;
    const unsubSeries = onSnapshot(
      query(collection(db, seriesPath), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EventSeries);
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
        setSeriesList(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, seriesPath);
      }
    );

    const occPath = `boards/${activeBoardId}/occurrences`;
    const unsubOcc = onSnapshot(
      query(collection(db, occPath), limit(1000)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Occurrence);
        list.sort((a, b) => a.scheduledMs - b.scheduledMs);
        setOccurrences(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, occPath);
      }
    );

    const membersPath = `boards/${activeBoardId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(50)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as BoardMember));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, membersPath);
      }
    );

    const logsPath = `boards/${activeBoardId}/logs`;
    const unsubLogs = onSnapshot(
      query(collection(db, logsPath), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setLogs(snap.docs.map((d) => d.data() as AuditLog));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, logsPath);
      }
    );

    return () => {
      unsubBoard();
      unsubSeries();
      unsubOcc();
      unsubMembers();
      unsubLogs();
    };
  }, [authReady, uid, activeBoardId]);

  // Smart reminder checker (pure client-side over already-synced in-memory occurrences)
  useEffect(() => {
    if (!board || seriesList.length === 0 || occurrences.length === 0) return;

    const seriesMap = new Map(seriesList.map((s) => [s.seriesId, s]));
    const checkDue = () => {
      const now = Date.now();
      for (const occ of occurrences) {
        if (occ.completed) continue;
        if (notifiedIdsRef.current.has(occ.occurrenceId)) continue;
        const series = seriesMap.get(occ.seriesId);
        if (!series || !series.reminderEnabled) continue;

        const leadMs = Math.max(0, series.reminderOffsetMinutes) * 60_000;
        const triggerMs = occ.scheduledMs - leadMs;
        // Fire if inside trigger window (up to 5 minutes after scheduled time)
        if (now >= triggerMs && now <= occ.scheduledMs + 5 * 60_000) {
          notifiedIdsRef.current.add(occ.occurrenceId);
          const msg = `Reminder: ${series.name} at ${formatTimeShort(occ.scheduledMs)}`;
          showToast(msg, 'warning');
          if (alarmMode) playReminderChime();
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('CadenceGrid Reminder', { body: msg });
            } catch {
              // Ignore notification error in restricted iframe contexts
            }
          }
        }
      }
    };

    checkDue();
    const timer = window.setInterval(checkDue, 30_000);
    return () => window.clearInterval(timer);
  }, [board, seriesList, occurrences, alarmMode, showToast]);

  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.seriesId, s])),
    [seriesList]
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled or blocked.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleToggleAlarmMode = () => {
    setAlarmMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cadencegrid_alarm_mode', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (next) playReminderChime();
      showToast(next ? 'Alarm chime enabled' : 'Alarm chime muted', 'info');
      return next;
    });
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported in this browser.', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        showToast('Browser reminders enabled.', 'success');
      } else {
        showToast('Notification permission was denied.', 'warning');
      }
    } catch {
      showToast('Could not request notification permission.', 'warning');
    }
  };

  const handleCreateNewBoard = async () => {
    if (!user || initializingBoard) return;
    setInitializingBoard(true);
    try {
      const newId = await createDefaultBoard(user, `Schedule ${boardRefs.length + 1}`);
      setActiveBoardId(newId);
      setBoardIdInUrl(newId);
      setActiveTab('schedule');
      showToast('Created new 7-day board with Event A and Event B.', 'success');
    } finally {
      setInitializingBoard(false);
    }
  };

  const handleSwitchBoard = (boardId: string) => {
    if (boardId === activeBoardId) return;
    setActiveBoardId(boardId);
    setBoardIdInUrl(boardId);
    setActiveTab('schedule');
  };

  const handleToggleOccurrence = async (occ: Occurrence, nextCompleted: boolean) => {
    if (!user || !board) return;
    const s = seriesMap.get(occ.seriesId);
    if (!s) return;
    setTogglingIds((prev) => {
      const next = new Set(prev);
      next.add(occ.occurrenceId);
      return next;
    });
    try {
      await toggleOccurrenceCompletion(user, board.boardId, occ, s.name, nextCompleted);
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(occ.occurrenceId);
        return next;
      });
    }
  };

  const handleSaveSeries = async (input: SeriesFormInput) => {
    if (!user || !board) return;
    setSeriesBusy(true);
    try {
      if (editingSeries) {
        await updateEventSeries(user, board, editingSeries, input);
        showToast(`Updated "${input.name}".`, 'success');
      } else {
        await createEventSeries(user, board, input);
        showToast(`Added "${input.name}" to the grid.`, 'success');
      }
      setSeriesModalOpen(false);
      setEditingSeries(null);
    } finally {
      setSeriesBusy(false);
    }
  };

  const handleConfirmDeleteSeries = async () => {
    if (!user || !board || !deletingSeries) return;
    setDeleteSeriesBusy(true);
    try {
      const name = deletingSeries.name;
      await deleteEventSeries(user, board.boardId, deletingSeries);
      setDeletingSeries(null);
      showToast(`Deleted "${name}" and its occurrences.`, 'info');
    } finally {
      setDeleteSeriesBusy(false);
    }
  };

  const handleSaveBoardSettings = async (updates: {
    title: string;
    startDateIso: string;
    durationDays: number;
    shareEnabled: boolean;
  }) => {
    if (!user || !board) return;
    setSettingsBusy(true);
    try {
      await updateBoardSettings(user, board, updates);
      setSettingsOpen(false);
      showToast('Board settings saved.', 'success');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!board) return;
    setSettingsBusy(true);
    try {
      await removeBoardMember(board.boardId, memberUid);
      showToast('Removed collaborator access.', 'info');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleConfirmDeleteBoard = async () => {
    if (!user || !board) return;
    setDeleteBoardBusy(true);
    try {
      const deletedId = board.boardId;
      await deleteBoardCascade(user, deletedId);
      setConfirmDeleteBoard(false);
      setSettingsOpen(false);
      const remaining = boardRefs.filter((r) => r.boardId !== deletedId);
      if (remaining.length > 0) {
        setActiveBoardId(remaining[0].boardId);
        setBoardIdInUrl(remaining[0].boardId);
      } else {
        setActiveBoardId(null);
        setBoardIdInUrl(null);
        autoProvisionedRef.current = false;
      }
      showToast('Board deleted.', 'info');
    } finally {
      setDeleteBoardBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!board) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?boardId=${encodeURIComponent(board.boardId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable board link copied to clipboard.', 'success');
    } catch {
      setSettingsOpen(true);
    }
  };

  const handleExportIcs = (onlySeriesId?: string) => {
    if (!board) return;
    const ics = buildIcsContent(board, seriesList, occurrences, onlySeriesId);
    const suffix = onlySeriesId ? seriesMap.get(onlySeriesId)?.name ?? 'series' : 'all';
    triggerFileDownload(
      ics,
      `${safeFileName(board.title)}-${safeFileName(suffix)}.ics`,
      'text/calendar;charset=utf-8'
    );
    showToast('Calendar .ics file downloaded.', 'success');
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading CadenceGrid...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        pendingBoardId={pendingUrlBoardId}
        signingIn={signingIn}
        errorMessage={authError}
        onSignIn={handleSignIn}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* Top Bar Contract: Brand | Nav Links | 1 Primary Action */}
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CadenceGrid
          </span>

          <nav aria-label="Workspace views" className="flex items-center gap-6">
            {([
              ['schedule', 'Schedule'],
              ['analytics', 'Analytics'],
              ['activity', 'Activity'],
            ] as [ActiveTab, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`relative h-16 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === key
                    ? 'text-slate-900'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {label}
                {activeTab === key && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-900" />
                )}
              </button>
            ))}
          </nav>

          <button
            type="button"
            disabled={!board}
            onClick={() => {
              setEditingSeries(null);
              setSeriesModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New Series</span>
            <span className="sm:hidden">New</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {/* Print Header */}
        {board && (
          <div className="print-only mb-6 border-b border-slate-300 pb-3">
            <h1 className="text-xl font-semibold text-slate-900">{board.title} — Schedule Summary</h1>
            <p className="text-sm text-slate-600">
              {formatBoardWindowLabel(board.startDateIso, board.durationDays)} · {board.durationDays} days
            </p>
          </div>
        )}

        {/* Workspace Sub-Toolbar */}
        <div className="no-print mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {boardRefs.length > 0 ? (
                <select
                  aria-label="Select schedule board"
                  value={activeBoardId ?? ''}
                  onChange={(e) => handleSwitchBoard(e.target.value)}
                  className="max-w-[260px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base font-semibold text-slate-900 focus:border-slate-900 focus:outline-none cursor-pointer"
                >
                  {boardRefs.map((ref) => (
                    <option key={ref.boardId} value={ref.boardId}>
                      {ref.title}
                    </option>
                  ))}
                </select>
              ) : (
                <h1 className="text-lg font-semibold text-slate-900">
                  {board?.title ?? 'Preparing your board...'}
                </h1>
              )}
              <button
                type="button"
                onClick={handleCreateNewBoard}
                disabled={initializingBoard}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Board
              </button>
            </div>
            {board && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
                <span>{formatBoardWindowLabel(board.startDateIso, board.durationDays)}</span>
                <span aria-hidden="true">·</span>
                <span>{board.durationDays} days ({board.durationDays * 24}h)</span>
                <span aria-hidden="true">·</span>
                <span>{members.length} {members.length === 1 ? 'member' : 'members'}</span>
                <span aria-hidden="true">·</span>
                <span>Link sharing {board.shareEnabled ? 'on' : 'off'}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
              <button
                type="button"
                onClick={handleEnableBrowserAlerts}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
                Enable Alerts
              </button>
            ) : (
              <span className="inline-flex h-9 items-center gap-1.5 px-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
                {notifPermission === 'granted' ? (
                  <Bell className="h-3.5 w-3.5 text-slate-700" />
                ) : (
                  <BellOff className="h-3.5 w-3.5 text-slate-400" />
                )}
                {notifPermission === 'granted' ? 'Alerts on' : 'No browser push'}
              </span>
            )}

            <button
              type="button"
              onClick={handleToggleAlarmMode}
              title={alarmMode ? 'Mute reminder chime' : 'Enable reminder chime'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                alarmMode
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {alarmMode ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              Chime {alarmMode ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              disabled={!board}
              onClick={handleCopyShareLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share Link
            </button>

            <button
              type="button"
              disabled={!board}
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Settings
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${user.displayName || user.email || 'Google user'})`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {boardLoadError && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {boardLoadError}
          </div>
        )}

        {!board ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-72 rounded-xl border border-slate-200 bg-white p-4 animate-pulse">
                <div className="h-4 w-16 rounded bg-slate-100" />
                <div className="mt-2 h-3 w-24 rounded bg-slate-100" />
                <div className="mt-4 space-y-2.5">
                  <div className="h-12 rounded-lg bg-slate-100" />
                  <div className="h-12 rounded-lg bg-slate-100" />
                  <div className="h-12 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'schedule' ? (
          <CalendarGrid
            board={board}
            seriesList={seriesList}
            occurrences={occurrences}
            togglingIds={togglingIds}
            onToggleOccurrence={handleToggleOccurrence}
            onEditSeries={(s) => {
              setEditingSeries(s);
              setSeriesModalOpen(true);
            }}
            onDeleteSeries={(s) => setDeletingSeries(s)}
            onExportSeriesIcs={handleExportIcs}
            onNewSeries={() => {
              setEditingSeries(null);
              setSeriesModalOpen(true);
            }}
          />
        ) : activeTab === 'analytics' ? (
          <AnalyticsView
            board={board}
            seriesList={seriesList}
            occurrences={occurrences}
          />
        ) : (
          <ActivityView logs={logs} />
        )}
      </main>

      {/* Real-time Bottom Sticky Counter */}
      {board && <BottomCounterBar seriesList={seriesList} occurrences={occurrences} />}

      {/* Modals */}
      {board && (
        <>
          <SeriesModal
            open={seriesModalOpen}
            board={board}
            editingSeries={editingSeries}
            busy={seriesBusy}
            onClose={() => {
              setSeriesModalOpen(false);
              setEditingSeries(null);
            }}
            onSubmit={handleSaveSeries}
          />

          <BoardSettingsModal
            open={settingsOpen}
            board={board}
            members={members}
            currentUserId={user.uid}
            busy={settingsBusy}
            onClose={() => setSettingsOpen(false)}
            onSave={handleSaveBoardSettings}
            onRemoveMember={handleRemoveMember}
            onRequestDeleteBoard={() => {
              setSettingsOpen(false);
              setConfirmDeleteBoard(true);
            }}
          />
        </>
      )}

      <ConfirmModal
        open={deletingSeries !== null}
        title={`Delete "${deletingSeries?.name ?? ''}"?`}
        description="This permanently removes the event series and cascade-deletes all of its scheduled occurrence cells from this board. An entry will be recorded in the activity log."
        confirmLabel="Delete Series"
        destructive
        busy={deleteSeriesBusy}
        onConfirm={handleConfirmDeleteSeries}
        onCancel={() => setDeletingSeries(null)}
      />

      <ConfirmModal
        open={confirmDeleteBoard}
        title={`Delete board "${board?.title ?? ''}"?`}
        description="This permanently deletes the board, its series, and all scheduled occurrences for all collaborators."
        confirmLabel="Delete Board"
        destructive
        busy={deleteBoardBusy}
        onConfirm={handleConfirmDeleteBoard}
        onCancel={() => setConfirmDeleteBoard(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-3 rounded-lg border px-4 py-2.5 text-sm shadow-sm ${
            toast.tone === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : toast.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-slate-200 bg-white text-slate-800'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TrackerWorkspace />
    </ErrorBoundary>
  );
}
