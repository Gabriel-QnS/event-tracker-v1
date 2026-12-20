import React from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  History,
  BarChart3,
  ShieldCheck,
  Moon,
  Sun,
} from 'lucide-react';
import { usePreferences } from '../lib/preferences';
import { formatTimeShort } from '../utils/schedule';

interface AuthGateProps {
  pendingBoardId: string | null;
  signingIn: boolean;
  errorMessage: string | null;
  onSignIn: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  pendingBoardId,
  signingIn,
  errorMessage,
  onSignIn,
}) => {
  const { lang, setLang, locale, theme, toggleTheme, timeFormat, hour12, setTimeFormat, t } =
    usePreferences();

  const eventALabel = lang === 'es' ? 'Evento A' : 'Event A';
  const eventBLabel = lang === 'es' ? 'Evento B' : 'Event B';
  const t00 = formatTimeShort(new Date(2026, 11, 19, 0, 0), locale, hour12);
  const t06 = formatTimeShort(new Date(2026, 11, 19, 6, 0), locale, hour12);
  const t08 = formatTimeShort(new Date(2026, 11, 19, 8, 0), locale, hour12);
  const previewDays = [
    {
      day: `${t.day} 1`,
      date: lang === 'es' ? 'sáb, 19 dic' : 'Sat, Dec 19',
      slots: [
        { time: t00, label: eventALabel, color: '#2563eb', done: true },
        { time: t00, label: eventBLabel, color: '#0d9488', done: true },
        { time: t06, label: eventBLabel, color: '#0d9488', done: true },
        { time: t08, label: eventALabel, color: '#2563eb', done: false },
      ],
    },
    {
      day: `${t.day} 2`,
      date: lang === 'es' ? 'dom, 20 dic' : 'Sun, Dec 20',
      slots: [
        { time: t00, label: eventALabel, color: '#2563eb', done: false },
        { time: t00, label: eventBLabel, color: '#0d9488', done: false },
        { time: t06, label: eventBLabel, color: '#0d9488', done: false },
        { time: t08, label: eventALabel, color: '#2563eb', done: false },
      ],
    },
    {
      day: `${t.day} 3`,
      date: lang === 'es' ? 'lun, 21 dic' : 'Mon, Dec 21',
      slots: [
        { time: t00, label: eventALabel, color: '#2563eb', done: false },
        { time: t00, label: eventBLabel, color: '#0d9488', done: false },
        { time: t06, label: eventBLabel, color: '#0d9488', done: false },
        { time: t08, label: eventALabel, color: '#2563eb', done: false },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col transition-colors duration-200">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {t.appName}
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
            <span className="whitespace-nowrap shrink-0">{t.navGrid}</span>
            <span className="whitespace-nowrap shrink-0">{t.navReminders}</span>
            <span className="whitespace-nowrap shrink-0">{t.navActivity}</span>
            <span className="whitespace-nowrap shrink-0">{t.navAnalytics}</span>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100"
          >
            {signingIn ? t.signingIn : t.signInGoogle}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-10 lg:py-14">
        <div className="mb-8 flex items-center justify-end gap-2">
          <div
            role="group"
            aria-label={t.languageLabel}
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5"
          >
            <button
              type="button"
              onClick={() => setLang('es')}
              className={`h-8 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`h-8 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lang === 'en'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              EN
            </button>
          </div>
          <div
            role="group"
            aria-label={t.timeFormatLabel}
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 tabular-nums"
          >
            <button
              type="button"
              onClick={() => setTimeFormat('12h')}
              aria-pressed={timeFormat === '12h'}
              className={`h-8 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`h-8 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timeFormat === '24h'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.timeFormat24h}
            </button>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? t.switchToLight : t.switchToDark}
            aria-label={theme === 'dark' ? t.switchToLight : t.switchToDark}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === 'dark' ? t.themeLight : t.themeDark}</span>
          </button>
        </div>

        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            {pendingBoardId && (
              <p className="mb-3 text-sm font-medium text-blue-700 dark:text-blue-400">
                {t.sharedInviteReady}
              </p>
            )}
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl [text-wrap:balance]">
              {t.heroTitle}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-prose">
              {t.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex h-11 items-center justify-center gap-3 rounded-lg bg-slate-900 dark:bg-slate-100 px-5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-slate-100"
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
                {signingIn ? t.openingGoogle : t.continueGoogle}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t.authRequired}
              </span>
            </div>

            {errorMessage && (
              <p className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
                {errorMessage}
              </p>
            )}

            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {t.isolationNote}{' '}
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="font-medium text-slate-700 dark:text-slate-300 underline hover:no-underline cursor-pointer"
              >
                {t.adminLoginLink}
              </button>
            </p>

            <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-slate-200 dark:border-slate-800 pt-6 text-sm text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{t.featureGrid}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{t.featureAlerts}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <History className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{t.featureAudit}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <BarChart3 className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{t.featureAnalytics}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.sampleGridTitle}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{lang === 'es' ? '19 dic – 25 dic 2026' : 'Dec 19 – Dec 25, 2026'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{eventALabel} (8h)</span>
                  <span aria-hidden="true">·</span>
                  <span>{eventBLabel} (6h)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 dark:divide-slate-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {previewDays.map((col) => (
                  <div key={col.day} className="p-4">
                    <div className="mb-3 flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {col.day}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {col.date}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {col.slots.map((slot, idx) => (
                        <div
                          key={idx}
                          className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 ${
                            slot.done
                              ? 'border-slate-100 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-500'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              slot.done
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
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
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {slot.time}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-5 py-2.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>{t.sampleRemaining}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span>{t.sampleLeftA}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t.sampleLeftB}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
