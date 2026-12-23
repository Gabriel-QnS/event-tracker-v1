import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import nodemailer from 'nodemailer';
import * as webpush from 'web-push';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const DEFAULT_OWNER_EMAIL = 'gabrielrengifo211@gmail.com';
const EMAIL_PATTERN = /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

// Load only projectId from firebase-applet-config.json for stateless ID token verification (zero IAM needed).
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err);
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);
const adminAuth = getAuth(adminApp);

// Secret for signing unsubscribe links (never hardcoded; fallback generated in memory per boot).
const UNSUBSCRIBE_SECRET =
  process.env.UNSUBSCRIBE_SECRET && process.env.UNSUBSCRIBE_SECRET.length >= 16
    ? process.env.UNSUBSCRIBE_SECRET
    : crypto.randomBytes(32).toString('hex');

// In-memory rate-limit, push dedupe & unsubscribe caches supplementing Firestore state.
const ownerMessageLastSentByUid = new Map<string, number>();
const unsubscribedKeys = new Set<string>();
const sentAutoPushes = new Set<string>();
let vapidInitialized = false;

const ALLOWED_PUSH_HOST_EXACT = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.googleapis.com',
];

function isAllowedPushEndpoint(raw: string): boolean {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 500) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^(\d+\.){3}\d+$/.test(host) || host.includes(':')) {
      return false;
    }
    if (ALLOWED_PUSH_HOST_EXACT.has(host)) return true;
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

function getVapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const rawSubject = process.env.VAPID_SUBJECT?.trim() || '';
  const subject =
    rawSubject && (rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://'))
      ? rawSubject
      : `mailto:${getOwnerEmail()}`;
  const configured = Boolean(publicKey.length >= 20 && privateKey.length >= 20);
  if (configured && !vapidInitialized) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidInitialized = true;
    } catch (err) {
      console.warn('Invalid VAPID configuration:', err instanceof Error ? err.message : err);
      return { publicKey: '', privateKey: '', subject, configured: false };
    }
  }
  return { publicKey, privateKey, subject, configured };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function sanitizeHeader(value: string, maxLen = 120): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveAppUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host || `localhost:${PORT}`;
  const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : 'http';
  return `${proto}://${hostHeader}`.replace(/\/+$/, '');
}

function getOwnerEmail(): string {
  const raw = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (raw && EMAIL_PATTERN.test(raw)) return raw;
  return DEFAULT_OWNER_EMAIL;
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || '';
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim() || '';
  const pass = process.env.SMTP_PASS || '';
  const from = process.env.SMTP_FROM?.trim() || user || '';
  const configured = Boolean(host && from && ((user && pass) || port === 25 || port === 1025));
  return { host, port, user, pass, from, configured };
}

function createTransporter() {
  const cfg = getSmtpConfig();
  if (!cfg.configured) return null;
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: cfg.user && cfg.pass ? { user: cfg.user, pass: cfg.pass } : undefined,
  });
}

interface UnsubPayload {
  b: string; // boardId
  e: string; // normalized email
  x: number; // exp unix ms
}

