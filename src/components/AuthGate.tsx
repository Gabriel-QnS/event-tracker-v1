import React from 'react';
import { Bell, CalendarDays, Check, History, BarChart3, ShieldCheck } from 'lucide-react';

interface AuthGateProps {
  pendingBoardId: string | null;
  signingIn: boolean;
  errorMessage: string | null;
  onSignIn: () => void;
}

const PREVIEW_DAYS = [
  {
    day: 'Day 1',
    date: 'Sat, Dec 19',
    slots: [
      { time: '12:00 AM', label: 'Event A', color: '#2563eb', done: true },
      { time: '12:00 AM', label: 'Event B', color: '#0d9488', done: true },
      { time: '6:00 AM', label: 'Event B', color: '#0d9488', done: true },
      { time: '8:00 AM', label: 'Event A', color: '#2563eb', done: false },
    ],
  },
  {
    day: 'Day 2',
    date: 'Sun, Dec 20',
    slots: [
      { time: '12:00 AM', label: 'Event A', color: '#2563eb', done: false },
      { time: '12:00 AM', label: 'Event B', color: '#0d9488', done: false },
      { time: '6:00 AM', label: 'Event B', color: '#0d9488', done: false },
      { time: '8:00 AM', label: 'Event A', color: '#2563eb', done: false },
    ],
  },
  {
    day: 'Day 3',
    date: 'Mon, Dec 21',
    slots: [
      { time: '12:00 AM', label: 'Event A', color: '#2563eb', done: false },
      { time: '12:00 AM', label: 'Event B', color: '#0d9488', done: false },
      { time: '6:00 AM', label: 'Event B', color: '#0d9488', done: false },
      { time: '8:00 AM', label: 'Event A', color: '#2563eb', done: false },
    ],
  },
];

export const AuthGate: React.FC<AuthGateProps> = ({
  pendingBoardId,
  signingIn,
  errorMessage,
  onSignIn,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CadenceGrid
          </span>
          <nav className="hidden sm:flex items-center gap-6 text-sm text-slate-600">
            <span className="whitespace-nowrap shrink-0">Calendar Grid</span>
            <span className="whitespace-nowrap shrink-0">Reminders</span>
            <span className="whitespace-nowrap shrink-0">Activity Log</span>
            <span className="whitespace-nowrap shrink-0">Analytics</span>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-12 lg:py-16">
        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            {pendingBoardId && (
              <p className="mb-3 text-sm font-medium text-blue-700">
                Shared board invitation ready
              </p>
            )}
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
              Sequential event tracking synced in real time
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 max-w-prose">
              Coordinate repeating 6-hour, 8-hour, or custom schedules across a clean
              multi-day grid. Sign in with Google to view, check off, and share boards
              with your family or team.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex h-11 items-center justify-center gap-3 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>
              <span className="text-xs text-slate-500">
                Required before accessing schedules
              </span>
            </div>

            {errorMessage && (
              <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {errorMessage}
              </p>
            )}

            <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-slate-200 pt-6 text-sm text-slate-600">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="h-4 w-4 text-slate-500 shrink-0" />
                <span>7-day default grid</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-slate-500 shrink-0" />
                <span>Alerts & .ics export</span>
              </div>
              <div className="flex items-center gap-2.5">
                <History className="h-4 w-4 text-slate-500 shrink-0" />
                <span>Immutable audit trail</span>
              </div>
              <div className="flex items-center gap-2.5">
                <BarChart3 className="h-4 w-4 text-slate-500 shrink-0" />
                <span>Streaks & CSV report</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <div className="text-sm font-medium text-slate-900">
                  Sample 7-Day Grid
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>Dec 19 – Dec 25, 2026</span>
                  <span aria-hidden="true">·</span>
                  <span>Event A (8h)</span>
                  <span aria-hidden="true">·</span>
                  <span>Event B (6h)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {PREVIEW_DAYS.map((col) => (
                  <div key={col.day} className="p-4">
                    <div className="mb-3 flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-slate-900">{col.day}</span>
                      <span className="text-xs text-slate-500">{col.date}</span>
                    </div>
                    <div className="space-y-2">
                      {col.slots.map((slot, idx) => (
                        <div
                          key={idx}
                          className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 ${
                            slot.done
                              ? 'border-slate-100 bg-slate-50 text-slate-500'
                              : 'border-slate-200 bg-white text-slate-900'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              slot.done
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {slot.done && <Check className="h-3 w-3" strokeWidth={2.5} />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: slot.color }}
                              />
                              <span
                                className={`truncate text-xs font-medium ${
                                  slot.done ? 'line-through' : ''
                                }`}
                              >
                                {slot.label}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {slot.time}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-600 tabular-nums">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                  <span>46 remaining overall</span>
                </div>
                <div className="flex items-center gap-2">
                  <span>Event A: 20 left</span>
                  <span aria-hidden="true">·</span>
                  <span>Event B: 26 left</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
