import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import nodemailer from 'nodemailer';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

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

// In-memory rate-limit & unsubscribe caches supplementing Firestore state.
const ownerMessageLastSentByUid = new Map<string, number>();
const unsubscribedKeys = new Set<string>();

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

function buildNextEventEmailHtml(params: {
  boardTitle: string;
  seriesName: string;
  scheduledLabel: string;
  dayNumber: number;
  intervalHours: number;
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
    });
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

    const textBody =
      safeLang === 'es'
        ? `Rastreador de Eventos — Recordatorio del siguiente evento\n\nTablero: ${safeBoardTitle}\nEvento: ${safeSeriesName}\nHorario: ${safeScheduled} (Día ${safeDay} · Cada ${safeInterval}h)\n\nAbrir tablero: ${boardUrl}\n\nPara desuscribirte de estos recordatorios: ${unsubscribeUrl}`
        : `Rastreador de Eventos — Next event reminder\n\nBoard: ${safeBoardTitle}\nEvent: ${safeSeriesName}\nTime: ${safeScheduled} (Day ${safeDay} · Every ${safeInterval}h)\n\nOpen board: ${boardUrl}\n\nTo unsubscribe from these reminders: ${unsubscribeUrl}`;

    const htmlBody = buildNextEventEmailHtml({
      boardTitle: safeBoardTitle,
      seriesName: safeSeriesName,
      scheduledLabel: safeScheduled,
      dayNumber: safeDay,
      intervalHours: safeInterval,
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
  app.get('/api/email/unsubscribe', (req: Request, res: Response) => {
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

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rastreador de Eventos server listening on http://localhost:${PORT}`);
  });
}

void startServer();