function signUnsubscribeToken(boardId: string, email: string): string {
  const payload: UnsubPayload = {
    b: boardId,
    e: normalizeEmail(email),
    x: Date.now() + 90 * 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', UNSUBSCRIBE_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyUnsubscribeToken(token: string): UnsubPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', UNSUBSCRIBE_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<UnsubPayload>;
    if (
      typeof parsed.b !== 'string' ||
      !SAFE_ID_PATTERN.test(parsed.b) ||
      typeof parsed.e !== 'string' ||
      !EMAIL_PATTERN.test(parsed.e) ||
      typeof parsed.x !== 'number' ||
      Date.now() > parsed.x
    ) {
      return null;
    }
    return { b: parsed.b, e: normalizeEmail(parsed.e), x: parsed.x };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  decodedUser?: DecodedIdToken;
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified Google email required.' });
      return;
    }
    req.decodedUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function formatLeadNotice(leadMinutes: number, lang: 'es' | 'en'): string {
  const safe = Math.max(0, Math.min(10080, Math.round(leadMinutes)));
  if (safe === 0) {
    return lang === 'en' ? 'Reminder sent at event time' : 'Recordatorio enviado al momento del evento';
  }
  if (safe % 1440 === 0) {
    const d = safe / 1440;
    return lang === 'en'
      ? `Reminder sent ${d} ${d === 1 ? 'day' : 'days'} before`
      : `Recordatorio enviado ${d} ${d === 1 ? 'día' : 'días'} antes`;
  }
  if (safe % 60 === 0) {
    const h = safe / 60;
    return lang === 'en'
      ? `Reminder sent ${h} ${h === 1 ? 'hour' : 'hours'} before`
      : `Recordatorio enviado ${h} ${h === 1 ? 'hora' : 'horas'} antes`;
  }
  return lang === 'en'
    ? `Reminder sent ${safe} min before`
    : `Recordatorio enviado ${safe} min antes`;
}

function buildNextEventEmailHtml(params: {
  boardTitle: string;
  seriesName: string;
  scheduledLabel: string;
  dayNumber: number;
  intervalHours: number;
  leadMinutes?: number;
  unsubscribeUrl: string;
  boardUrl: string;
  lang: 'es' | 'en';
}): string {
  const isEs = params.lang !== 'en';
  const title = isEs ? 'Recordatorio del siguiente evento' : 'Next event reminder';
  const intro = isEs
    ? 'Este es un recordatorio automático únicamente para tu próximo evento programado:'
    : 'This is a reminder strictly for your next upcoming scheduled event:';
  const dayLabel = isEs ? `Día ${params.dayNumber}` : `Day ${params.dayNumber}`;
  const everyLabel = isEs ? `Cada ${params.intervalHours}h` : `Every ${params.intervalHours}h`;
  const leadNotice =
    typeof params.leadMinutes === 'number'
      ? formatLeadNotice(params.leadMinutes, isEs ? 'es' : 'en')
      : '';
  const openBtn = isEs ? 'Abrir tablero' : 'Open board';
  const unsubText = isEs
    ? '¿No deseas recibir estos recordatorios por correo?'
    : 'Do not want to receive these email reminders?';
  const unsubBtn = isEs ? 'Desuscribirme de las notificaciones' : 'Unsubscribe from notifications';

  return `<!doctype html>
<html lang="${isEs ? 'es' : 'en'}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #e2e8f0;background:#0f172a;color:#f8fafc;">
      <p style="margin:0;font-size:12px;opacity:.75;">Rastreador de Eventos</p>
      <h1 style="margin:6px 0 0;font-size:18px;font-weight:600;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;color:#475569;line-height:1.5;">${escapeHtml(intro)}</p>
      <div style="padding:16px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
        <p style="margin:0;font-size:12px;color:#64748b;">${escapeHtml(params.boardTitle)}</p>
        <p style="margin:6px 0 0;font-size:17px;font-weight:600;color:#0f172a;">${escapeHtml(params.seriesName)}</p>
        <p style="margin:8px 0 0;font-size:14px;font-weight:500;color:#1e293b;">${escapeHtml(params.scheduledLabel)}</p>
        <p style="margin:4px 0 0;font-size:12px;color:#64748b;">${escapeHtml(dayLabel)} · ${escapeHtml(everyLabel)}</p>
        ${leadNotice ? `<p style="margin:8px 0 0;font-size:11px;color:#64748b;">${escapeHtml(leadNotice)}</p>` : ''}
      </div>
      <div style="margin-top:20px;">
        <a href="${escapeHtml(params.boardUrl)}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">${escapeHtml(openBtn)}</a>
      </div>
    </div>
    <div style="padding:16px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:12px;color:#64748b;line-height:1.5;">
      ${escapeHtml(unsubText)}
      <br />
      <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#be123c;font-weight:600;text-decoration:underline;">${escapeHtml(unsubBtn)}</a>
    </div>
  </div>
</body>
</html>`;
}

const FIRESTORE_DATABASE_ID = (() => {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { firestoreDatabaseId?: string };
      if (raw.firestoreDatabaseId) return raw.firestoreDatabaseId;
    }
  } catch {
    // ignore
  }
  return process.env.FIRESTORE_DATABASE_ID || '(default)';
})();

// Initialize Admin Firestore using Application Default Credentials and explicit database ID.
const adminDb =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, FIRESTORE_DATABASE_ID)
    : getFirestore(adminApp);

const BACKGROUND_INTERVAL_MINUTES = (() => {
  const raw = Number(process.env.EMAIL_CHECK_INTERVAL_MINUTES);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 60) return Math.round(raw);
  return 10;
})();
const BACKGROUND_INTERVAL_MS = BACKGROUND_INTERVAL_MINUTES * 60 * 1000;
const IAM_BACKOFF_MS = 15 * 60 * 1000;
const DEFAULT_EMAIL_LEAD_MINUTES = 60;

// In-memory deduplication and IAM readiness tracking for the background reminder sweep.
const sentAutoReminders = new Set<string>();
let backgroundSweepInFlight = false;
let backgroundIamReady = false;
let backgroundBackoffUntilMs = 0;
let loggedIamWarning = false;

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = err instanceof Error ? err.message : String(err);
  return code === 7 || code === 'permission-denied' || msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions');
}

function formatScheduledForEmail(ms: number, lang: 'es' | 'en'): string {
  const locale = lang === 'en' ? 'en-US' : 'es-ES';
  const tz = process.env.APP_TIMEZONE?.trim();
  try {
    return new Date(ms).toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      ...(tz ? { timeZone: tz } : {}),
    });
  } catch {
    return new Date(ms).toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'UTC',
    });
  }
}

function resolveBackgroundAppUrl(): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

