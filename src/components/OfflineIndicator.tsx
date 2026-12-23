import React from 'react';
import { CloudUpload, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePreferences } from '../lib/preferences';

interface OfflineIndicatorProps {
  pendingCount?: number;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ pendingCount = 0 }) => {
  const isOnline = useOnlineStatus();
  const { t } = usePreferences();

  if (isOnline && pendingCount === 0) {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="no-print fixed bottom-16 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-300/60 dark:border-amber-700/60 bg-amber-500 px-3 py-2 text-xs font-medium text-slate-950 shadow-lg md:bottom-[4.25rem]"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        <span>
          {pendingCount > 0 ? t.pwaOfflineQueued(pendingCount) : t.pwaOfflineBanner}
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-16 left-4 z-40 flex items-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-lg md:bottom-[4.25rem]"
    >
      <CloudUpload className="h-3.5 w-3.5 shrink-0 animate-pulse" />
      <span>{t.pwaSyncingChanges(pendingCount)}</span>
    </div>
  );
};
