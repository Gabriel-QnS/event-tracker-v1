import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Bell,
  BellOff,
  Check,
  Clock,
  Copy,
  ImageIcon,
  Link2,
  Mail,
  Send,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  WifiOff,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  DEFAULT_EMAIL_LEAD_MINUTES,
  SCHEMA_LIMITS,
  type AccessRequest,
  type AuthorizedEmail,
  type Board,
  type BoardMediaSlot,
  type BoardMember,
  type EmailSubscription,
  type EventSeries,
  type Occurrence,
  type OwnerMessage,
} from '../types/tracker';
import {
  approveAccessRequest,
  authorizeEmailOnBoard,
  deletePushSubscription,
  denyAccessRequest,
  isValidEmailAddress,
  markEmailReminderSent,
  normalizeEmail,
  revokeEmailOnBoard,
  savePushSubscription,
  setEmailSubscription,
  updateBoardEmailLeadMinutes,
} from '../services/boardService';
import {
  fetchEmailStatus,
  resubscribeOnServer,
  sendNextEventReminderEmail,
} from '../services/emailService';
import {
  buildPushSubId,
  fetchPushStatus,
  getExistingBrowserPushSubscription,
  isWebPushSupported,
  sendNextEventPush,
  subscribeBrowserPush,
  unsubscribeBrowserPush,
} from '../services/pushService';
import {
  BOARD_BANNER_OPTIONS,
  BOARD_PROFILE_OPTIONS,
  compressImageFile,
  ImageUploadError,
} from '../utils/image';
import { formatDateTimeCompact, toInputDateTimeValue } from '../utils/schedule';
import { usePreferences } from '../lib/preferences';