async function runBackgroundReminderSweep(): Promise<void> {
  if (backgroundSweepInFlight) return;
  const cfg = getSmtpConfig();
  const vapidCfg = getVapidConfig();
  if (!cfg.configured && !vapidCfg.configured) return;

  const now = Date.now();
  if (now < backgroundBackoffUntilMs) return;

  backgroundSweepInFlight = true;
  try {
    const boardsSnap = await adminDb.collection('boards').limit(50).get();
    backgroundIamReady = true;
    loggedIamWarning = false;

    const transporter = cfg.configured ? createTransporter() : null;

    const appUrl = resolveBackgroundAppUrl();
    const lang: 'es' | 'en' = process.env.DEFAULT_EMAIL_LANG === 'en' ? 'en' : 'es';

    for (const boardDoc of boardsSnap.docs) {
      const boardData = boardDoc.data();
      const boardId = boardDoc.id;
      if (!SAFE_ID_PATTERN.test(boardId)) continue;

      const boardTitle = sanitizeHeader(
        typeof boardData.title === 'string' && boardData.title.trim()
          ? boardData.title
          : 'Rastreador de Eventos',
        80
      );
      const ownerId = typeof boardData.ownerId === 'string' && SAFE_ID_PATTERN.test(boardData.ownerId)
        ? boardData.ownerId
        : 'system';
      const rawLead = boardData.emailReminderLeadMinutes;
      const leadMinutes =
        typeof rawLead === 'number' && Number.isFinite(rawLead)
          ? Math.max(0, Math.min(10080, Math.round(rawLead)))
          : DEFAULT_EMAIL_LEAD_MINUTES;

      // Read only uncompleted occurrences (keeps Firestore read usage minimal)
      const occSnap = await adminDb
        .collection('boards')
        .doc(boardId)
        .collection('occurrences')
        .where('completed', '==', false)
        .limit(300)
        .get();

      if (occSnap.empty) continue;

      const upcoming = occSnap.docs
        .map((d) => d.data())
        .filter((o) => typeof o.scheduledMs === 'number' && o.scheduledMs >= now - BACKGROUND_INTERVAL_MS)
        .sort((a, b) => Number(a.scheduledMs) - Number(b.scheduledMs));

      if (upcoming.length === 0) continue;

      const nextOcc = upcoming[0];
      const occId = typeof nextOcc.occurrenceId === 'string' ? nextOcc.occurrenceId : '';
      const seriesId = typeof nextOcc.seriesId === 'string' ? nextOcc.seriesId : '';
      const scheduledMs = Number(nextOcc.scheduledMs);
      const dayNumber = Math.max(1, Math.min(31, Math.round(Number(nextOcc.dayNumber) || 1)));
      if (!occId || !seriesId || !SAFE_ID_PATTERN.test(seriesId)) continue;

      const triggerMs = scheduledMs - leadMinutes * 60_000;
      if (now < triggerMs || now > scheduledMs + BACKGROUND_INTERVAL_MS) continue;

      const dedupeKey = `${boardId}::${occId}::${leadMinutes}`;
      if (sentAutoReminders.has(dedupeKey)) continue;

      const [seriesSnap, authSnap, subsSnap] = await Promise.all([
        adminDb.collection('boards').doc(boardId).collection('series').doc(seriesId).get(),
        adminDb.collection('boards').doc(boardId).collection('authorizedEmails').limit(100).get(),
        adminDb.collection('boards').doc(boardId).collection('emailSubscriptions').limit(100).get(),
      ]);

      if (!seriesSnap.exists) {
        sentAutoReminders.add(dedupeKey);
        continue;
      }

      const seriesData = seriesSnap.data() ?? {};
      const seriesName = sanitizeHeader(
        typeof seriesData.name === 'string' && seriesData.name.trim() ? seriesData.name : 'Evento',
        60
      );
      const intervalHours = Math.max(1, Math.min(168, Number(seriesData.intervalHours) || 1));

      const subsMap = new Map<string, { subscribed: boolean; lastSentAtMs: number }>();
      for (const sDoc of subsSnap.docs) {
        const sData = sDoc.data();
        const email = normalizeEmail(typeof sData.email === 'string' ? sData.email : sDoc.id);
        if (!EMAIL_PATTERN.test(email)) continue;
        subsMap.set(email, {
          subscribed: sData.subscribed !== false,
          lastSentAtMs: typeof sData.lastSentAtMs === 'number' ? sData.lastSentAtMs : 0,
        });
      }

      const recipients = authSnap.docs
        .map((aDoc) => {
          const aData = aDoc.data();
          return normalizeEmail(typeof aData.email === 'string' ? aData.email : aDoc.id);
        })
        .filter((email) => {
          if (!EMAIL_PATTERN.test(email)) return false;
          if (unsubscribedKeys.has(`${boardId}::${email}`)) return false;
          const sub = subsMap.get(email);
          if (sub && !sub.subscribed) return false;
          // Cross-restart deduplication: do not resend if already sent since triggerMs
          if (sub && sub.lastSentAtMs >= triggerMs) return false;
          return true;
        });

      const scheduledLabel = formatScheduledForEmail(scheduledMs, lang);
      const boardUrl = `${appUrl}/?boardId=${encodeURIComponent(boardId)}`;

      // Dispatch native Web Push notifications if VAPID is configured
      if (vapidCfg.configured) {
        try {
          const pushSnap = await adminDb
            .collection('boards')
            .doc(boardId)
            .collection('pushSubscriptions')
            .limit(100)
            .get();
          const pushPayload = JSON.stringify({
            title: sanitizeHeader(`${boardTitle} — ${seriesName}`, 100),
            body: sanitizeHeader(
              lang === 'es'
                ? `${scheduledLabel} (Día ${dayNumber} · Cada ${intervalHours}h)`
                : `${scheduledLabel} (Day ${dayNumber} · Every ${intervalHours}h)`,
              200
            ),
            url: `/?boardId=${encodeURIComponent(boardId)}`,
            tag: `next-event-${boardId}-${occId}`,
          });
          for (const pDoc of pushSnap.docs) {
            const pData = pDoc.data();
            const subId = pDoc.id;
            const pushKey = `${boardId}::${occId}::${subId}`;
            if (sentAutoPushes.has(pushKey)) continue;
            const endpoint = typeof pData.endpoint === 'string' ? pData.endpoint : '';
            const p256dh = typeof pData.p256dh === 'string' ? pData.p256dh : '';
            const auth = typeof pData.auth === 'string' ? pData.auth : '';
            if (!isAllowedPushEndpoint(endpoint) || !p256dh || !auth) continue;
            try {
              await webpush.sendNotification(
                { endpoint, keys: { p256dh, auth } },
                pushPayload,
                { TTL: 3600 }
              );
              sentAutoPushes.add(pushKey);
            } catch (pushErr) {
              const statusCode = (pushErr as { statusCode?: number })?.statusCode;
              if (statusCode === 404 || statusCode === 410) {
                await pDoc.ref.delete().catch(() => undefined);
              }
            }
          }
        } catch (pushListErr) {
          console.warn(
            'Background push dispatch skipped:',
            pushListErr instanceof Error ? pushListErr.message : pushListErr
          );
        }
      }

      if (!transporter || recipients.length === 0) {
        if (!transporter) {
          // Only mark email dedupe when SMTP wasn't pending
          continue;
        }
        sentAutoReminders.add(dedupeKey);
        continue;
      }

      const delivered: string[] = [];

      for (const recipientEmail of recipients) {
        const token = signUnsubscribeToken(boardId, recipientEmail);
        const unsubscribeUrl = `${appUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
        const subject =
          lang === 'es'
            ? `Siguiente evento: ${seriesName} — ${scheduledLabel}`
            : `Next event: ${seriesName} — ${scheduledLabel}`;
        const leadLine = `\n${formatLeadNotice(leadMinutes, lang)}`;
        const textBody =
          lang === 'es'
            ? `Rastreador de Eventos — Recordatorio del siguiente evento\n\nTablero: ${boardTitle}\nEvento: ${seriesName}\nHorario: ${scheduledLabel} (Día ${dayNumber} · Cada ${intervalHours}h)${leadLine}\n\nAbrir tablero: ${boardUrl}\n\nPara desuscribirte de estos recordatorios: ${unsubscribeUrl}`
            : `Rastreador de Eventos — Next event reminder\n\nBoard: ${boardTitle}\nEvent: ${seriesName}\nTime: ${scheduledLabel} (Day ${dayNumber} · Every ${intervalHours}h)${leadLine}\n\nOpen board: ${boardUrl}\n\nTo unsubscribe from these reminders: ${unsubscribeUrl}`;
        const htmlBody = buildNextEventEmailHtml({
          boardTitle,
          seriesName,
          scheduledLabel,
          dayNumber,
          intervalHours,
          leadMinutes,
          unsubscribeUrl,
          boardUrl,
          lang,
        });

        try {
          await transporter.sendMail({
            from: sanitizeHeader(cfg.from, 160),
            to: recipientEmail,
            subject: sanitizeHeader(subject, 160),
            text: textBody,
            html: htmlBody,
            headers: {
              'List-Unsubscribe': `<${unsubscribeUrl}>`,
            },
          });
          delivered.push(recipientEmail);
        } catch (err) {
          console.error('Background email send failed:', err instanceof Error ? err.message : err);
        }
      }

      if (delivered.length > 0) {
        const batch = adminDb.batch();
        const sentAtMs = Date.now();
        for (const email of delivered) {
          const subRef = adminDb
            .collection('boards')
            .doc(boardId)
            .collection('emailSubscriptions')
            .doc(email);
          batch.set(
            subRef,
            {
              email,
              boardId,
              subscribed: true,
              lastSentAtMs: sentAtMs,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
        const logId = `log_${crypto.randomBytes(6).toString('hex')}`;
        const logRef = adminDb.collection('boards').doc(boardId).collection('logs').doc(logId);
        batch.set(logRef, {
          logId,
          boardId,
          action: 'email_reminder_sent',
          summary: `Sent automatic next-event reminder for "${seriesName}" to ${delivered.length} account(s).`.slice(0, 240),
          actorUid: ownerId,
          actorName: 'Sistema automático',
          createdAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();
      }

      sentAutoReminders.add(dedupeKey);
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      backgroundIamReady = false;
      backgroundBackoffUntilMs = Date.now() + IAM_BACKOFF_MS;
      if (!loggedIamWarning) {
        loggedIamWarning = true;
        console.warn(
          'Background reminder scheduler paused: Firestore IAM access denied. Grant roles/datastore.user to enable automatic server-side email reminders.'
        );
      }
    } else {
      console.error('Background reminder sweep error:', err instanceof Error ? err.message : err);
    }
  } finally {
    backgroundSweepInFlight = false;
  }
}

async function fetchFirestoreDocAsUser(
  docPath: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  if (!firebaseProjectId) return null;
  const encodedPath = docPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${encodedPath}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, unknown> };
    return json.fields ?? null;
  } catch {
    return null;
  }
}

function readFsString(fields: Record<string, unknown> | null, key: string): string | null {
  const entry = fields?.[key] as { stringValue?: unknown } | undefined;
  return typeof entry?.stringValue === 'string' ? entry.stringValue : null;
}

function readFsBool(fields: Record<string, unknown> | null, key: string): boolean | null {
  const entry = fields?.[key] as { booleanValue?: unknown } | undefined;
  return typeof entry?.booleanValue === 'boolean' ? entry.booleanValue : null;
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  // Check if SMTP delivery is configured (no secrets ever returned!)
  app.get('/api/email/status', requireFirebaseAuth, (_req: AuthedRequest, res: Response) => {
    const cfg = getSmtpConfig();
    res.json({
      configured: cfg.configured,
      ownerEmail: getOwnerEmail(),
      cooldownHours: 12,
      backgroundEnabled: cfg.configured && backgroundIamReady,
      intervalMinutes: BACKGROUND_INTERVAL_MINUTES,
    });
  });

  // Check if native Web Push (VAPID) is configured (only public key is returned)
  app.get('/api/push/status', requireFirebaseAuth, (_req: AuthedRequest, res: Response) => {
    const vapidCfg = getVapidConfig();
    res.json({
      configured: vapidCfg.configured,
      publicKey: vapidCfg.configured ? vapidCfg.publicKey : null,
      backgroundEnabled: vapidCfg.configured && backgroundIamReady,
    });
  });

  // Owner-verified test/manual Web Push notification for the next upcoming event
  app.post('/api/push/send-next-event', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const vapidCfg = getVapidConfig();
    if (!vapidCfg.configured) {
      res.status(200).json({ configured: false, sent: 0, removed: 0, failed: 0 });
      return;
    }

    const { boardId, title, body, subscription } = (req.body ?? {}) as {
      boardId?: unknown;
      title?: unknown;
      body?: unknown;
      subscription?: {
        subId?: unknown;
        endpoint?: unknown;
        p256dh?: unknown;
        auth?: unknown;
      };
    };

    if (typeof boardId !== 'string' || !SAFE_ID_PATTERN.test(boardId)) {
      res.status(400).json({ error: 'Invalid boardId.' });
      return;
    }
    if (typeof title !== 'string' || !title.trim() || typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Missing notification title or body.' });
      return;
    }

    const idToken = extractBearerToken(req);
    const callerUid = req.decodedUser?.uid || '';
    const boardFields = await fetchFirestoreDocAsUser(`boards/${boardId}`, idToken);
    if (!boardFields || readFsString(boardFields, 'ownerId') !== callerUid) {
      res.status(403).json({ error: 'Only the board owner can send push notifications.' });
      return;
    }

    const payload = JSON.stringify({
      title: sanitizeHeader(title, 100),
      body: sanitizeHeader(body, 220),
      url: `/?boardId=${encodeURIComponent(boardId)}`,
      tag: `manual-push-${boardId}`,
    });

    type TargetSub = { subId?: string; endpoint: string; p256dh: string; auth: string };
    const targets: TargetSub[] = [];

    if (subscription && typeof subscription === 'object') {
      const endpoint = typeof subscription.endpoint === 'string' ? subscription.endpoint : '';
      const p256dh = typeof subscription.p256dh === 'string' ? subscription.p256dh : '';
      const auth = typeof subscription.auth === 'string' ? subscription.auth : '';
      const subId = typeof subscription.subId === 'string' && SAFE_ID_PATTERN.test(subscription.subId)
        ? subscription.subId
        : undefined;
      if (!isAllowedPushEndpoint(endpoint) || !p256dh || !auth) {
        res.status(400).json({ error: 'Invalid push subscription endpoint or keys.' });
        return;
      }
      targets.push({ subId, endpoint, p256dh, auth });
    } else if (backgroundIamReady) {
      try {
        const snap = await adminDb
          .collection('boards')
          .doc(boardId)
          .collection('pushSubscriptions')
          .limit(100)
          .get();
        for (const d of snap.docs) {
          const data = d.data();
          const endpoint = typeof data.endpoint === 'string' ? data.endpoint : '';
          const p256dh = typeof data.p256dh === 'string' ? data.p256dh : '';
          const auth = typeof data.auth === 'string' ? data.auth : '';
          if (isAllowedPushEndpoint(endpoint) && p256dh && auth) {
            targets.push({ subId: d.id, endpoint, p256dh, auth });
          }
        }
      } catch (err) {
        console.warn('Could not read pushSubscriptions:', err instanceof Error ? err.message : err);
      }
    }

    let sent = 0;
    let removed = 0;
    let failed = 0;

    for (const target of targets) {
      try {
        await webpush.sendNotification(
          {
            endpoint: target.endpoint,
            keys: { p256dh: target.p256dh, auth: target.auth },
          },
          payload,
          { TTL: 3600 }
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          removed += 1;
          if (target.subId && backgroundIamReady) {
            await adminDb
              .collection('boards')
              .doc(boardId)
              .collection('pushSubscriptions')
              .doc(target.subId)
              .delete()
              .catch(() => undefined);
          }
        } else {
          failed += 1;
        }
      }
    }

    res.json({ configured: true, sent, removed, failed });
  });

  // Send a single next-event reminder email with an embedded one-click unsubscribe link
  app.post('/api/email/next-event', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const {
      boardId,
      boardTitle,
      recipientEmail,
      nextEvent,
      lang,
    } = (req.body ?? {}) as {
      boardId?: unknown;
      boardTitle?: unknown;
      recipientEmail?: unknown;
      nextEvent?: {
        seriesName?: unknown;
        scheduledLabel?: unknown;
        dayNumber?: unknown;
        intervalHours?: unknown;
        leadMinutes?: unknown;
      };
      lang?: unknown;
    };

    if (typeof boardId !== 'string' || !SAFE_ID_PATTERN.test(boardId)) {
      res.status(400).json({ error: 'Invalid boardId.' });
      return;
    }
    if (typeof recipientEmail !== 'string' || !EMAIL_PATTERN.test(normalizeEmail(recipientEmail))) {
      res.status(400).json({ error: 'Invalid recipientEmail.' });
      return;
    }
    if (
      !nextEvent ||
      typeof nextEvent.seriesName !== 'string' ||
      !nextEvent.seriesName.trim() ||
      typeof nextEvent.scheduledLabel !== 'string' ||
      !nextEvent.scheduledLabel.trim()
    ) {
      res.status(400).json({ error: 'Missing nextEvent details.' });
      return;
    }

    const idToken = extractBearerToken(req);
    const cleanRecipient = normalizeEmail(recipientEmail);
    const callerUid = req.decodedUser?.uid || '';

    // Verify caller owns this board and recipient is explicitly authorized (enforced via Firestore rules)
    const boardFields = await fetchFirestoreDocAsUser(`boards/${boardId}`, idToken);
    if (!boardFields || readFsString(boardFields, 'ownerId') !== callerUid) {
      res.status(403).json({ error: 'Only the board owner can send reminder emails.' });
      return;
    }
    const authFields = await fetchFirestoreDocAsUser(
      `boards/${boardId}/authorizedEmails/${cleanRecipient}`,
      idToken
    );
    if (!authFields) {
      res.status(403).json({ error: 'Recipient is not authorized on this board.' });
      return;
    }
    const subFields = await fetchFirestoreDocAsUser(
      `boards/${boardId}/emailSubscriptions/${cleanRecipient}`,
      idToken
    );
    const fsSubscribed = readFsBool(subFields, 'subscribed');

    const key = `${boardId}::${cleanRecipient}`;
    if (unsubscribedKeys.has(key) || fsSubscribed === false) {
      res.json({ delivered: false, skipped: true, reason: 'unsubscribed', configured: getSmtpConfig().configured });
      return;
    }

    const safeBoardTitle = sanitizeHeader(typeof boardTitle === 'string' ? boardTitle : 'Rastreador de Eventos', 80);
    const safeSeriesName = sanitizeHeader(nextEvent.seriesName, 60);
    const safeScheduled = sanitizeHeader(nextEvent.scheduledLabel, 80);
    const safeDay = Math.max(1, Math.min(31, Math.round(Number(nextEvent.dayNumber) || 1)));
    const safeInterval = Math.max(1, Math.min(168, Number(nextEvent.intervalHours) || 1));
    const safeLeadMinutes =
      typeof nextEvent.leadMinutes === 'number' && Number.isFinite(nextEvent.leadMinutes)
        ? Math.max(0, Math.min(10080, Math.round(nextEvent.leadMinutes)))
        : undefined;
    const safeLang = lang === 'en' ? 'en' : 'es';

    const appUrl = resolveAppUrl(req);
    const token = signUnsubscribeToken(boardId, cleanRecipient);
    const unsubscribeUrl = `${appUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
    const boardUrl = `${appUrl}/?boardId=${encodeURIComponent(boardId)}`;

    const cfg = getSmtpConfig();
    if (!cfg.configured) {
      res.json({
        delivered: false,
        configured: false,
        skipped: false,
      });
      return;
    }

    const transporter = createTransporter();
    if (!transporter) {
      res.json({ delivered: false, configured: false, skipped: false });
      return;
    }

    const subject =
      safeLang === 'es'
        ? `Siguiente evento: ${safeSeriesName} — ${safeScheduled}`
        : `Next event: ${safeSeriesName} — ${safeScheduled}`;

    const leadLine =
      typeof safeLeadMinutes === 'number'
        ? `\n${formatLeadNotice(safeLeadMinutes, safeLang)}`
        : '';

    const textBody =
      safeLang === 'es'
        ? `Rastreador de Eventos — Recordatorio del siguiente evento\n\nTablero: ${safeBoardTitle}\nEvento: ${safeSeriesName}\nHorario: ${safeScheduled} (Día ${safeDay} · Cada ${safeInterval}h)${leadLine}\n\nAbrir tablero: ${boardUrl}\n\nPara desuscribirte de estos recordatorios: ${unsubscribeUrl}`
        : `Rastreador de Eventos — Next event reminder\n\nBoard: ${safeBoardTitle}\nEvent: ${safeSeriesName}\nTime: ${safeScheduled} (Day ${safeDay} · Every ${safeInterval}h)${leadLine}\n\nOpen board: ${boardUrl}\n\nTo unsubscribe from these reminders: ${unsubscribeUrl}`;

    const htmlBody = buildNextEventEmailHtml({
      boardTitle: safeBoardTitle,
      seriesName: safeSeriesName,
      scheduledLabel: safeScheduled,
      dayNumber: safeDay,
      intervalHours: safeInterval,
      leadMinutes: safeLeadMinutes,
      unsubscribeUrl,
      boardUrl,
      lang: safeLang,
    });

    try {
      await transporter.sendMail({
        from: sanitizeHeader(cfg.from, 160),
        to: cleanRecipient,
        subject: sanitizeHeader(subject, 160),
        text: textBody,
        html: htmlBody,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
        },
      });
      res.json({ delivered: true, configured: true, skipped: false });
    } catch (err) {
      console.error('Failed to send reminder email:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Email delivery failed.', delivered: false, configured: true });
    }
  });

  // One-click unsubscribe link embedded inside every reminder email
  app.get('/api/email/unsubscribe', async (req: Request, res: Response) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
    const verified = verifyUnsubscribeToken(rawToken);

    if (!verified) {
      res
        .status(400)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(`<!doctype html><html lang="es"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Enlace no válido</title></head><body style="margin:0;padding:40px 20px;background:#020617;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;"><div style="max-width:460px;margin:0 auto;padding:28px;border:1px solid #1e293b;border-radius:12px;background:#0f172a;"><h1 style="margin:0 0 12px;font-size:20px;">Enlace no válido o vencido</h1><p style="margin:0;font-size:14px;color:#94a3b8;line-height:1.5;">Este enlace de desuscripción ya no es válido. Inicia sesión en Rastreador de Eventos para actualizar tus preferencias de correo.</p></div></body></html>`);
      return;
    }

    unsubscribedKeys.add(`${verified.b}::${verified.e}`);
    // Best-effort persistence directly to Firestore when IAM access is granted
    try {
      await adminDb
        .collection('boards')
        .doc(verified.b)
        .collection('emailSubscriptions')
        .doc(verified.e)
        .set(
          {
            email: verified.e,
            boardId: verified.b,
            subscribed: false,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    } catch {
      // Fallback remains in unsubscribedKeys cache and syncs on next signed-in visit
    }
    const appUrl = resolveAppUrl(req);
    const returnUrl = `${appUrl}/?boardId=${encodeURIComponent(verified.b)}&emailUnsub=1`;

    res
      .status(200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html><html lang="es"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Desuscripción confirmada</title></head><body style="margin:0;padding:40px 20px;background:#020617;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;"><div style="max-width:460px;margin:0 auto;padding:28px;border:1px solid #1e293b;border-radius:12px;background:#0f172a;"><h1 style="margin:0 0 12px;font-size:20px;">Te has desuscrito correctamente</h1><p style="margin:0 0 20px;font-size:14px;color:#94a3b8;line-height:1.5;">Ya no recibirás recordatorios por correo electrónico para este tablero en <strong style="color:#f8fafc;">${escapeHtml(verified.e)}</strong>.</p><a href="${escapeHtml(returnUrl)}" style="display:inline-block;padding:10px 18px;background:#f8fafc;color:#0f172a;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Volver a Rastreador de Eventos</a></div></body></html>`);
  });

  // Check if a board/email was unsubscribed via email link (so app syncs preference to Firestore on open)
  app.post('/api/email/check-unsub', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const { boardId } = (req.body ?? {}) as { boardId?: unknown };
    const email = normalizeEmail(req.decodedUser?.email || '');
    if (typeof boardId !== 'string' || !SAFE_ID_PATTERN.test(boardId) || !email) {
      res.status(400).json({ error: 'Invalid boardId.' });
      return;
    }
    res.json({ unsubscribed: unsubscribedKeys.has(`${boardId}::${email}`) });
  });

  // Re-subscribe clears the server-side unsubscribe cache for the authenticated user
  app.post('/api/email/resubscribe', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const { boardId } = (req.body ?? {}) as { boardId?: unknown };
    const email = normalizeEmail(req.decodedUser?.email || '');
    if (typeof boardId !== 'string' || !SAFE_ID_PATTERN.test(boardId) || !email) {
      res.status(400).json({ error: 'Invalid boardId.' });
      return;
    }
    unsubscribedKeys.delete(`${boardId}::${email}`);
    res.json({ subscribed: true });
  });

  // Simple messaging from approved/subscribed accounts to the primary owner (1 message every 12h)
  app.post('/api/email/contact-owner', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const senderUid = req.decodedUser?.uid || '';
    const senderEmail = normalizeEmail(req.decodedUser?.email || '');
    const senderName = sanitizeHeader(
      req.decodedUser?.name || senderEmail.split('@')[0] || 'Usuario',
      80
    );

    const now = Date.now();
    const lastSent = ownerMessageLastSentByUid.get(senderUid) ?? 0;
    if (lastSent > 0 && now - lastSent < TWELVE_HOURS_MS) {
      const nextAllowedAtMs = lastSent + TWELVE_HOURS_MS;
      res.status(429).json({
        error: 'Rate limit exceeded: 1 message every 12 hours.',
        nextAllowedAtMs,
        retryAfterMs: nextAllowedAtMs - now,
      });
      return;
    }

    const { boardId, boardTitle, subject, message } = (req.body ?? {}) as {
      boardId?: unknown;
      boardTitle?: unknown;
      subject?: unknown;
      message?: unknown;
    };

    if (typeof boardId !== 'string' || !SAFE_ID_PATTERN.test(boardId)) {
      res.status(400).json({ error: 'Invalid boardId.' });
      return;
    }
    if (typeof subject !== 'string' || subject.trim().length < 1 || subject.trim().length > 100) {
      res.status(400).json({ error: 'Subject must be between 1 and 100 characters.' });
      return;
    }
    if (typeof message !== 'string' || message.trim().length < 1 || message.trim().length > 1000) {
      res.status(400).json({ error: 'Message must be between 1 and 1000 characters.' });
      return;
    }

    const idToken = extractBearerToken(req);
    const senderAuthFields = await fetchFirestoreDocAsUser(
      `boards/${boardId}/authorizedEmails/${senderEmail}`,
      idToken
    );
    if (!senderAuthFields) {
      res.status(403).json({ error: 'Only approved accounts on this board can message the owner.' });
      return;
    }

    // Check Firestore-persisted last message timestamp so cooldown survives server restarts
    const prevMsgFields = await fetchFirestoreDocAsUser(
      `boards/${boardId}/ownerMessages/${senderUid}`,
      idToken
    );
    const fsSentAtRaw = (prevMsgFields?.sentAt as { timestampValue?: unknown } | undefined)?.timestampValue;
    const fsSentAtMs = typeof fsSentAtRaw === 'string' ? Date.parse(fsSentAtRaw) : 0;
    const effectiveLastSent = Math.max(
      ownerMessageLastSentByUid.get(senderUid) ?? 0,
      Number.isFinite(fsSentAtMs) ? fsSentAtMs : 0
    );
    if (effectiveLastSent > 0 && now - effectiveLastSent < TWELVE_HOURS_MS) {
      const nextAllowedAtMs = effectiveLastSent + TWELVE_HOURS_MS;
      res.status(429).json({
        error: 'Rate limit exceeded: 1 message every 12 hours.',
        nextAllowedAtMs,
        retryAfterMs: nextAllowedAtMs - now,
      });
      return;
    }

    const cleanSubject = sanitizeHeader(subject, 100);
    const cleanBoardTitle = sanitizeHeader(typeof boardTitle === 'string' ? boardTitle : boardId, 80);
    const cleanMessage = message.trim().slice(0, 1000);
    const ownerEmail = getOwnerEmail();
    const appUrl = resolveAppUrl(req);
    const cfg = getSmtpConfig();

    const nextAllowedAtMs = now + TWELVE_HOURS_MS;

    if (!cfg.configured) {
      ownerMessageLastSentByUid.set(senderUid, now);
      res.json({
        delivered: false,
        configured: false,
        nextAllowedAtMs,
      });
      return;
    }

    const transporter = createTransporter();
    if (!transporter) {
      ownerMessageLastSentByUid.set(senderUid, now);
      res.json({ delivered: false, configured: false, nextAllowedAtMs });
      return;
    }

    const safeHtmlMsg = escapeHtml(cleanMessage).replace(/\n/g, '<br />');
    const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="padding:18px 24px;background:#0f172a;color:#f8fafc;">
      <p style="margin:0;font-size:12px;opacity:.75;">Rastreador de Eventos · Mensaje de usuario</p>
      <h1 style="margin:6px 0 0;font-size:17px;font-weight:600;">${escapeHtml(cleanSubject)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 12px;font-size:13px;color:#475569;">
        <strong>De:</strong> ${escapeHtml(senderName)} (${escapeHtml(senderEmail)})<br />
        <strong>Tablero:</strong> ${escapeHtml(cleanBoardTitle)}
      </p>
      <div style="padding:14px 16px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;font-size:14px;line-height:1.6;color:#0f172a;">
        ${safeHtmlMsg}
      </div>
      <div style="margin-top:18px;">
        <a href="${escapeHtml(`${appUrl}/?boardId=${encodeURIComponent(boardId)}`)}" style="display:inline-block;padding:9px 16px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:12px;font-weight:600;">Abrir tablero</a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await transporter.sendMail({
        from: sanitizeHeader(cfg.from, 160),
        to: ownerEmail,
        replyTo: senderEmail,
        subject: sanitizeHeader(`[Rastreador de Eventos] ${cleanSubject}`, 160),
        text: `Mensaje de ${senderName} (${senderEmail})\nTablero: ${cleanBoardTitle}\n\n${cleanMessage}\n\nAbrir tablero: ${appUrl}/?boardId=${encodeURIComponent(boardId)}`,
        html,
      });
      ownerMessageLastSentByUid.set(senderUid, now);
      res.json({
        delivered: true,
        configured: true,
        nextAllowedAtMs,
      });
    } catch (err) {
      console.error('Failed to deliver owner message email:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Email delivery failed.', delivered: false, configured: true });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-hmr-client-connect',
              enforce: 'post',
              transform(code: string, id: string) {
                const cleanId = id.split('?')[0].replace(/\\/g, '/');
                if (cleanId.endsWith('vite/dist/client/client.mjs')) {
                  return {
                    code: code
                      .replace(
                        'transport.connect(createHMRHandler(handleMessage));',
                        '/* HMR disabled: skip WebSocket connection */'
                      )
                      .replace(
                        'else throw new SendBeforeConnectError("send was called before connect");',
                        'else return;'
                      ),
                    map: null,
                  };
                }
                return null;
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        ...(hmrDisabled ? { hmr: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Rastreador de Eventos server listening on http://localhost:${PORT}`);
    // Start low-frequency server-side reminder scheduler (no browser tab required once IAM is granted).
    const initialTimer = setTimeout(() => {
      void runBackgroundReminderSweep();
    }, 15_000);
    initialTimer.unref();
    const intervalTimer = setInterval(() => {
      void runBackgroundReminderSweep();
    }, BACKGROUND_INTERVAL_MS);
    intervalTimer.unref();
  });
}

void startServer();
