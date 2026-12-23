import type { User } from 'firebase/auth';

export interface PushStatusResponse {
  configured: boolean;
  publicKey: string | null;
  backgroundEnabled?: boolean;
}

export interface SendPushResponse {
  configured: boolean;
  sent: number;
  removed: number;
  failed: number;
  error?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function buildPushSubId(uid: string, endpoint: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${uid}:${endpoint}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `push_${uid.slice(0, 20)}_${hashHex}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function fetchPushStatus(user: User): Promise<PushStatusResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/push/status', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    return { configured: false, publicKey: null, backgroundEnabled: false };
  }
  return (await res.json()) as PushStatusResponse;
}

export async function getExistingBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribeBrowserPush(vapidPublicKey: string): Promise<{
  sub: PushSubscription;
  endpoint: string;
  p256dh: string;
  auth: string;
}> {
  if (!isWebPushSupported()) {
    throw new Error('Web Push is not supported in this browser.');
  }
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission denied.');
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }
  const json = sub.toJSON();
  const endpoint = json.endpoint || '';
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Browser returned incomplete push subscription keys.');
  }
  return { sub, endpoint, p256dh, auth };
}

export async function unsubscribeBrowserPush(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  const sub = await getExistingBrowserPushSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

export async function sendNextEventPush(
  user: User,
  payload: {
    boardId: string;
    title: string;
    body: string;
    subscription?: {
      subId?: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    };
  }
): Promise<SendPushResponse> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/push/send-next-event', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as SendPushResponse;
  return data;
}