interface BoardSettingsModalProps {
  open: boolean;
  user: User;
  board: Board;
  members: BoardMember[];
  seriesList: EventSeries[];
  occurrences: Occurrence[];
  profileImageUrl: string | null;
  bannerImageUrl: string | null;
  busy: boolean;
  onClose: () => void;
  onSave: (updates: {
    title: string;
    startDateIso: string;
    durationDays: number;
    shareEnabled: boolean;
  }) => Promise<void>;
  onUploadMedia: (slot: BoardMediaSlot, dataUrl: string) => Promise<void>;
  onRemoveMedia: (slot: BoardMediaSlot) => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onRequestDeleteBoard: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

type ModalTab = 'general' | 'access' | 'emails';

export const BoardSettingsModal: React.FC<BoardSettingsModalProps> = ({
  open,
  user,
  board,
  members,
  seriesList,
  occurrences,
  profileImageUrl,
  bannerImageUrl,
  busy,
  onClose,
  onSave,
  onUploadMedia,
  onRemoveMedia,
  onRemoveMember,
  onRequestDeleteBoard,
  onNotify,
}) => {
  const { lang, locale, hour12, t } = usePreferences();
  const isOnline = useOnlineStatus();
  const profileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<ModalTab>('general');
  const [title, setTitle] = useState(board.title);
  const [startDateInput, setStartDateInput] = useState(toInputDateTimeValue(board.startDateIso));
  const [durationDays, setDurationDays] = useState(board.durationDays);
  const [shareEnabled, setShareEnabled] = useState(board.shareEnabled);
  const [copied, setCopied] = useState(false);

  const [mediaBusySlot, setMediaBusySlot] = useState<BoardMediaSlot | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Per-board access authorization state (owner-only listeners)
  const [authorizedEmails, setAuthorizedEmails] = useState<AuthorizedEmail[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Email reminders & owner messages state
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [mySubscription, setMySubscription] = useState<boolean>(true);
  const [emailSubsMap, setEmailSubsMap] = useState<Map<string, EmailSubscription>>(new Map());
  const [boardMessages, setBoardMessages] = useState<OwnerMessage[]>([]);
  const [emailBusy, setEmailBusy] = useState(false);
  const [leadPreset, setLeadPreset] = useState<string>('60');
  const [customLeadMinutes, setCustomLeadMinutes] = useState<number>(DEFAULT_EMAIL_LEAD_MINUTES);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [leadBusy, setLeadBusy] = useState(false);

  // Native Web Push (PWA) state
  const [pushConfigured, setPushConfigured] = useState<boolean | null>(null);
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null);
  const [pushActiveSubId, setPushActiveSubId] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const pushSupported = isWebPushSupported();

  const LEAD_PRESETS = [0, 15, 30, 60, 120, 360, 720, 1440, 2880] as const;

  const isOwner = board.ownerId === user.uid;
  const savedLeadMinutes =
    typeof board.emailReminderLeadMinutes === 'number'
      ? board.emailReminderLeadMinutes
      : DEFAULT_EMAIL_LEAD_MINUTES;
  const userEmail = user.email ? normalizeEmail(user.email) : '';
  const shareUrl = `${window.location.origin}${window.location.pathname}?boardId=${encodeURIComponent(board.boardId)}`;

  const nextUpcomingEvent = useMemo(() => {
    const seriesById = new Map(seriesList.map((s) => [s.seriesId, s]));
    const uncompleted = occurrences
      .filter((o) => !o.completed && seriesById.has(o.seriesId))
      .sort((a, b) => a.scheduledMs - b.scheduledMs);
    if (uncompleted.length === 0) return null;
    const now = Date.now();
    const chosen = uncompleted.find((o) => o.scheduledMs >= now) ?? uncompleted[0];
    const series = seriesById.get(chosen.seriesId);
    if (!series) return null;
    return { occ: chosen, series };
  }, [seriesList, occurrences]);

  useEffect(() => {
    if (!open) return;
    setTab('general');
    setTitle(board.title);
    setStartDateInput(toInputDateTimeValue(board.startDateIso));
    setDurationDays(board.durationDays);
    setShareEnabled(board.shareEnabled);
    setCopied(false);
    setEmailInput('');
    setLabelInput('');
    setAuthError(null);
    setMediaError(null);
    setMediaBusySlot(null);
    setEmailBusy(false);
    const currentLead =
      typeof board.emailReminderLeadMinutes === 'number'
        ? board.emailReminderLeadMinutes
        : DEFAULT_EMAIL_LEAD_MINUTES;
    setCustomLeadMinutes(currentLead);
    setLeadPreset(LEAD_PRESETS.includes(currentLead as (typeof LEAD_PRESETS)[number]) ? String(currentLead) : 'custom');
    setLeadError(null);
    setLeadBusy(false);

    let active = true;
    fetchEmailStatus(user)
      .then((res) => {
        if (active) setSmtpConfigured(res.configured);
      })
      .catch(() => {
        if (active) setSmtpConfigured(false);
      });
    fetchPushStatus(user)
      .then((res) => {
        if (active) {
          setPushConfigured(res.configured);
          setPushPublicKey(res.publicKey);
        }
      })
      .catch(() => {
        if (active) {
          setPushConfigured(false);
          setPushPublicKey(null);
        }
      });
    if (pushSupported) {
      getExistingBrowserPushSubscription()
        .then(async (sub) => {
          if (!active) return;
          if (!sub) {
            setPushActiveSubId(null);
            return;
          }
          const subId = await buildPushSubId(user.uid, sub.endpoint);
          if (active) setPushActiveSubId(subId);
        })
        .catch(() => {
          if (active) setPushActiveSubId(null);
        });
    }
    return () => {
      active = false;
    };
  }, [open, board, user, pushSupported]);

  useEffect(() => {
    if (!open || !userEmail) return;
    const subRef = doc(db, 'boards', board.boardId, 'emailSubscriptions', userEmail);
    const unsub = onSnapshot(
      subRef,
      (snap) => {
        if (!snap.exists()) {
          setMySubscription(true);
          return;
        }
        const data = snap.data() as EmailSubscription;
        setMySubscription(data.subscribed !== false);
      },
      () => {}
    );
    return unsub;
  }, [open, board.boardId, userEmail]);

  useEffect(() => {
    if (!open || !isOwner) {
      setAuthorizedEmails([]);
      setAccessRequests([]);
      setEmailSubsMap(new Map());
      setBoardMessages([]);
      return;
    }
    const unsubAuth = onSnapshot(
      query(collection(db, 'boards', board.boardId, 'authorizedEmails'), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AuthorizedEmail);
        list.sort((a, b) => a.email.localeCompare(b.email));
        setAuthorizedEmails(list);
      },
      () => {}
    );
    const unsubReq = onSnapshot(
      query(collection(db, 'boards', board.boardId, 'accessRequests'), limit(100)),
      (snap) => {
        setAccessRequests(snap.docs.map((d) => d.data() as AccessRequest));
      },
      () => {}
    );
    const unsubSubs = onSnapshot(
      query(collection(db, 'boards', board.boardId, 'emailSubscriptions'), limit(100)),
      (snap) => {
        const next = new Map<string, EmailSubscription>();
        for (const d of snap.docs) {
          const item = d.data() as EmailSubscription;
          next.set(normalizeEmail(item.email), item);
        }
        setEmailSubsMap(next);
      },
      () => {}
    );
    const unsubMsgs = onSnapshot(
      query(collection(db, 'boards', board.boardId, 'ownerMessages'), limit(20)),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as OwnerMessage);
        items.sort((a, b) => (b.sentAt?.toMillis?.() ?? b.sentAtMs ?? 0) - (a.sentAt?.toMillis?.() ?? a.sentAtMs ?? 0));
        setBoardMessages(items);
      },
      () => {}
    );
    return () => {
      unsubAuth();
      unsubReq();
      unsubSubs();
      unsubMsgs();
    };
  }, [open, isOwner, board.boardId]);

  if (!open) return null;

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    await onSave({
      title: title.trim() || board.title,
      startDateIso: startDateInput,
      durationDays: Math.max(1, Math.min(31, Number(durationDays) || board.durationDays)),
      shareEnabled,
    });
  };

  const handleAuthorizeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!isValidEmailAddress(cleaned)) {
      setAuthError(t.invalidEmailErr);
      return;
    }
    setAuthError(null);
    setAuthBusy(true);
    try {
      await authorizeEmailOnBoard(user, board.boardId, cleaned, labelInput);
      setEmailInput('');
      setLabelInput('');
      onNotify(t.emailAuthorizedToast(cleaned), 'success');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRevokeEmail = async (email: string) => {
    setAuthBusy(true);
    try {
      await revokeEmailOnBoard(user, board.boardId, email);
      onNotify(t.emailRevokedToast(email), 'info');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApprove = async (req: AccessRequest) => {
    setAuthBusy(true);
    try {
      await approveAccessRequest(user, board.boardId, req);
      onNotify(t.requestApprovedToast(req.email), 'success');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDeny = async (req: AccessRequest) => {
    setAuthBusy(true);
    try {
      await denyAccessRequest(user, board.boardId, req);
      onNotify(t.requestDeniedToast(req.email), 'info');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMediaSelect = async (slot: BoardMediaSlot, file: File | undefined | null) => {
    if (!file || !isOwner) return;
    setMediaError(null);
    setMediaBusySlot(slot);
    try {
      const options = slot === 'profile' ? BOARD_PROFILE_OPTIONS : BOARD_BANNER_OPTIONS;
      const dataUrl = await compressImageFile(file, options);
      await onUploadMedia(slot, dataUrl);
    } catch (err) {
      if (err instanceof ImageUploadError) {
        if (err.code === 'unsupported_type') setMediaError(t.errImgType);
        else if (err.code === 'file_too_large') setMediaError(t.errImgLarge);
        else setMediaError(t.errImgFailed);
      } else {
        setMediaError(t.errImgFailed);
      }
    } finally {
      setMediaBusySlot(null);
      if (slot === 'profile' && profileInputRef.current) profileInputRef.current.value = '';
      if (slot === 'banner' && bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleMediaRemove = async (slot: BoardMediaSlot) => {
    if (!isOwner) return;
    setMediaError(null);
    setMediaBusySlot(slot);
    try {
      await onRemoveMedia(slot);
    } finally {
      setMediaBusySlot(null);
    }
  };

  const handleToggleMySubscription = async () => {
    if (!userEmail) return;
    const next = !mySubscription;
    setEmailBusy(true);
    try {
      await setEmailSubscription(board.boardId, userEmail, next, user.displayName || '');
      if (next) {
        await resubscribeOnServer(user, board.boardId);
      }
      setMySubscription(next);
      onNotify(next ? t.emailSubscribedToast : t.emailUnsubscribedToast, 'success');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleToggleDevicePush = async () => {
    if (!pushSupported) return;
    if (!isOnline) {
      onNotify(t.pushOfflineNotice, 'warning');
      return;
    }
    setPushBusy(true);
    try {
      if (pushActiveSubId) {
        const prevEndpoint = await unsubscribeBrowserPush();
        const targetId = prevEndpoint
          ? await buildPushSubId(user.uid, prevEndpoint)
          : pushActiveSubId;
        await deletePushSubscription(board.boardId, targetId);
        setPushActiveSubId(null);
        onNotify(t.pushDisabledToast, 'info');
      } else {
        if (!pushConfigured || !pushPublicKey) {
          onNotify(t.pushServerUnconfigured, 'warning');
          return;
        }
        const sub = await subscribeBrowserPush(pushPublicKey);
        const subId = await buildPushSubId(user.uid, sub.endpoint);
        await savePushSubscription(user, board.boardId, {
          subId,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        });
        setPushActiveSubId(subId);
        onNotify(t.pushEnabledToast, 'success');
      }
    } catch {
      onNotify(t.pushErrorToast, 'warning');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    if (!isOwner || !pushConfigured) return;
    if (!isOnline) {
      onNotify(t.pushOfflineNotice, 'warning');
      return;
    }
    setPushBusy(true);
    try {
      let ownSubPayload:
        | { subId?: string; endpoint: string; p256dh: string; auth: string }
        | undefined;
      if (pushSupported) {
        const existing = await getExistingBrowserPushSubscription();
        if (existing) {
          const json = existing.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            ownSubPayload = {
              subId: await buildPushSubId(user.uid, json.endpoint),
              endpoint: json.endpoint,
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
            };
          }
        }
      }
      const title = nextUpcomingEvent
        ? `${board.title} — ${nextUpcomingEvent.series.name}`
        : `${board.title}`;
      const body = nextUpcomingEvent
        ? formatDateTimeCompact(nextUpcomingEvent.occ.scheduledMs, locale, hour12)
        : t.pushDeviceDescOn;
      const res = await sendNextEventPush(user, {
        boardId: board.boardId,
        title,
        body,
        subscription: ownSubPayload,
      });
      if (!res.configured) {
        setPushConfigured(false);
        onNotify(t.pushServerUnconfigured, 'warning');
        return;
      }
      onNotify(t.pushTestSentToast(res.sent), res.sent > 0 ? 'success' : 'warning');
    } catch {
      onNotify(t.pushErrorToast, 'warning');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendNextEventReminders = async () => {
    if (!isOwner || !nextUpcomingEvent) return;
    if (!isOnline) {
      onNotify(t.pwaOfflineEmailNotice, 'warning');
      return;
    }
    const recipients = authorizedEmails
      .map((a) => normalizeEmail(a.email))
      .filter((email) => {
        const sub = emailSubsMap.get(email);
        return sub ? sub.subscribed !== false : true;
      });

    if (recipients.length === 0) {
      onNotify(t.emailNoSubscribedToast, 'warning');
      return;
    }

    setEmailBusy(true);
    try {
      const scheduledLabel = formatDateTimeCompact(
        nextUpcomingEvent.occ.scheduledMs,
        locale,
        hour12
      );
      const deliveredEmails: string[] = [];
      let unconfigured = false;

      for (const recipientEmail of recipients) {
        const res = await sendNextEventReminderEmail(user, {
          boardId: board.boardId,
          boardTitle: board.title,
          recipientEmail,
          nextEvent: {
            seriesName: nextUpcomingEvent.series.name,
            scheduledLabel,
            dayNumber: nextUpcomingEvent.occ.dayNumber,
            intervalHours: nextUpcomingEvent.series.intervalHours,
            leadMinutes: savedLeadMinutes,
          },
          lang,
        });
        if (!res.configured) {
          unconfigured = true;
          break;
        }
        if (res.delivered && !res.skipped) {
          deliveredEmails.push(recipientEmail);
        }
      }

      if (unconfigured) {
        setSmtpConfigured(false);
        onNotify(t.emailSmtpMissingNotice, 'warning');
        return;
      }

      if (deliveredEmails.length > 0) {
        await markEmailReminderSent(
          user,
          board.boardId,
          deliveredEmails,
          nextUpcomingEvent.series.name
        );
        onNotify(t.emailSentToast(deliveredEmails.length), 'success');
      } else {
        onNotify(t.emailNoSubscribedToast, 'warning');
      }
    } catch {
      onNotify(t.emailSmtpMissingNotice, 'warning');
    } finally {
      setEmailBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="board-settings-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h2 id="board-settings-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.boardSettingsTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy || authBusy}
            aria-label={t.closeDialog}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Tabs: General | Access (owner only) | Emails */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-6">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`relative py-3 pr-5 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'general'
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.tabBoardGeneral}
            {tab === 'general' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-900 dark:bg-slate-100" />
            )}
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setTab('access')}
              className={`relative py-3 px-5 text-sm font-medium transition-colors cursor-pointer ${
                tab === 'access'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.tabBoardAccess}
              {pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}
              {tab === 'access' && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-900 dark:bg-slate-100" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('emails')}
            className={`relative py-3 px-5 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'emails'
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.tabBoardEmails}
            {tab === 'emails' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-900 dark:bg-slate-100" />
            )}
          </button>
        </div>

        {tab === 'emails' ? (
          <div className="space-y-5 px-6 py-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Mail className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <h3>{t.emailSectionTitle}</h3>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t.emailSectionSubtitle}
              </p>
            </div>

            {smtpConfigured === false && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                {t.emailSmtpMissingNotice}
              </div>
            )}

            {/* Next single upcoming event preview */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.emailNextEventTitle}
              </p>
              {nextUpcomingEvent ? (
                <>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: nextUpcomingEvent.series.colorHex }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {nextUpcomingEvent.series.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {t.day} {nextUpcomingEvent.occ.dayNumber} ·{' '}
                          {t.everyHours(nextUpcomingEvent.series.intervalHours)}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                      {formatDateTimeCompact(nextUpcomingEvent.occ.scheduledMs, locale, hour12)}
                    </span>
                  </div>
                  <p className="mt-2 border-t border-slate-200 dark:border-slate-800 pt-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {t.emailLeadNextSendLabel(
                      formatDateTimeCompact(
                        nextUpcomingEvent.occ.scheduledMs - savedLeadMinutes * 60_000,
                        locale,
                        hour12
                      )
                    )}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.emailNoUpcomingEvent}
                </p>
              )}
            </div>

            {/* Per-board Email Reminder Lead Time */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.emailLeadTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t.emailLeadHelp}
                  </p>
                </div>
              </div>

              {(() => {
                const formatLead = (mins: number) => {
                  if (mins === 0) return t.emailLeadAtTime;
                  if (mins % 1440 === 0) return t.emailLeadDays(mins / 1440);
                  if (mins % 60 === 0) return t.emailLeadHours(mins / 60);
                  return t.emailLeadMinutes(mins);
                };

                const handleSaveLead = async () => {
                  if (!isOwner) return;
                  const target = leadPreset === 'custom' ? Math.round(Number(customLeadMinutes)) : Number(leadPreset);
                  if (
                    !Number.isFinite(target) ||
                    target < SCHEMA_LIMITS.EMAIL_LEAD_MIN ||
                    target > SCHEMA_LIMITS.EMAIL_LEAD_MAX
                  ) {
                    setLeadError(t.emailLeadErrRange);
                    return;
                  }
                  setLeadError(null);
                  setLeadBusy(true);
                  try {
                    const saved = await updateBoardEmailLeadMinutes(user, board.boardId, target);
                    setCustomLeadMinutes(saved);
                    setLeadPreset(
                      LEAD_PRESETS.includes(saved as (typeof LEAD_PRESETS)[number])
                        ? String(saved)
                        : 'custom'
                    );
                    onNotify(t.emailLeadSavedToast(formatLead(saved)), 'success');
                  } finally {
                    setLeadBusy(false);
                  }
                };

                return isOwner ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={t.emailLeadTitle}
                        value={leadPreset}
                        disabled={leadBusy}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLeadPreset(val);
                          if (val !== 'custom') setCustomLeadMinutes(Number(val));
                          setLeadError(null);
                        }}
                        className="h-9 flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                      >
                        {LEAD_PRESETS.map((m) => (
                          <option key={m} value={String(m)}>
                            {formatLead(m)}
                          </option>
                        ))}
                        <option value="custom">{t.emailLeadCustomOption}</option>
                      </select>
                      <button
                        type="button"
                        disabled={leadBusy}
                        onClick={() => void handleSaveLead()}
                        className="h-9 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {leadBusy ? t.saving : t.emailLeadSaveBtn}
                      </button>
                    </div>
                    {leadPreset === 'custom' && (
                      <div>
                        <label
                          htmlFor="email-lead-custom-input"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                          {t.emailLeadCustomMinutesLabel}
                        </label>
                        <input
                          id="email-lead-custom-input"
                          type="number"
                          min={SCHEMA_LIMITS.EMAIL_LEAD_MIN}
                          max={SCHEMA_LIMITS.EMAIL_LEAD_MAX}
                          value={customLeadMinutes}
                          onChange={(e) => setCustomLeadMinutes(Number(e.target.value))}
                          className="mt-1 h-9 w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                        />
                      </div>
                    )}
                    {leadError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{leadError}</p>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {t.emailLeadAutoNote}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatLead(savedLeadMinutes)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.emailLeadOwnerOnly}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Native Web Push (PWA) Device Controls */}
            <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.pushDeviceTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {!pushSupported
                      ? t.pushDeviceUnsupported
                      : pushConfigured === false
                      ? t.pushServerUnconfigured
                      : pushActiveSubId
                      ? t.pushDeviceDescOn
                      : t.pushDeviceDescOff}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pushSupported && (
                    <button
                      type="button"
                      disabled={pushBusy || !isOnline || (!pushActiveSubId && pushConfigured === false)}
                      onClick={() => void handleToggleDevicePush()}
                      className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        pushActiveSubId
                          ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      {pushActiveSubId ? t.pushDisableBtn : t.pushEnableBtn}
                    </button>
                  )}
                  {isOwner && pushConfigured && (
                    <button
                      type="button"
                      disabled={pushBusy || !isOnline}
                      onClick={() => void handleSendTestPush()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      {t.pushTestBtn}
                    </button>
                  )}
                </div>
              </div>
              {!isOnline && (
                <p className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.pushOfflineNotice}</span>
                </p>
              )}
            </div>

            {/* My Subscription Toggle */}
            {userEmail && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.emailMySubscriptionTitle}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {mySubscription ? (
                      <Bell className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <BellOff className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {mySubscription ? t.emailSubscribedLabel : t.emailUnsubscribedLabel}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={emailBusy}
                  onClick={() => void handleToggleMySubscription()}
                  className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    mySubscription
                      ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white'
                  }`}
                >
                  {mySubscription ? t.emailUnsubscribeBtn : t.emailSubscribeBtn}
                </button>
              </div>
            )}

            {/* Owner-only Controls & Recipient Status List */}
            {isOwner && (
              <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-4">
                {!isOnline && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                    <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{t.pwaOfflineEmailNotice}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.emailRecipientsTitle} ({authorizedEmails.length})
                  </h4>
                  <button
                    type="button"
                    disabled={!isOnline || emailBusy || !nextUpcomingEvent || authorizedEmails.length === 0}
                    onClick={() => void handleSendNextEventReminders()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {emailBusy ? t.emailSendingBtn : t.emailSendNowBtn}
                  </button>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800">
                  {authorizedEmails.length === 0 ? (
                    <p className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {t.noAuthorizedEmailsYet}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {authorizedEmails.map((entry) => {
                        const sub = emailSubsMap.get(normalizeEmail(entry.email));
                        const isSubscribed = sub ? sub.subscribed !== false : true;
                        return (
                          <li
                            key={entry.email}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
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
                            <span
                              className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${
                                isSubscribed
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {isSubscribed ? t.emailStatusSubscribed : t.emailStatusUnsubscribed}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Recent messages from approved accounts on this board */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                  <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.ownerInboxTitle} ({boardMessages.length})
                  </h4>
                  {boardMessages.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {t.ownerInboxEmpty}
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                      {boardMessages.map((msg) => {
                        const ts = msg.sentAt?.toMillis?.() ?? msg.sentAtMs;
                        return (
                          <li key={msg.senderUid} className="px-3.5 py-3 space-y-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {msg.subject}
                              </p>
                              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                {ts ? formatDateTimeCompact(ts, locale, hour12) : t.justNow}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {msg.senderName} ·{' '}
                              <a
                                href={`mailto:${encodeURIComponent(msg.senderEmail)}`}
                                className="font-mono underline hover:text-slate-900 dark:hover:text-slate-100"
                              >
                                {msg.senderEmail}
                              </a>{' '}
                              ·{' '}
                              {msg.deliveryStatus === 'sent'
                                ? t.ownerInboxDeliverySent
                                : t.ownerInboxDeliverySaved}
                            </p>
                            <p className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300">
                              {msg.body}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          </div>
        ) : tab === 'access' && isOwner ? (
          <div className="space-y-5 px-6 py-5">
            {/* Add Authorized Email */}
            <div>
              <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.authorizedEmailsTitle}
              </h3>
              <form onSubmit={handleAuthorizeEmail} className="mt-3 space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder={t.emailPlaceholder}
                    className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder={t.labelPlaceholder}
                    className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {authError ? (
                    <span className="text-xs text-rose-600 dark:text-rose-400">{authError}</span>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {t.isolationNote}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {t.addAuthorizedBtn}
                  </button>
                </div>
              </form>

              <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800">
                {authorizedEmails.length === 0 ? (
                  <p className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.noAuthorizedEmailsYet}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {authorizedEmails.map((entry) => (
                      <li key={entry.email} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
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
                          disabled={authBusy}
                          onClick={() => handleRevokeEmail(entry.email)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t.revokeBtn}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Pending Access Requests */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.pendingRequestsTitle} ({pendingRequests.length})
              </h3>
              {pendingRequests.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {t.noPendingRequests}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                  {pendingRequests.map((req) => (
                    <li key={req.uid} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {req.displayName}
                        </p>
                        <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {req.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={() => handleApprove(req)}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          {t.approveBtn}
                        </button>
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={() => handleDeny(req)}
                          className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {t.denyBtn}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
            {/* Shareable Link */}
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                <Link2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span>{t.shareLinkTitle}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.isolationNote}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label={t.shareUrlAria}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? t.copied : t.copy}
                </button>
              </div>
            </div>

            {/* Profile & Banner Images */}
            <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
              <div>
                <h3 className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {t.boardAppearanceTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.boardMediaHint}
                </p>
              </div>

              <input
                ref={bannerInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleMediaSelect('banner', e.target.files?.[0])}
              />
              <input
                ref={profileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleMediaSelect('profile', e.target.files?.[0])}
              />

              {/* Banner preview */}
              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.boardBannerLabel}
                </span>
                <div className="mt-1.5 relative aspect-[3/1] w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                  {bannerImageUrl ? (
                    <img
                      src={bannerImageUrl}
                      alt={t.boardBannerAlt(board.title)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-slate-300 dark:text-slate-700" />
                  )}
                </div>
                {isOwner && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={mediaBusySlot !== null || busy}
                      onClick={() => bannerInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {mediaBusySlot === 'banner'
                        ? t.working
                        : bannerImageUrl
                        ? t.changeImageBtn
                        : t.uploadBannerBtn}
                    </button>
                    {bannerImageUrl && (
                      <button
                        type="button"
                        disabled={mediaBusySlot !== null || busy}
                        onClick={() => void handleMediaRemove('banner')}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.removeImageBtn}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Profile preview */}
              <div className="flex items-center gap-3.5 pt-1">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                  {profileImageUrl ? (
                    <img
                      src={profileImageUrl}
                      alt={t.boardProfileAlt(board.title)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-slate-300 dark:text-slate-700" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t.boardProfileLabel}
                  </span>
                  {isOwner && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={mediaBusySlot !== null || busy}
                        onClick={() => profileInputRef.current?.click()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {mediaBusySlot === 'profile'
                          ? t.working
                          : profileImageUrl
                          ? t.changeImageBtn
                          : t.uploadProfileBtn}
                      </button>
                      {profileImageUrl && (
                        <button
                          type="button"
                          disabled={mediaBusySlot !== null || busy}
                          onClick={() => void handleMediaRemove('profile')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t.removeImageBtn}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {mediaError && (
                <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {mediaError}
                </p>
              )}
            </div>

            {/* Board Metadata */}
            <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-4">
              <div>
                <label htmlFor="board-title-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  {t.boardNameLabel}
                </label>
                <input
                  id="board-title-input"
                  type="text"
                  disabled={!isOwner}
                  maxLength={SCHEMA_LIMITS.BOARD_TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-950/60 disabled:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="board-start-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    {t.scheduleStartLabel}
                  </label>
                  <input
                    id="board-start-input"
                    type="datetime-local"
                    disabled={!isOwner}
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] disabled:bg-slate-50 dark:disabled:bg-slate-950/60 disabled:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="board-duration-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    {t.defaultWindowLabel}
                  </label>
                  <input
                    id="board-duration-input"
                    type="number"
                    min={1}
                    max={31}
                    disabled={!isOwner}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-950/60 disabled:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5">
                <div>
                  <label htmlFor="share-toggle" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    {t.allowRequestsLabel}
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.allowRequestsHelp}
                  </span>
                </div>
                <input
                  id="share-toggle"
                  type="checkbox"
                  disabled={!isOwner}
                  checked={shareEnabled}
                  onChange={(e) => setShareEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 cursor-pointer disabled:opacity-50"
                />
              </div>
            </div>

            {/* Members List */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h3 className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.collaboratorsTitle(members.length)}
              </h3>
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {members.map((m) => (
                  <li key={m.uid} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate block">
                        {m.displayName}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {m.role === 'owner' ? t.roleOwner : t.roleMember}
                      </span>
                    </div>
                    {isOwner && m.uid !== board.ownerId && (
                      <button
                        type="button"
                        onClick={() => onRemoveMember(m.uid)}
                        disabled={busy}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        {t.remove}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
              {isOwner ? (
                <button
                  type="button"
                  onClick={onRequestDeleteBoard}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.deleteBoard}
                </button>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t.ownerOnlyNote}
                </span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.close}
                </button>
                {isOwner && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? t.saving : t.save}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
