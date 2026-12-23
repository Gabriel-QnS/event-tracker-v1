import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  Check,
  Clock,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Settings2,
  Share2,
  ShieldCheck,
  Sun,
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
import { usePreferences } from './lib/preferences';
import {
  addSeriesComment,
  addSingleOccurrence,
  adjustInventoryCounter,
  clearCompletedArchive,
  createDefaultBoard,
  createEventSeries,
  createInventoryItem,
  deleteBoardCascade,
  deleteBoardMedia,
  deleteCompletedArchiveItem,
  deleteEventSeries,
  deleteInventoryItem,
  deleteSeriesComment,
  deleteSingleOccurrence,
  ensureUserProfile,
  isAdminUser,
  joinSharedBoard,
  markEmailReminderSent,
  normalizeEmail,
  removeBoardMember,
  rescheduleOccurrence,
  saveBoardMedia,
  seedDefaultInventoryItems,
  setEmailSubscription,
  toggleOccurrenceCompletion,
  updateBoardSettings,
  updateEventSeries,
  updateInventoryItem,
  updateOccurrenceCompletionMeta,
} from './services/boardService';
import {
  checkEmailUnsubscribedOnServer,
  fetchEmailStatus,
  sendNextEventReminderEmail,
} from './services/emailService';
import {
  DEFAULT_DURATION_DAYS,
  DEFAULT_EMAIL_LEAD_MINUTES,
  DEFAULT_START_ISO,
  type AuditLog,
  type AuthorizedEmail,
  type Board,
  type BoardMedia,
  type BoardMediaSlot,
  type BoardMember,
  type BoardRef,
  type CompletedArchiveItem,
  type EmailSubscription,
  type EventSeries,
  type InventoryImage,
  type InventoryItem,
  type InventoryItemFormInput,
  type Occurrence,
  type SeriesComment,
  type SeriesFormInput,
} from './types/tracker';
import {
  buildIcsContent,
  formatBoardWindowLabel,
  formatDateTimeCompact,
  formatTimeShort,
  playReminderChime,
  safeFileName,
  triggerFileDownload,
} from './utils/schedule';
import { AuthGate } from './components/AuthGate';
import { AdminAccessScreen } from './components/AdminAccessScreen';
import { AccessRequestCard } from './components/AccessRequestCard';
import { CalendarGrid } from './components/CalendarGrid';
import { InventoryView } from './components/InventoryView';
import { InventoryItemModal } from './components/InventoryItemModal';
import { AnalyticsView } from './components/AnalyticsView';
import { ActivityView } from './components/ActivityView';
import { BottomCounterBar } from './components/BottomCounterBar';
import { SeriesModal } from './components/SeriesModal';
import { SeriesDetailsModal } from './components/SeriesDetailsModal';
import { OccurrenceModal } from './components/OccurrenceModal';
import {
  EditOccurrenceModal,
  type EditOccurrenceSubmitPayload,
} from './components/EditOccurrenceModal';
import { CompleteOccurrenceModal } from './components/CompleteOccurrenceModal';
import { BoardSettingsModal } from './components/BoardSettingsModal';
import { ContactOwnerModal } from './components/ContactOwnerModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveTab = 'schedule' | 'inventory' | 'analytics' | 'activity';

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
  const {
    lang,
    setLang,
    locale,
    theme,
    toggleTheme,
    timeFormat,
    hour12,
    setTimeFormat,
    completionMode,
    setCompletionMode,
    t,
  } = usePreferences();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingUrlBoardId, setPendingUrlBoardId] = useState<string | null>(() =>
    getInitialBoardIdFromUrl()
  );
  const [deniedBoardId, setDeniedBoardId] = useState<string | null>(null);
  const [showAdminConsole, setShowAdminConsole] = useState(false);
  const adminLandedRef = useRef(false);

  const [boardRefs, setBoardRefs] = useState<BoardRef[]>([]);
  const [boardRefsLoaded, setBoardRefsLoaded] = useState(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [initializingBoard, setInitializingBoard] = useState(false);
  const autoProvisionedRef = useRef(false);
  const resolvingRef = useRef(false);
  const mountedRef = useRef(true);

  const [board, setBoard] = useState<Board | null>(null);
  const [seriesList, setSeriesList] = useState<EventSeries[]>([]);
  const [seriesComments, setSeriesComments] = useState<SeriesComment[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [completedArchive, setCompletedArchive] = useState<CompletedArchiveItem[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryImages, setInventoryImages] = useState<Map<string, string>>(new Map());
  const [boardProfileUrl, setBoardProfileUrl] = useState<string | null>(null);
  const [boardBannerUrl, setBoardBannerUrl] = useState<string | null>(null);
  const [boardLoadError, setBoardLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');
  const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set());
  const [pendingOccIds, setPendingOccIds] = useState<Set<string>>(new Set());
  const [pendingInventoryIds, setPendingInventoryIds] = useState<Set<string>>(new Set());
  const [inventoryBusyIds, setInventoryBusyIds] = useState<Set<string>>(new Set());
  const [seedingInventory, setSeedingInventory] = useState(false);

  // Modals
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<EventSeries | null>(null);
  const [detailsSeriesId, setDetailsSeriesId] = useState<string | null>(null);
  const [seriesBusy, setSeriesBusy] = useState(false);

  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [editingInventoryItem, setEditingInventoryItem] = useState<InventoryItem | null>(null);
  const [inventoryModalBusy, setInventoryModalBusy] = useState(false);

  const [deletingInventoryItem, setDeletingInventoryItem] = useState<InventoryItem | null>(null);
  const [deleteInventoryBusy, setDeleteInventoryBusy] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [contactOwnerOpen, setContactOwnerOpen] = useState(false);

  const [deletingSeries, setDeletingSeries] = useState<EventSeries | null>(null);
  const [deleteSeriesBusy, setDeleteSeriesBusy] = useState(false);

  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false);
  const [deleteBoardBusy, setDeleteBoardBusy] = useState(false);

  const [deletingAdminBoard, setDeletingAdminBoard] = useState<BoardRef | null>(null);
  const [deleteAdminBoardBusy, setDeleteAdminBoardBusy] = useState(false);

  const [occModalOpen, setOccModalOpen] = useState(false);
  const [occModalDefaultIso, setOccModalDefaultIso] = useState(DEFAULT_START_ISO);
  const [occModalBusy, setOccModalBusy] = useState(false);
  const [editingOccurrence, setEditingOccurrence] = useState<Occurrence | null>(null);
  const [editOccBusy, setEditOccBusy] = useState(false);
  const [completingOccurrence, setCompletingOccurrence] = useState<Occurrence | null>(null);
  const [completeOccBusy, setCompleteOccBusy] = useState(false);
  const [deletingOccurrence, setDeletingOccurrence] = useState<Occurrence | null>(null);
  const [deleteOccBusy, setDeleteOccBusy] = useState(false);

  const [confirmClearArchive, setConfirmClearArchive] = useState(false);
  const [clearArchiveBusy, setClearArchiveBusy] = useState(false);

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
  const autoEmailAttemptedRef = useRef<Set<string>>(new Set());

  const [toast, setToast] = useState<ToastNotice | null>(null);
  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = String(Date.now());
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4000);
  }, []);

  const isAdmin = isAdminUser(user);

  // Keep document title synchronized with selected language
  useEffect(() => {
    document.title = 'Rastreador de Eventos';
  }, [lang]);

  // Startup connection validation
  useEffect(() => {
    testConnection();
  }, []);

  // Track mount status across StrictMode double-invokes
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        if (isAdminUser(nextUser) && !adminLandedRef.current && !getInitialBoardIdFromUrl()) {
          adminLandedRef.current = true;
          setShowAdminConsole(true);
        }
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setBoardRefs([]);
        setBoardRefsLoaded(false);
        setActiveBoardId(null);
        setDeniedBoardId(null);
        setShowAdminConsole(false);
        adminLandedRef.current = false;
        setBoard(null);
        setSeriesList([]);
        setSeriesComments([]);
        setDetailsSeriesId(null);
        setOccurrences([]);
        setPendingOccIds(new Set());
        setMembers([]);
        setLogs([]);
        setCompletedArchive([]);
        setInventoryItems([]);
        setPendingInventoryIds(new Set());
        setInventoryImages(new Map());
        setBoardProfileUrl(null);
        setBoardBannerUrl(null);
        setBoardLoadError(null);
        autoProvisionedRef.current = false;
        resolvingRef.current = false;
        setInitializingBoard(false);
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
  // Uses resolvingRef (not React state) so setting initializingBoard never cancels its own async resolution on F5 reload.
  useEffect(() => {
    if (!authReady || !user || !boardRefsLoaded || activeBoardId || deniedBoardId || resolvingRef.current) {
      return;
    }

    const resolve = async () => {
      if (pendingUrlBoardId) {
        resolvingRef.current = true;
        setInitializingBoard(true);
        try {
          const result = await joinSharedBoard(user, pendingUrlBoardId);
          if (!mountedRef.current) return;
          if (result.status === 'allowed') {
            setBoardLoadError(null);
            setDeniedBoardId(null);
            setActiveBoardId(result.board.boardId);
            setBoardIdInUrl(result.board.boardId);
            setPendingUrlBoardId(null);
            setShowAdminConsole(false);
          } else {
            // Strictly isolated: visitor must request authorization from the board owner
            setDeniedBoardId(pendingUrlBoardId);
            setShowAdminConsole(false);
          }
        } catch (err) {
          console.error('Failed to resolve shared board:', err);
          if (mountedRef.current) {
            setDeniedBoardId(pendingUrlBoardId);
            setShowAdminConsole(false);
          }
        } finally {
          resolvingRef.current = false;
          if (mountedRef.current) setInitializingBoard(false);
        }
        return;
      }

      if (showAdminConsole) {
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
        resolvingRef.current = true;
        setInitializingBoard(true);
        try {
          const newId = await createDefaultBoard(
            user,
            t.defaultBoardTitle,
            DEFAULT_START_ISO,
            DEFAULT_DURATION_DAYS,
            lang === 'es' ? { a: 'Evento A', b: 'Evento B' } : { a: 'Event A', b: 'Event B' }
          );
          if (mountedRef.current) {
            setActiveBoardId(newId);
            setBoardIdInUrl(newId);
          }
        } catch (err) {
          console.error('Failed to create default board:', err);
          if (mountedRef.current) {
            setBoardLoadError(t.errCreateInitialBoard);
          }
        } finally {
          resolvingRef.current = false;
          if (mountedRef.current) setInitializingBoard(false);
        }
      }
    };

    void resolve();
  }, [
    authReady,
    user,
    boardRefsLoaded,
    boardRefs,
    activeBoardId,
    pendingUrlBoardId,
    deniedBoardId,
    showAdminConsole,
    lang,
    t.defaultBoardTitle,
    t.errCreateInitialBoard,
  ]);

  // Real-time listeners for active board (gracefully returns to request screen if access revoked!)
  useEffect(() => {
    if (!authReady || !uid || !activeBoardId) return;

    setBoardLoadError(null);
    setSeriesComments([]);
    setDetailsSeriesId(null);
    setCompletedArchive([]);
    setPendingOccIds(new Set());
    setInventoryItems([]);
    setPendingInventoryIds(new Set());
    setInventoryImages(new Map());
    setBoardProfileUrl(null);
    setBoardBannerUrl(null);
    const boardPath = `boards/${activeBoardId}`;
    const unsubBoard = onSnapshot(
      doc(db, boardPath),
      (snap) => {
        if (!snap.exists()) {
          setBoard(null);
          setBoardLoadError(t.errBoardMissing);
          return;
        }
        setBoard(snap.data() as Board);
      },
      (err) => {
        const message = err instanceof Error ? err.message : '';
        if (message.includes('permission-denied') || message.includes('Missing or insufficient')) {
          setBoard(null);
          setDeniedBoardId(activeBoardId);
          setActiveBoardId(null);
          return;
        }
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
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, seriesPath);
        }
      }
    );

    const occPath = `boards/${activeBoardId}/occurrences`;
    const unsubOcc = onSnapshot(
      query(collection(db, occPath), limit(1000)),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Occurrence);
        list.sort((a, b) => a.scheduledMs - b.scheduledMs);
        setOccurrences(list);
        const pending = new Set<string>();
        for (const d of snap.docs) {
          if (d.metadata.hasPendingWrites) pending.add(d.id);
        }
        setPendingOccIds(pending);
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, occPath);
        }
      }
    );

    const membersPath = `boards/${activeBoardId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(50)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as BoardMember));
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, membersPath);
        }
      }
    );

    const logsPath = `boards/${activeBoardId}/logs`;
    const unsubLogs = onSnapshot(
      query(collection(db, logsPath), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setLogs(snap.docs.map((d) => d.data() as AuditLog));
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, logsPath);
        }
      }
    );

    const archivePath = `boards/${activeBoardId}/completedArchive`;
    const unsubArchive = onSnapshot(
      query(collection(db, archivePath), orderBy('archivedAt', 'desc'), limit(200)),
      (snap) => {
        setCompletedArchive(snap.docs.map((d) => d.data() as CompletedArchiveItem));
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, archivePath);
        }
      }
    );

    const invPath = `boards/${activeBoardId}/inventory`;
    const unsubInventory = onSnapshot(
      query(collection(db, invPath), limit(200)),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) => d.data() as InventoryItem);
        list.sort((a, b) => {
          const diff = (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0);
          return diff !== 0 ? diff : a.name.localeCompare(b.name);
        });
        setInventoryItems(list);
        const pending = new Set<string>();
        for (const d of snap.docs) {
          if (d.metadata.hasPendingWrites) pending.add(d.id);
        }
        setPendingInventoryIds(pending);
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, invPath);
        }
      }
    );

    const invImgPath = `boards/${activeBoardId}/inventoryImages`;
    const unsubInventoryImages = onSnapshot(
      query(collection(db, invImgPath), limit(200)),
      (snap) => {
        const nextMap = new Map<string, string>();
        for (const d of snap.docs) {
          const data = d.data() as InventoryImage;
          if (data.itemId && data.dataUrl) {
            nextMap.set(data.itemId, data.dataUrl);
          }
        }
        setInventoryImages(nextMap);
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, invImgPath);
        }
      }
    );

    const mediaPath = `boards/${activeBoardId}/media`;
    const unsubMedia = onSnapshot(
      query(collection(db, mediaPath), limit(5)),
      (snap) => {
        let profile: string | null = null;
        let banner: string | null = null;
        for (const d of snap.docs) {
          const data = d.data() as BoardMedia;
          if (data.slot === 'profile' && data.dataUrl) profile = data.dataUrl;
          if (data.slot === 'banner' && data.dataUrl) banner = data.dataUrl;
        }
        setBoardProfileUrl(profile);
        setBoardBannerUrl(banner);
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, mediaPath);
        }
      }
    );

    const commentsPath = `boards/${activeBoardId}/seriesComments`;
    const unsubComments = onSnapshot(
      query(collection(db, commentsPath), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SeriesComment);
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setSeriesComments(list);
      },
      (err) => {
        if (!String(err).includes('permission-denied')) {
          handleFirestoreError(err, OperationType.LIST, commentsPath);
        }
      }
    );

    return () => {
      unsubBoard();
      unsubSeries();
      unsubOcc();
      unsubMembers();
      unsubLogs();
      unsubArchive();
      unsubInventory();
      unsubInventoryImages();
      unsubMedia();
      unsubComments();
    };
  }, [authReady, uid, activeBoardId, t.errBoardMissing]);

  // Sync one-click email unsubscribe links back into Firestore when the user returns to the board
  useEffect(() => {
    if (!authReady || !user || !user.email || !user.emailVerified || !activeBoardId) return;
    let cancelled = false;

    const syncUnsub = async () => {
      let hasUnsubParam = false;
      try {
        const url = new URL(window.location.href);
        hasUnsubParam = url.searchParams.get('emailUnsub') === '1';
      } catch {
        // ignore URL errors
      }

      const serverUnsub = await checkEmailUnsubscribedOnServer(user, activeBoardId);
      if (cancelled) return;
      if (serverUnsub) {
        try {
          await setEmailSubscription(
            activeBoardId,
            user.email!,
            false,
            user.displayName || ''
          );
          if (!cancelled) showToast(t.emailAutoUnsubSyncedToast, 'info');
        } catch {
          // non-fatal
        }
      }
      if (hasUnsubParam) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('emailUnsub');
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore history errors
        }
      }
    };

    void syncUnsub();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, activeBoardId, showToast, t.emailAutoUnsubSyncedToast]);

  // Smart reminder checker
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
        if (now >= triggerMs && now <= occ.scheduledMs + 5 * 60_000) {
          notifiedIdsRef.current.add(occ.occurrenceId);
          const msg = t.reminderToast(series.name, formatTimeShort(occ.scheduledMs, locale, hour12));
          showToast(msg, 'warning');
          if (alarmMode) playReminderChime();
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('Rastreador de Eventos', { body: msg });
            } catch {
              // ignore
            }
          }
        }
      }
    };

    checkDue();
    const timer = window.setInterval(checkDue, 30_000);
    return () => window.clearInterval(timer);
  }, [board, seriesList, occurrences, alarmMode, showToast, t, locale, hour12]);

  // Automatic owner-side email reminder sender honoring per-board emailReminderLeadMinutes
  useEffect(() => {
    if (!board || !user || board.ownerId !== user.uid) return;
    if (seriesList.length === 0 || occurrences.length === 0) return;

    const leadMinutes =
      typeof board.emailReminderLeadMinutes === 'number'
        ? board.emailReminderLeadMinutes
        : DEFAULT_EMAIL_LEAD_MINUTES;
    const seriesById = new Map(seriesList.map((s) => [s.seriesId, s]));
    const checkAutoEmail = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      const upcoming = occurrences
        .filter((o) => !o.completed && o.scheduledMs >= now && seriesById.has(o.seriesId))
        .sort((a, b) => a.scheduledMs - b.scheduledMs);
      if (upcoming.length === 0) return;

      const nextOcc = upcoming[0];
      const nextSeries = seriesById.get(nextOcc.seriesId);
      if (!nextSeries) return;

      const triggerMs = nextOcc.scheduledMs - leadMinutes * 60_000;
      if (now < triggerMs || now > nextOcc.scheduledMs) return;

      const dedupeKey = `cadencegrid_auto_email_${board.boardId}_${nextOcc.occurrenceId}_${leadMinutes}`;
      if (autoEmailAttemptedRef.current.has(dedupeKey)) return;
      try {
        if (localStorage.getItem(dedupeKey) === '1') return;
      } catch {
        // ignore storage errors
      }

      autoEmailAttemptedRef.current.add(dedupeKey);
      try {
        const status = await fetchEmailStatus(user);
        if (!status.configured || status.backgroundEnabled) return;

        const [authSnap, subsSnap] = await Promise.all([
          getDocs(query(collection(db, 'boards', board.boardId, 'authorizedEmails'), limit(100))),
          getDocs(query(collection(db, 'boards', board.boardId, 'emailSubscriptions'), limit(100))),
        ]);

        const subsMap = new Map<string, { subscribed: boolean; lastSentAtMs: number }>();
        for (const d of subsSnap.docs) {
          const data = d.data() as EmailSubscription;
          subsMap.set(normalizeEmail(data.email || d.id), {
            subscribed: data.subscribed !== false,
            lastSentAtMs: typeof data.lastSentAtMs === 'number' ? data.lastSentAtMs : 0,
          });
        }

        const recipients = authSnap.docs
          .map((d) => {
            const data = d.data() as AuthorizedEmail;
            return normalizeEmail(data.email || d.id);
          })
          .filter((email) => {
            if (!email) return false;
            const sub = subsMap.get(email);
            if (sub && !sub.subscribed) return false;
            if (sub && sub.lastSentAtMs >= triggerMs) return false;
            return true;
          });

        if (recipients.length === 0) return;

        const scheduledLabel = formatDateTimeCompact(nextOcc.scheduledMs, locale, hour12);
        const delivered: string[] = [];
        for (const recipientEmail of recipients) {
          const res = await sendNextEventReminderEmail(user, {
            boardId: board.boardId,
            boardTitle: board.title,
            recipientEmail,
            nextEvent: {
              seriesName: nextSeries.name,
              scheduledLabel,
              dayNumber: nextOcc.dayNumber,
              intervalHours: nextSeries.intervalHours,
              leadMinutes,
            },
            lang,
          });
          if (res.delivered) delivered.push(recipientEmail);
        }

        if (delivered.length > 0) {
          await markEmailReminderSent(user, board.boardId, delivered, nextSeries.name);
        }
        try {
          localStorage.setItem(dedupeKey, '1');
        } catch {
          // ignore storage errors
        }
      } catch {
        // Keep silent on background auto-send errors; allow retry next reload
        autoEmailAttemptedRef.current.delete(dedupeKey);
      }
    };

    void checkAutoEmail();
    const timer = window.setInterval(() => {
      void checkAutoEmail();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [board, user, seriesList, occurrences, lang, locale, hour12]);

  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.seriesId, s])),
    [seriesList]
  );

  const ownedBoardRefs = useMemo(
    () => boardRefs.filter((r) => r.role === 'owner'),
    [boardRefs]
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.signInErrorFallback;
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleRetryDeniedBoard = useCallback(async () => {
    if (!user || !deniedBoardId) return;
    const result = await joinSharedBoard(user, deniedBoardId);
    if (result.status === 'allowed') {
      setDeniedBoardId(null);
      setPendingUrlBoardId(null);
      setActiveBoardId(result.board.boardId);
      setBoardIdInUrl(result.board.boardId);
    }
  }, [user, deniedBoardId]);

  const handleGoToOwnBoards = () => {
    setDeniedBoardId(null);
    setPendingUrlBoardId(null);
    setBoardIdInUrl(null);
    if (isAdmin) {
      setShowAdminConsole(true);
    } else if (ownedBoardRefs.length > 0) {
      setActiveBoardId(ownedBoardRefs[0].boardId);
      setBoardIdInUrl(ownedBoardRefs[0].boardId);
    } else {
      autoProvisionedRef.current = false;
    }
  };

  const handleToggleAlarmMode = () => {
    setAlarmMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cadencegrid_alarm_mode', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) playReminderChime();
      showToast(next ? t.alarmEnabled : t.alarmMuted, 'info');
      return next;
    });
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast(t.pushUnsupported, 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') showToast(t.pushEnabled, 'success');
      else showToast(t.pushDenied, 'warning');
    } catch {
      showToast(t.pushError, 'warning');
    }
  };

  const handleCreateNewBoard = async () => {
    if (!user || initializingBoard) return;
    setInitializingBoard(true);
    try {
      const newId = await createDefaultBoard(
        user,
        t.numberedBoardTitle(ownedBoardRefs.length + 1),
        DEFAULT_START_ISO,
        DEFAULT_DURATION_DAYS,
        lang === 'es' ? { a: 'Evento A', b: 'Evento B' } : { a: 'Event A', b: 'Event B' }
      );
      setActiveBoardId(newId);
      setBoardIdInUrl(newId);
      setShowAdminConsole(false);
      setActiveTab('schedule');
      showToast(t.boardCreatedToast, 'success');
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

  const executeToggleOccurrence = async (
    occ: Occurrence,
    nextCompleted: boolean,
    options?: { completedAtMs?: number; completedTimeRecorded?: boolean }
  ) => {
    if (!user || !board) return;
    const s = seriesMap.get(occ.seriesId);
    if (!s) return;
    setTogglingIds((prev) => {
      const next = new Set(prev);
      next.add(occ.occurrenceId);
      return next;
    });
    try {
      await toggleOccurrenceCompletion(user, board.boardId, occ, s.name, nextCompleted, options);
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(occ.occurrenceId);
        return next;
      });
    }
  };

  const handleToggleOccurrence = async (occ: Occurrence, nextCompleted: boolean) => {
    if (!user || !board) return;
    if (nextCompleted && completionMode === 'timed') {
      setCompletingOccurrence(occ);
      return;
    }
    await executeToggleOccurrence(
      occ,
      nextCompleted,
      nextCompleted ? { completedTimeRecorded: false } : undefined
    );
  };

  const handleConfirmCompleteTimed = async (completedAtMs: number) => {
    if (!completingOccurrence) return;
    setCompleteOccBusy(true);
    try {
      await executeToggleOccurrence(completingOccurrence, true, {
        completedAtMs,
        completedTimeRecorded: true,
      });
      setCompletingOccurrence(null);
    } finally {
      setCompleteOccBusy(false);
    }
  };

  const handleConfirmCompleteSimple = async () => {
    if (!completingOccurrence) return;
    setCompleteOccBusy(true);
    try {
      await executeToggleOccurrence(completingOccurrence, true, {
        completedTimeRecorded: false,
      });
      setCompletingOccurrence(null);
    } finally {
      setCompleteOccBusy(false);
    }
  };

  const handleSaveEditOccurrence = async (payload: EditOccurrenceSubmitPayload) => {
    if (!user || !board || !editingOccurrence) return;
    const series = seriesMap.get(editingOccurrence.seriesId);
    if (!series) return;
    setEditOccBusy(true);
    try {
      let rescheduleResult: { updatedCount: number; deltaMs: number } | null = null;
      if (payload.scheduledChanged) {
        rescheduleResult = await rescheduleOccurrence(
          user,
          board,
          editingOccurrence,
          series.name,
          payload.newDateTimeIso,
          payload.scope,
          occurrences
        );
      }
      if (payload.completionMetaChanged && editingOccurrence.completed) {
        await updateOccurrenceCompletionMeta(
          user,
          board.boardId,
          editingOccurrence,
          series.name,
          payload.completedTimeRecorded,
          payload.completedAtMs
        );
      }
      setEditingOccurrence(null);
      if (rescheduleResult) {
        if (payload.scope === 'future' && rescheduleResult.updatedCount > 1) {
          showToast(
            t.occurrenceRescheduledFutureToast(series.name, rescheduleResult.updatedCount - 1),
            'success'
          );
        } else {
          const newMs = editingOccurrence.scheduledMs + rescheduleResult.deltaMs;
          showToast(
            t.occurrenceRescheduledSingleToast(
              series.name,
              formatDateTimeCompact(newMs, locale, hour12)
            ),
            'success'
          );
        }
      } else if (payload.completionMetaChanged) {
        showToast(t.occurrenceCompletionUpdatedToast(series.name), 'success');
      }
    } finally {
      setEditOccBusy(false);
    }
  };

  const handleSaveSeries = async (input: SeriesFormInput) => {
    if (!user || !board) return;
    setSeriesBusy(true);
    try {
      if (editingSeries) {
        const result = await updateEventSeries(user, board, editingSeries, input);
        if (result.shiftedBoard) {
          showToast(t.seriesShiftedToast(input.name, result.archivedCount), 'success');
        } else if (result.archivedCount > 0) {
          showToast(t.seriesRescheduledSavedToast(input.name, result.archivedCount), 'success');
        } else {
          showToast(t.seriesUpdatedToast(input.name), 'success');
        }
      } else {
        await createEventSeries(user, board, input);
        showToast(t.seriesAddedToast(input.name), 'success');
      }
      setSeriesModalOpen(false);
      setEditingSeries(null);
    } finally {
      setSeriesBusy(false);
    }
  };

  const handleRemoveArchiveItem = async (archiveId: string) => {
    if (!board) return;
    await deleteCompletedArchiveItem(board.boardId, archiveId);
    showToast(t.archivedRemovedToast, 'info');
  };

  const handleConfirmClearArchive = async () => {
    if (!board || completedArchive.length === 0) {
      setConfirmClearArchive(false);
      return;
    }
    setClearArchiveBusy(true);
    try {
      await clearCompletedArchive(board.boardId, completedArchive);
      setConfirmClearArchive(false);
      showToast(t.archiveClearedToast, 'info');
    } finally {
      setClearArchiveBusy(false);
    }
  };

  const handleConfirmDeleteSeries = async () => {
    if (!user || !board || !deletingSeries) return;
    setDeleteSeriesBusy(true);
    try {
      const name = deletingSeries.name;
      const deletedId = deletingSeries.seriesId;
      await deleteEventSeries(user, board.boardId, deletingSeries);
      setDeletingSeries(null);
      if (detailsSeriesId === deletedId) setDetailsSeriesId(null);
      showToast(t.seriesDeletedToast(name), 'info');
    } finally {
      setDeleteSeriesBusy(false);
    }
  };

  const handleAddSeriesComment = async (series: EventSeries, text: string) => {
    if (!user || !board) return;
    await addSeriesComment(user, board.boardId, series, text);
    showToast(t.seriesCommentAddedToast, 'success');
  };

  const handleDeleteSeriesComment = async (comment: SeriesComment, seriesName: string) => {
    if (!user || !board) return;
    await deleteSeriesComment(user, board.boardId, comment, seriesName);
    showToast(t.seriesCommentDeletedToast, 'info');
  };

  const handleOpenAddOccurrence = (_dayNumber: number, dateKey: string) => {
    setOccModalDefaultIso(`${dateKey}T12:00`);
    setOccModalOpen(true);
  };

  const handleAddSingleOccurrence = async (series: EventSeries, dateTimeIso: string) => {
    if (!user || !board) return;
    setOccModalBusy(true);
    try {
      await addSingleOccurrence(user, board, series, dateTimeIso, occurrences);
      setOccModalOpen(false);
      showToast(t.occurrenceAddedToast(series.name), 'success');
    } finally {
      setOccModalBusy(false);
    }
  };

  const handleConfirmDeleteOccurrence = async () => {
    if (!user || !board || !deletingOccurrence) return;
    setDeleteOccBusy(true);
    try {
      const seriesName = seriesMap.get(deletingOccurrence.seriesId)?.name ?? 'Event';
      await deleteSingleOccurrence(user, board.boardId, deletingOccurrence, seriesName);
      setDeletingOccurrence(null);
      showToast(t.occurrenceDeletedToast(seriesName), 'info');
    } finally {
      setDeleteOccBusy(false);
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
      const result = await updateBoardSettings(user, board, updates);
      setSettingsOpen(false);
      showToast(result.shiftedBoard ? t.boardShiftedToast : t.settingsSavedToast, 'success');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!board) return;
    setSettingsBusy(true);
    try {
      await removeBoardMember(board.boardId, memberUid);
      showToast(t.memberRemovedToast, 'info');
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
      showToast(t.boardDeletedToast, 'info');
    } finally {
      setDeleteBoardBusy(false);
    }
  };

  const handleConfirmDeleteAdminBoard = async () => {
    if (!user || !deletingAdminBoard) return;
    setDeleteAdminBoardBusy(true);
    try {
      const deletedId = deletingAdminBoard.boardId;
      await deleteBoardCascade(user, deletedId);
      setDeletingAdminBoard(null);
      if (activeBoardId === deletedId) {
        const remaining = boardRefs.filter((r) => r.boardId !== deletedId);
        if (remaining.length > 0) {
          setActiveBoardId(remaining[0].boardId);
          setBoardIdInUrl(remaining[0].boardId);
        } else {
          setActiveBoardId(null);
          setBoardIdInUrl(null);
          autoProvisionedRef.current = false;
        }
      }
      showToast(t.boardDeletedToast, 'info');
    } finally {
      setDeleteAdminBoardBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!board) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?boardId=${encodeURIComponent(board.boardId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(t.shareCopiedToast, 'success');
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
    showToast(t.icsDownloadedToast, 'success');
  };

  const handleSaveInventoryItem = async (input: InventoryItemFormInput) => {
    if (!user || !board) return;
    setInventoryModalBusy(true);
    try {
      if (editingInventoryItem) {
        await updateInventoryItem(user, board.boardId, editingInventoryItem, input);
        showToast(t.inventoryUpdatedToast(input.name), 'success');
      } else {
        await createInventoryItem(user, board.boardId, input);
        showToast(t.inventoryCreatedToast(input.name), 'success');
      }
      setInventoryModalOpen(false);
      setEditingInventoryItem(null);
    } finally {
      setInventoryModalBusy(false);
    }
  };

  const handleAdjustInventoryCounter = async (
    item: InventoryItem,
    field: 'quantity' | 'totalNeeded' | 'used' | 'pending',
    delta: number
  ) => {
    if (!user || !board) return;
    setInventoryBusyIds((prev) => {
      const next = new Set(prev);
      next.add(item.itemId);
      return next;
    });
    try {
      await adjustInventoryCounter(user, board.boardId, item, field, delta);
    } finally {
      setInventoryBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(item.itemId);
        return next;
      });
    }
  };

  const handleConfirmDeleteInventoryItem = async () => {
    if (!user || !board || !deletingInventoryItem) return;
    setDeleteInventoryBusy(true);
    try {
      const name = deletingInventoryItem.name;
      await deleteInventoryItem(user, board.boardId, deletingInventoryItem);
      setDeletingInventoryItem(null);
      showToast(t.inventoryDeletedToast(name), 'info');
    } finally {
      setDeleteInventoryBusy(false);
    }
  };

  const handleSeedDefaultInventory = async () => {
    if (!user || !board || seedingInventory) return;
    setSeedingInventory(true);
    try {
      await seedDefaultInventoryItems(user, board.boardId);
      showToast(t.inventorySeededToast, 'success');
    } finally {
      setSeedingInventory(false);
    }
  };

  const handleUploadBoardMedia = async (slot: BoardMediaSlot, dataUrl: string) => {
    if (!user || !board) return;
    await saveBoardMedia(user, board.boardId, slot, dataUrl);
    showToast(t.boardMediaSavedToast, 'success');
  };

  const handleRemoveBoardMedia = async (slot: BoardMediaSlot) => {
    if (!board) return;
    await deleteBoardMedia(board.boardId, slot);
    showToast(t.boardMediaRemovedToast, 'info');
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500 dark:text-slate-400">{t.loadingApp}</p>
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

  if (deniedBoardId) {
    return (
      <AccessRequestCard
        user={user}
        boardId={deniedBoardId}
        onApproved={handleRetryDeniedBoard}
        onGoToOwnBoards={handleGoToOwnBoards}
        onSignOut={handleSignOut}
        onNotify={showToast}
      />
    );
  }

  if (isAdmin && showAdminConsole) {
    return (
      <>
        <AdminAccessScreen
          user={user}
          ownedBoardRefs={ownedBoardRefs}
          onEnterWorkspace={(boardId) => {
            setShowAdminConsole(false);
            if (boardId) {
              setActiveBoardId(boardId);
              setBoardIdInUrl(boardId);
            }
          }}
          onCreateBoard={handleCreateNewBoard}
          onDeleteBoard={(ref) => setDeletingAdminBoard(ref)}
          onSignOut={handleSignOut}
          onNotify={showToast}
        />
        <ConfirmModal
          open={deletingAdminBoard !== null}
          title={t.deleteBoardTitle(deletingAdminBoard?.title ?? '')}
          description={t.deleteBoardDesc}
          confirmLabel={t.deleteBoardConfirm}
          destructive
          busy={deleteAdminBoardBusy}
          onConfirm={handleConfirmDeleteAdminBoard}
          onCancel={() => setDeletingAdminBoard(null)}
        />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`no-print fixed right-4 bottom-6 z-50 flex max-w-sm items-center gap-3 rounded-lg border px-4 py-2.5 text-sm shadow-sm ${
              toast.tone === 'warning'
                ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200'
                : toast.tone === 'success'
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100'
            }`}
          >
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label={t.dismissNotice}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 transition-colors duration-200">
      {/* Top Bar Contract: Brand | Nav Links | 1 Primary Action */}
      <header className="no-print border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
          <span className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {t.appName}
          </span>

          <nav
            aria-label="Workspace views"
            className="flex min-w-0 items-center gap-4 sm:gap-6 overflow-x-auto"
          >
            {([
              ['schedule', t.tabSchedule],
              ['inventory', t.tabInventory],
              ['analytics', t.tabAnalytics],
              ['activity', t.tabActivity],
            ] as [ActiveTab, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`relative h-16 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === key
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
                {activeTab === key && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-900 dark:bg-slate-100" />
                )}
              </button>
            ))}
          </nav>

          {activeTab === 'inventory' ? (
            <button
              type="button"
              disabled={!board}
              onClick={() => {
                setEditingInventoryItem(null);
                setInventoryModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">{t.newItem}</span>
              <span className="sm:hidden">{t.newItemShort}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!board}
              onClick={() => {
                setEditingSeries(null);
                setSeriesModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">{t.newSeries}</span>
              <span className="sm:hidden">{t.newSeriesShort}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {/* Print Header */}
        {board && (
          <div className="print-only mb-6 border-b border-slate-300 pb-3">
            <h1 className="text-xl font-semibold text-slate-900">
              {board.title} — {t.summarySuffix}
            </h1>
            <p className="text-sm text-slate-600">
              {formatBoardWindowLabel(board.startDateIso, board.durationDays, locale)} · {board.durationDays} {t.days}
            </p>
          </div>
        )}

        {/* Board Banner Image */}
        {board && boardBannerUrl && (
          <div className="no-print relative mb-5">
            <div className="h-32 sm:h-44 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src={boardBannerUrl}
                alt={t.boardBannerAlt(board.title)}
                className="h-full w-full object-cover"
              />
            </div>
            {boardProfileUrl && (
              <div className="absolute -bottom-5 left-4 h-14 w-14 sm:h-16 sm:w-16 overflow-hidden rounded-xl border-2 border-slate-50 dark:border-slate-950 bg-white dark:bg-slate-900 shadow-sm">
                <img
                  src={boardProfileUrl}
                  alt={t.boardProfileAlt(board.title)}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
          </div>
        )}

        {/* Workspace Sub-Toolbar */}
        <div
          className={`no-print mb-6 flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 xl:flex-row xl:items-center xl:justify-between ${
            board && boardBannerUrl && boardProfileUrl ? 'pt-3' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {board && !boardBannerUrl && boardProfileUrl && (
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <img
                    src={boardProfileUrl}
                    alt={t.boardProfileAlt(board.title)}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              {boardRefs.length > 0 ? (
                <select
                  aria-label={t.selectBoardLabel}
                  value={activeBoardId ?? ''}
                  onChange={(e) => handleSwitchBoard(e.target.value)}
                  className="max-w-[260px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base font-semibold text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none cursor-pointer"
                >
                  {boardRefs.map((ref) => (
                    <option key={ref.boardId} value={ref.boardId}>
                      {ref.title}
                    </option>
                  ))}
                </select>
              ) : (
                <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {board?.title ?? t.preparingBoard}
                </h1>
              )}
              <button
                type="button"
                onClick={handleCreateNewBoard}
                disabled={initializingBoard}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.newBoard}
              </button>
            </div>
            {board && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{formatBoardWindowLabel(board.startDateIso, board.durationDays, locale)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {board.durationDays} {board.durationDays === 1 ? t.daySingular : t.days} ({board.durationDays * 24}h)
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {members.length} {t.memberWord(members.length)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{board.shareEnabled ? t.linkSharingOn : t.linkSharingOff}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Admin Access Console Button (gabrielrengifo211@gmail.com only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminConsole(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 px-3 text-xs font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t.accessConsoleBtn}
              </button>
            )}

            {/* Language Switcher */}
            <div
              role="group"
              aria-label={t.languageLabel}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => setLang('es')}
                className={`h-7.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'es'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`h-7.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                EN
              </button>
            </div>

            {/* 12h / 24h Time Format Switcher */}
            <div
              role="group"
              aria-label={t.timeFormatLabel}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 tabular-nums"
            >
              <button
                type="button"
                onClick={() => setTimeFormat('12h')}
                aria-pressed={timeFormat === '12h'}
                className={`h-7.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  timeFormat === '12h'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.timeFormat12h}
              </button>
              <button
                type="button"
                onClick={() => setTimeFormat('24h')}
                aria-pressed={timeFormat === '24h'}
                className={`h-7.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  timeFormat === '24h'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.timeFormat24h}
              </button>
            </div>

            {/* Global Completion Mode Toggle: Simple vs Exact Time */}
            <div
              role="group"
              aria-label={t.completionModeAria}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => setCompletionMode('timed')}
                aria-pressed={completionMode === 'timed'}
                title={t.completionModeTimedTitle}
                className={`inline-flex h-7.5 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  completionMode === 'timed'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Clock className="h-3 w-3 shrink-0" />
                <span>{t.completionModeTimed}</span>
              </button>
              <button
                type="button"
                onClick={() => setCompletionMode('simple')}
                aria-pressed={completionMode === 'simple'}
                title={t.completionModeSimpleTitle}
                className={`inline-flex h-7.5 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  completionMode === 'simple'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Check className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">{t.completionModeSimple}</span>
                <span className="sm:hidden">{t.completionModeSimpleShort}</span>
              </button>
            </div>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? t.switchToLight : t.switchToDark}
              aria-label={theme === 'dark' ? t.switchToLight : t.switchToDark}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? t.themeLight : t.themeDark}</span>
            </button>

            {/* In-App PWA Install Prompt */}
            <PWAInstallButton />

            {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
              <button
                type="button"
                onClick={handleEnableBrowserAlerts}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
                {t.enableAlerts}
              </button>
            ) : (
              <span className="inline-flex h-9 items-center gap-1.5 px-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {notifPermission === 'granted' ? (
                  <Bell className="h-3.5 w-3.5 text-slate-700 dark:text-slate-300" />
                ) : (
                  <BellOff className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                )}
                {notifPermission === 'granted' ? t.alertsOn : t.noBrowserPush}
              </span>
            )}

            <button
              type="button"
              onClick={handleToggleAlarmMode}
              title={alarmMode ? t.chimeMuteTitle : t.chimeEnableTitle}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                alarmMode
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {alarmMode ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {alarmMode ? t.chimeOn : t.chimeOff}
            </button>

            <button
              type="button"
              disabled={!board}
              onClick={handleCopyShareLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              {t.shareLink}
            </button>

            {board && board.ownerId !== user.uid && (
              <button
                type="button"
                onClick={() => setContactOwnerOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {t.contactOwnerBtn}
              </button>
            )}

            <button
              type="button"
              disabled={!board}
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {t.settings}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              title={`${t.signOut} (${user.displayName || user.email || 'Google'})`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t.signOut}
            </button>
          </div>
        </div>

        {boardLoadError && (
          <div className="mb-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            {boardLoadError}
          </div>
        )}

        {!board ? (
          boardLoadError && !initializingBoard ? (
            <div className="mx-auto max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center">
              <p className="text-sm text-slate-700 dark:text-slate-300">{boardLoadError}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleGoToOwnBoards}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.goToMyWorkspaceBtn}
                </button>
                <button
                  type="button"
                  onClick={handleCreateNewBoard}
                  disabled={initializingBoard}
                  className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
                >
                  {t.newBoard}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={i}
                  className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 animate-pulse"
                >
                  <div className="h-4 w-16 rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="mt-2 h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="mt-4 space-y-2.5">
                    <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          )
        ) : activeTab === 'schedule' ? (
          <CalendarGrid
            board={board}
            seriesList={seriesList}
            occurrences={occurrences}
            seriesComments={seriesComments}
            completedArchive={completedArchive}
            togglingIds={togglingIds}
            pendingSyncIds={pendingOccIds}
            onToggleOccurrence={handleToggleOccurrence}
            onEditSeries={(s) => {
              setEditingSeries(s);
              setSeriesModalOpen(true);
            }}
            onDeleteSeries={(s) => setDeletingSeries(s)}
            onOpenSeriesDetails={(s) => setDetailsSeriesId(s.seriesId)}
            onExportSeriesIcs={handleExportIcs}
            onNewSeries={() => {
              setEditingSeries(null);
              setSeriesModalOpen(true);
            }}
            onAddOccurrence={handleOpenAddOccurrence}
            onEditOccurrence={(occ) => setEditingOccurrence(occ)}
            onDeleteOccurrence={(occ) => setDeletingOccurrence(occ)}
            onRemoveArchiveItem={handleRemoveArchiveItem}
            onClearArchive={() => setConfirmClearArchive(true)}
          />
        ) : activeTab === 'inventory' ? (
          <InventoryView
            items={inventoryItems}
            imagesMap={inventoryImages}
            busyIds={inventoryBusyIds}
            pendingSyncIds={pendingInventoryIds}
            seeding={seedingInventory}
            onAdjustCounter={handleAdjustInventoryCounter}
            onNewItem={() => {
              setEditingInventoryItem(null);
              setInventoryModalOpen(true);
            }}
            onEditItem={(item) => {
              setEditingInventoryItem(item);
              setInventoryModalOpen(true);
            }}
            onDeleteItem={(item) => setDeletingInventoryItem(item)}
            onSeedDefaults={handleSeedDefaultInventory}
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

      {/* Offline Connectivity & Sync Indicator */}
      <OfflineIndicator pendingCount={pendingOccIds.size + pendingInventoryIds.size} />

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

          <SeriesDetailsModal
            open={detailsSeriesId !== null}
            user={user}
            boardOwnerId={board.ownerId}
            series={detailsSeriesId ? seriesMap.get(detailsSeriesId) ?? null : null}
            occurrences={occurrences}
            comments={seriesComments}
            onClose={() => setDetailsSeriesId(null)}
            onEdit={(s) => {
              setDetailsSeriesId(null);
              setEditingSeries(s);
              setSeriesModalOpen(true);
            }}
            onDelete={(s) => {
              setDetailsSeriesId(null);
              setDeletingSeries(s);
            }}
            onExportIcs={(seriesId) => handleExportIcs(seriesId)}
            onAddComment={handleAddSeriesComment}
            onDeleteComment={handleDeleteSeriesComment}
          />

          <OccurrenceModal
            open={occModalOpen}
            seriesList={seriesList}
            defaultDateIso={occModalDefaultIso}
            busy={occModalBusy}
            onClose={() => setOccModalOpen(false)}
            onSubmit={handleAddSingleOccurrence}
          />

          <EditOccurrenceModal
            open={editingOccurrence !== null}
            board={board}
            occurrence={editingOccurrence}
            series={
              editingOccurrence ? seriesMap.get(editingOccurrence.seriesId) ?? null : null
            }
            allOccurrences={occurrences}
            busy={editOccBusy}
            onClose={() => setEditingOccurrence(null)}
            onSubmit={handleSaveEditOccurrence}
          />

          <CompleteOccurrenceModal
            open={completingOccurrence !== null}
            occurrence={completingOccurrence}
            series={
              completingOccurrence ? seriesMap.get(completingOccurrence.seriesId) ?? null : null
            }
            busy={completeOccBusy}
            onClose={() => setCompletingOccurrence(null)}
            onConfirmTimed={handleConfirmCompleteTimed}
            onConfirmSimple={handleConfirmCompleteSimple}
          />

          <InventoryItemModal
            open={inventoryModalOpen}
            editingItem={editingInventoryItem}
            existingImageUrl={
              editingInventoryItem
                ? inventoryImages.get(editingInventoryItem.itemId) ?? null
                : null
            }
            busy={inventoryModalBusy}
            onClose={() => {
              setInventoryModalOpen(false);
              setEditingInventoryItem(null);
            }}
            onSubmit={handleSaveInventoryItem}
          />

          <BoardSettingsModal
            open={settingsOpen}
            user={user}
            board={board}
            members={members}
            seriesList={seriesList}
            occurrences={occurrences}
            profileImageUrl={boardProfileUrl}
            bannerImageUrl={boardBannerUrl}
            busy={settingsBusy}
            onClose={() => setSettingsOpen(false)}
            onSave={handleSaveBoardSettings}
            onUploadMedia={handleUploadBoardMedia}
            onRemoveMedia={handleRemoveBoardMedia}
            onRemoveMember={handleRemoveMember}
            onRequestDeleteBoard={() => {
              setSettingsOpen(false);
              setConfirmDeleteBoard(true);
            }}
            onNotify={showToast}
          />

          <ContactOwnerModal
            open={contactOwnerOpen}
            user={user}
            board={board}
            onClose={() => setContactOwnerOpen(false)}
            onNotify={showToast}
          />
        </>
      )}

      <ConfirmModal
        open={deletingInventoryItem !== null}
        title={t.inventoryDeleteTitle(deletingInventoryItem?.name ?? '')}
        description={t.inventoryDeleteDesc}
        confirmLabel={t.inventoryDeleteConfirm}
        destructive
        busy={deleteInventoryBusy}
        onConfirm={handleConfirmDeleteInventoryItem}
        onCancel={() => setDeletingInventoryItem(null)}
      />

      <ConfirmModal
        open={deletingSeries !== null}
        title={t.deleteSeriesTitle(deletingSeries?.name ?? '')}
        description={t.deleteSeriesDesc}
        confirmLabel={t.deleteSeriesConfirm}
        destructive
        busy={deleteSeriesBusy}
        onConfirm={handleConfirmDeleteSeries}
        onCancel={() => setDeletingSeries(null)}
      />

      <ConfirmModal
        open={confirmDeleteBoard}
        title={t.deleteBoardTitle(board?.title ?? '')}
        description={t.deleteBoardDesc}
        confirmLabel={t.deleteBoardConfirm}
        destructive
        busy={deleteBoardBusy}
        onConfirm={handleConfirmDeleteBoard}
        onCancel={() => setConfirmDeleteBoard(false)}
      />

      <ConfirmModal
        open={deletingOccurrence !== null}
        title={t.deleteOccurrenceTitle}
        description={t.deleteOccurrenceDesc(
          deletingOccurrence ? seriesMap.get(deletingOccurrence.seriesId)?.name ?? '' : '',
          deletingOccurrence
            ? formatDateTimeCompact(deletingOccurrence.scheduledMs, locale, hour12)
            : ''
        )}
        confirmLabel={t.deleteOccurrenceConfirm}
        destructive
        busy={deleteOccBusy}
        onConfirm={handleConfirmDeleteOccurrence}
        onCancel={() => setDeletingOccurrence(null)}
      />

      <ConfirmModal
        open={confirmClearArchive}
        title={t.clearArchiveConfirmTitle}
        description={t.clearArchiveConfirmDesc}
        confirmLabel={t.clearArchiveConfirmBtn}
        destructive
        busy={clearArchiveBusy}
        onConfirm={handleConfirmClearArchive}
        onCancel={() => setConfirmClearArchive(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-3 rounded-lg border px-4 py-2.5 text-sm shadow-sm ${
            toast.tone === 'warning'
              ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200'
              : toast.tone === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label={t.dismissNotice}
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
