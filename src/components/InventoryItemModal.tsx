import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload, X } from 'lucide-react';
import {
  computeInventoryMissing,
  SCHEMA_LIMITS,
  type InventoryItem,
  type InventoryItemFormInput,
} from '../types/tracker';
import {
  compressImageFile,
  ImageUploadError,
  ITEM_IMAGE_OPTIONS,
} from '../utils/image';
import { usePreferences } from '../lib/preferences';

interface InventoryItemModalProps {
  open: boolean;
  editingItem: InventoryItem | null;
  existingImageUrl: string | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: InventoryItemFormInput) => Promise<void>;
}

export const InventoryItemModal: React.FC<InventoryItemModalProps> = ({
  open,
  editingItem,
  existingImageUrl,
  busy,
  onClose,
  onSubmit,
}) => {
  const { t } = usePreferences();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [totalNeeded, setTotalNeeded] = useState<string>('0');
  const [quantity, setQuantity] = useState<string>('0');
  const [used, setUsed] = useState<string>('0');
  const [pending, setPending] = useState<string>('0');
  const [unit, setUnit] = useState('');
  const [category, setCategory] = useState('');
  const [minStock, setMinStock] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageChanged, setImageChanged] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setProcessingImage(false);
    setIsDragging(false);
    setImageChanged(false);
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (editingItem) {
      setName(editingItem.name);
      setTotalNeeded(String(editingItem.totalNeeded ?? 0));
      setQuantity(String(editingItem.quantity));
      setUsed(String(editingItem.used ?? 0));
      setPending(String(editingItem.pending));
      setUnit(editingItem.unit ?? '');
      setCategory(editingItem.category ?? '');
      setMinStock(
        editingItem.minStock !== undefined && editingItem.minStock !== null
          ? String(editingItem.minStock)
          : ''
      );
      setNotes(editingItem.notes ?? '');
      setPreviewUrl(existingImageUrl);
      setImageDataUrl(existingImageUrl);
    } else {
      setName('');
      setTotalNeeded('0');
      setQuantity('0');
      setUsed('0');
      setPending('0');
      setUnit('');
      setCategory('');
      setMinStock('');
      setNotes('');
      setPreviewUrl(null);
      setImageDataUrl(null);
    }
  }, [open, editingItem, existingImageUrl]);

  if (!open) return null;

  const mapImageError = (err: unknown): string => {
    if (err instanceof ImageUploadError) {
      if (err.code === 'unsupported_type') return t.errImgType;
      if (err.code === 'file_too_large') return t.errImgLarge;
    }
    return t.errImgFailed;
  };

  const processSelectedFile = async (file: File | undefined | null) => {
    if (!file) return;
    setError(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageFile(file, ITEM_IMAGE_OPTIONS);
      setPreviewUrl(compressed);
      setImageDataUrl(compressed);
      setImageChanged(true);
    } catch (err) {
      setError(mapImageError(err));
    } finally {
      setProcessingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveImage = () => {
    setPreviewUrl(null);
    setImageDataUrl(null);
    setImageChanged(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void processSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t.inventoryErrName);
      return;
    }

    const parsedTotalNeeded = Math.round(Number(totalNeeded));
    const parsedQty = Math.round(Number(quantity));
    const parsedUsed = Math.round(Number(used));
    const parsedPending = Math.round(Number(pending));
    const isOutOfRange = (v: number) =>
      !Number.isFinite(v) || v < 0 || v > SCHEMA_LIMITS.INVENTORY_QTY_MAX;
    if (
      isOutOfRange(parsedTotalNeeded) ||
      isOutOfRange(parsedQty) ||
      isOutOfRange(parsedUsed) ||
      isOutOfRange(parsedPending)
    ) {
      setError(t.inventoryErrQty);
      return;
    }

    let parsedMinStock: number | null = null;
    if (minStock.trim() !== '') {
      const m = Math.round(Number(minStock));
      if (!Number.isFinite(m) || m < 0 || m > SCHEMA_LIMITS.INVENTORY_QTY_MAX) {
        setError(t.inventoryErrQty);
        return;
      }
      parsedMinStock = m;
    }

    setError(null);
    await onSubmit({
      name: trimmedName.slice(0, SCHEMA_LIMITS.INVENTORY_NAME_MAX),
      quantity: parsedQty,
      totalNeeded: parsedTotalNeeded,
      used: parsedUsed,
      pending: parsedPending,
      unit: unit.trim().slice(0, SCHEMA_LIMITS.INVENTORY_UNIT_MAX),
      category: category.trim().slice(0, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX),
      minStock: parsedMinStock,
      notes: notes.trim().slice(0, SCHEMA_LIMITS.INVENTORY_NOTES_MAX),
      imageDataUrl,
      imageChanged,
    });
  };

  const liveMissing = computeInventoryMissing({
    totalNeeded: Number(totalNeeded) || 0,
    quantity: Number(quantity) || 0,
    used: Number(used) || 0,
  });

  const inputClass =
    'mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h2
            id="inventory-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingItem ? t.inventoryEditTitle(editingItem.name) : t.inventoryNewTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy || processingImage}
            aria-label={t.closeDialog}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {/* Image Upload */}
          <div>
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.inventoryImageLabel}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void processSelectedFile(e.target.files?.[0])}
            />

            {previewUrl ? (
              <div className="mt-1.5 flex flex-col gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 sm:flex-row sm:items-center">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <img
                    src={previewUrl}
                    alt={name || t.inventoryImageLabel}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={processingImage || busy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t.inventoryImageChange}
                  </button>
                  <button
                    type="button"
                    disabled={processingImage || busy}
                    onClick={handleRemoveImage}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.inventoryImageRemove}
                  </button>
                  <p className="w-full text-[11px] text-slate-500 dark:text-slate-400">
                    {t.inventoryImageHint}
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={processingImage || busy}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`mt-1.5 flex w-full flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-slate-900 bg-slate-100 dark:border-slate-300 dark:bg-slate-800'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:bg-slate-800/60'
                }`}
              >
                <ImagePlus className="h-6 w-6 text-slate-400 dark:text-slate-500" />
                <span className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {processingImage ? t.working : t.inventoryImageUpload}
                </span>
                <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.inventoryImageHint}
                </span>
              </button>
            )}
          </div>

          {/* Item Name */}
          <div>
            <label
              htmlFor="inv-name"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.inventoryNameLabel}
            </label>
            <input
              id="inv-name"
              type="text"
              maxLength={SCHEMA_LIMITS.INVENTORY_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.inventoryNamePlaceholder}
              className={inputClass}
            />
          </div>

          {/* Core Inventory Counters: TOTAL NECESARIO, EN INVENTARIO, USADOS, FALTANTE */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor="inv-total-needed"
                className="block text-[11px] font-semibold tracking-wide text-slate-700 dark:text-slate-300"
              >
                {t.inventoryTotalNeededLabel}
              </label>
              <input
                id="inv-total-needed"
                type="number"
                min={0}
                max={SCHEMA_LIMITS.INVENTORY_QTY_MAX}
                step={1}
                value={totalNeeded}
                onChange={(e) => setTotalNeeded(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label
                htmlFor="inv-qty"
                className="block text-[11px] font-semibold tracking-wide text-slate-700 dark:text-slate-300"
              >
                {t.inventoryInStockLabel}
              </label>
              <input
                id="inv-qty"
                type="number"
                min={0}
                max={SCHEMA_LIMITS.INVENTORY_QTY_MAX}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label
                htmlFor="inv-used"
                className="block text-[11px] font-semibold tracking-wide text-slate-700 dark:text-slate-300"
              >
                {t.inventoryUsedLabel}
              </label>
              <input
                id="inv-used"
                type="number"
                min={0}
                max={SCHEMA_LIMITS.INVENTORY_QTY_MAX}
                step={1}
                value={used}
                onChange={(e) => setUsed(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold tracking-wide text-slate-700 dark:text-slate-300">
                {t.inventoryMissingLabel}
              </span>
              <div
                aria-live="polite"
                className={`mt-1.5 flex h-[38px] items-center rounded-lg border px-3 font-mono text-sm font-semibold tabular-nums ${
                  liveMissing > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                {liveMissing}
              </div>
            </div>
          </div>
          <p className="-mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {t.inventoryMissingFormulaHint}
          </p>

          {/* Optional Metadata */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="inv-pending"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.inventoryPendingLabel}
              </label>
              <input
                id="inv-pending"
                type="number"
                min={0}
                max={SCHEMA_LIMITS.INVENTORY_QTY_MAX}
                step={1}
                value={pending}
                onChange={(e) => setPending(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label
                htmlFor="inv-min-stock"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.inventoryMinStockLabel}
              </label>
              <input
                id="inv-min-stock"
                type="number"
                min={0}
                max={SCHEMA_LIMITS.INVENTORY_QTY_MAX}
                step={1}
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                placeholder={t.inventoryMinStockPlaceholder}
                className={`${inputClass} font-mono tabular-nums`}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t.inventoryLowStockHelp}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="inv-unit"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.inventoryUnitLabel}
              </label>
              <input
                id="inv-unit"
                type="text"
                maxLength={SCHEMA_LIMITS.INVENTORY_UNIT_MAX}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t.inventoryUnitPlaceholder}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="inv-category"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.inventoryCategoryLabel}
              </label>
              <input
                id="inv-category"
                type="text"
                maxLength={SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={t.inventoryCategoryPlaceholder}
                className={inputClass}
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="inv-notes"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.inventoryNotesLabel}
            </label>
            <textarea
              id="inv-notes"
              rows={2}
              maxLength={SCHEMA_LIMITS.INVENTORY_NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.inventoryNotesPlaceholder}
              className={inputClass}
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy || processingImage}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || processingImage}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
            >
              {busy ? t.saving : editingItem ? t.saveChanges : t.newItem}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
