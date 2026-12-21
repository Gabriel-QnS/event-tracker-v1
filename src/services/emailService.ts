import type { User } from 'firebase/auth';

export interface EmailStatusResponse {
  configured: boolean;
  ownerEmail: string;
  cooldownHours: number;
  backgroundEnabled?: boolean;
  intervalMinutes?: number;
}

export interface NextEventEmailPayload {
  boardId: string;
  boardTitle: string;
  recipientEmail: string;
  nextEvent: {
    seriesName: string;
    scheduledLabel: string;
    dayNumber: number;
    intervalHours: number;
    leadMinutes?: number;
  };
  lang: 'es' | 'en';
}

export interface NextEventEmailResponse {
  delivered: boolean;
  configured: boolean;
  skipped: boolean;
  reason?: string;
}

export interface ContactOwnerResponse {
  delivered: boolean;
  configured: boolean;
  nextAllowedAtMs: number;
  retryAfterMs?: number;
  error?: string;
}

async function authHeaders(user: User): Promise<Record<string, string>> {
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchEmailStatus(user: User): Promise<EmailStatusResponse> {
  const res = await fetch('/api/email/status', {
    method: 'GET',
    headers: await authHeaders(user),
  });
  if (!res.ok) {
    return { configured: false, ownerEmail: 'gabrielrengifo211@gmail.com', cooldownHours: 12 };
  }
  return (await res.json()) as EmailStatusResponse;
}

export async function sendNextEventReminderEmail(
  user: User,
  payload: NextEventEmailPayload
): Promise<NextEventEmailResponse> {
  const res = await fetch('/api/email/next-event', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Failed to send reminder email.');
  }
  return (await res.json()) as NextEventEmailResponse;
}

export async function checkEmailUnsubscribedOnServer(
  user: User,
  boardId: string
): Promise<boolean> {
  try {
    const res = await fetch('/api/email/check-unsub', {
      method: 'POST',
      headers: await authHeaders(user),
      body: JSON.stringify({ boardId }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { unsubscribed?: boolean };
    return Boolean(data.unsubscribed);
  } catch {
    return false;
  }
}

export async function resubscribeOnServer(user: User, boardId: string): Promise<void> {
  try {
    await fetch('/api/email/resubscribe', {
      method: 'POST',
      headers: await authHeaders(user),
      body: JSON.stringify({ boardId }),
    });
  } catch {
    // Non-fatal; Firestore remains source of truth on next check
  }
}

export async function sendContactOwnerEmail(
  user: User,
  payload: {
    boardId: string;
    boardTitle: string;
    subject: string;
    message: string;
  }
): Promise<{ status: number; data: ContactOwnerResponse }> {
  const res = await fetch('/api/email/contact-owner', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as ContactOwnerResponse;
  return { status: res.status, data };
}
