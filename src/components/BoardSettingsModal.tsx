import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, Trash2, UserMinus, X } from 'lucide-react';
import { SCHEMA_LIMITS, type Board, type BoardMember } from '../types/tracker';
import { toInputDateTimeValue } from '../utils/schedule';

interface BoardSettingsModalProps {
  open: boolean;
  board: Board;
  members: BoardMember[];
  currentUserId: string;
  busy: boolean;
  onClose: () => void;
  onSave: (updates: {
    title: string;
    startDateIso: string;
    durationDays: number;
    shareEnabled: boolean;
  }) => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onRequestDeleteBoard: () => void;
}

export const BoardSettingsModal: React.FC<BoardSettingsModalProps> = ({
  open,
  board,
  members,
  currentUserId,
  busy,
  onClose,
  onSave,
  onRemoveMember,
  onRequestDeleteBoard,
}) => {
  const [title, setTitle] = useState(board.title);
  const [startDateInput, setStartDateInput] = useState(toInputDateTimeValue(board.startDateIso));
  const [durationDays, setDurationDays] = useState(board.durationDays);
  const [shareEnabled, setShareEnabled] = useState(board.shareEnabled);
  const [copied, setCopied] = useState(false);

  const isOwner = board.ownerId === currentUserId;
  const shareUrl = `${window.location.origin}${window.location.pathname}?boardId=${encodeURIComponent(board.boardId)}`;

  useEffect(() => {
    if (!open) return;
    setTitle(board.title);
    setStartDateInput(toInputDateTimeValue(board.startDateIso));
    setDurationDays(board.durationDays);
    setShareEnabled(board.shareEnabled);
    setCopied(false);
  }, [open, board]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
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

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="board-settings-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="board-settings-title" className="text-base font-semibold text-slate-900">
            Board Settings & Sharing
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          {/* Shareable Link */}
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <Link2 className="h-4 w-4 text-slate-500" />
              <span>Shareable Board Link</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Anyone signed in with Google who has this link can collaborate in real time when link sharing is enabled.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Shareable board URL"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Board Metadata (Owner editable) */}
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <div>
              <label htmlFor="board-title-input" className="block text-sm font-medium text-slate-800">
                Board Name
              </label>
              <input
                id="board-title-input"
                type="text"
                disabled={!isOwner}
                maxLength={SCHEMA_LIMITS.BOARD_TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="board-start-input" className="block text-sm font-medium text-slate-800">
                  Schedule Start
                </label>
                <input
                  id="board-start-input"
                  type="datetime-local"
                  disabled={!isOwner}
                  value={startDateInput}
                  onChange={(e) => setStartDateInput(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div>
                <label htmlFor="board-duration-input" className="block text-sm font-medium text-slate-800">
                  Default Window (days)
                </label>
                <input
                  id="board-duration-input"
                  type="number"
                  min={1}
                  max={31}
                  disabled={!isOwner}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div>
                <label htmlFor="share-toggle" className="block text-sm font-medium text-slate-800">
                  Allow link sharing
                </label>
                <span className="text-xs text-slate-500">
                  Turn off to restrict this board to you and existing members.
                </span>
              </div>
              <input
                id="share-toggle"
                type="checkbox"
                disabled={!isOwner}
                checked={shareEnabled}
                onChange={(e) => setShareEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-slate-900 cursor-pointer disabled:opacity-50"
              />
            </div>
          </div>

          {/* Members List */}
          <div className="border-t border-slate-200 pt-4">
            <h3 className="text-sm font-medium text-slate-800">
              Collaborators ({members.length})
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {members.map((m) => (
                <li key={m.uid} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900 truncate block">{m.displayName}</span>
                    <span className="text-xs text-slate-500 capitalize">{m.role}</span>
                  </div>
                  {isOwner && m.uid !== board.ownerId && (
                    <button
                      type="button"
                      onClick={() => onRemoveMember(m.uid)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
            {isOwner ? (
              <button
                type="button"
                onClick={onRequestDeleteBoard}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Board
              </button>
            ) : (
              <span className="text-xs text-slate-500">Only the owner can edit board settings.</span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {isOwner && (
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
