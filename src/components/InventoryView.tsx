import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  computeInventoryMissing,
  SCHEMA_LIMITS,
  type InventoryItem,
} from '../types/tracker';
import { usePreferences } from '../lib/preferences';

interface InventoryViewProps {
  items: InventoryItem[];
  imagesMap: Map<string, string>;
  busyIds: Set<string>;
  seeding: boolean;
  onAdjustCounter: (
    item: InventoryItem,
    field: 'quantity' | 'totalNeeded' | 'used' | 'pending',
    nextVal: number
  ) => void;
  onNewItem: () => void;
  onEditItem: (item: InventoryItem) => void;
  onDeleteItem: (item: InventoryItem) => void;
  onSeedDefaults: () => void;
}

type InventoryFilter = 'all' | 'missing' | 'low' | 'pending';

function isLowStock(item: InventoryItem): boolean {
  return (
    typeof item.minStock === 'number' &&
    Number.isFinite(item.minStock) &&
    item.quantity <= item.minStock
  );
}

interface CounterRowProps {
  label: string;
  value: number;
  busy: boolean;
  valueClass?: string;
  minusAria: string;
  plusAria: string;
  onDecrement: () => void;
  onIncrement: () => void;
}

const CounterRow: React.FC<CounterRowProps> = ({
  label,
  value,
  busy,
  valueClass = 'text-slate-900 dark:text-slate-100',
  minusAria,
  plusAria,
  onDecrement,
  onIncrement,
}) => (
  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-2.5 py-1.5">
    <span className="text-[11px] font-semibold tracking-wide text-slate-600 dark:text-slate-400">
      {label}
    </span>
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={busy || value <= 0}
        onClick={onDecrement}
        aria-label={minusAria}
        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span
        className={`min-w-[2.5rem] text-center font-mono text-sm font-semibold tabular-nums ${valueClass}`}
      >
        {value}
      </span>
      <button
        type="button"
        disabled={busy || value >= SCHEMA_LIMITS.INVENTORY_QTY_MAX}
        onClick={onIncrement}
        aria-label={plusAria}
        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
);

export const InventoryView: React.FC<InventoryViewProps> = ({
  items,
  imagesMap,
  busyIds,
  seeding,
  onAdjustCounter,
  onNewItem,
  onEditItem,
  onDeleteItem,
  onSeedDefaults,
}) => {
  const { t } = usePreferences();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('all');

  const stats = useMemo(() => {
    let totalNeeded = 0;
    let totalInStock = 0;
    let totalMissing = 0;
    let totalUsed = 0;
    let lowCount = 0;
    for (const item of items) {
      totalNeeded += item.totalNeeded ?? 0;
      totalInStock += item.quantity;
      totalUsed += item.used ?? 0;
      totalMissing += computeInventoryMissing(item);
      if (isLowStock(item)) lowCount += 1;
    }
    return {
      count: items.length,
      totalNeeded,
      totalInStock,
      totalMissing,
      totalUsed,
      lowCount,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'missing' && computeInventoryMissing(item) <= 0) return false;
      if (filter === 'pending' && item.pending <= 0) return false;
      if (filter === 'low' && !isLowStock(item)) return false;
      if (q) {
        const hay = `${item.name} ${item.category ?? ''} ${item.unit ?? ''} ${item.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, filter]);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.inventoryTitle}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {t.inventorySubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onNewItem}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t.newItem}
        </button>
      </div>

      {/* KPI Row: Artículos, Total Necesario, En Inventario, Faltante, Usados, Stock Bajo */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiItems}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.count}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiNeeded}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.totalNeeded.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiUnits}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-blue-600 dark:text-blue-400 tabular-nums">
            {stats.totalInStock.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiMissing}
          </p>
          <p
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              stats.totalMissing > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {stats.totalMissing.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiUsed}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-700 dark:text-slate-200 tabular-nums">
            {stats.totalUsed.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.inventoryKpiLowStock}
          </p>
          <p
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              stats.lowCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {stats.lowCount}
          </p>
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
            <Package className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.inventoryEmptyTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {t.inventoryEmptyDesc}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedDefaults}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 text-sm font-medium text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
            >
              <Package className="h-4 w-4" />
              {seeding ? t.working : t.inventoryInitDefaults}
            </button>
            <button
              type="button"
              onClick={onNewItem}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t.newItem}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Search & Segmented Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.inventorySearchPlaceholder}
                aria-label={t.inventorySearchAria}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
              />
            </div>

            <div
              role="group"
              className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5"
            >
              {(
                [
                  ['all', t.inventoryFilterAll],
                  ['missing', t.inventoryFilterMissing],
                  ['low', t.inventoryFilterLow],
                  ['pending', t.inventoryFilterPending],
                ] as [InventoryFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`h-7.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === key
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.inventoryNoMatches}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((item) => {
                const imgUrl = imagesMap.get(item.itemId) ?? null;
                const low = isLowStock(item);
                const busy = busyIds.has(item.itemId);
                const metaParts = [item.category, item.unit].filter(Boolean);
                const totalNeeded = item.totalNeeded ?? 0;
                const used = item.used ?? 0;
                const missing = computeInventoryMissing(item);

                return (
                  <article
                    key={item.itemId}
                    className="flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                  >
                    {/* Image Header */}
                    <div className="relative flex h-40 w-full items-center justify-center overflow-hidden border-b border-slate-100 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="h-10 w-10 text-slate-300 dark:text-slate-700" />
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </h3>
                          {metaParts.length > 0 && (
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {metaParts.join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            aria-label={`${t.edit} ${item.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item)}
                            aria-label={`${t.delete} ${item.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 dark:text-slate-500 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {low && (
                        <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {t.inventoryLowBadge} (≤ {item.minStock})
                          </span>
                        </p>
                      )}

                      {/* Required Fields: TOTAL NECESARIO, EN INVENTARIO, USADOS, FALTANTE */}
                      <div className="mt-4 space-y-2">
                        <CounterRow
                          label={t.inventoryTotalNeededLabel}
                          value={totalNeeded}
                          busy={busy}
                          minusAria={`-${item.name} ${t.inventoryTotalNeededLabel}`}
                          plusAria={`+${item.name} ${t.inventoryTotalNeededLabel}`}
                          onDecrement={() =>
                            onAdjustCounter(item, 'totalNeeded', Math.max(0, totalNeeded - 1))
                          }
                          onIncrement={() =>
                            onAdjustCounter(
                              item,
                              'totalNeeded',
                              Math.min(SCHEMA_LIMITS.INVENTORY_QTY_MAX, totalNeeded + 1)
                            )
                          }
                        />
                        <CounterRow
                          label={t.inventoryInStockLabel}
                          value={item.quantity}
                          busy={busy}
                          valueClass="text-blue-600 dark:text-blue-400"
                          minusAria={`-${item.name} ${t.inventoryInStockLabel}`}
                          plusAria={`+${item.name} ${t.inventoryInStockLabel}`}
                          onDecrement={() =>
                            onAdjustCounter(item, 'quantity', Math.max(0, item.quantity - 1))
                          }
                          onIncrement={() =>
                            onAdjustCounter(
                              item,
                              'quantity',
                              Math.min(SCHEMA_LIMITS.INVENTORY_QTY_MAX, item.quantity + 1)
                            )
                          }
                        />
                        <CounterRow
                          label={t.inventoryUsedLabel}
                          value={used}
                          busy={busy}
                          minusAria={`-${item.name} ${t.inventoryUsedLabel}`}
                          plusAria={`+${item.name} ${t.inventoryUsedLabel}`}
                          onDecrement={() => onAdjustCounter(item, 'used', Math.max(0, used - 1))}
                          onIncrement={() =>
                            onAdjustCounter(
                              item,
                              'used',
                              Math.min(SCHEMA_LIMITS.INVENTORY_QTY_MAX, used + 1)
                            )
                          }
                        />

                        {/* Auto-calculated FALTANTE */}
                        <div
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                            missing > 0
                              ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/35'
                              : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30'
                          }`}
                        >
                          <span
                            className={`text-[11px] font-semibold tracking-wide ${
                              missing > 0
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {t.inventoryMissingLabel}
                          </span>
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              missing > 0
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {missing}
                          </span>
                        </div>
                      </div>

                      {item.pending > 0 && (
                        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {t.inventoryKpiPending}: <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{item.pending}</span>
                        </p>
                      )}

                      {item.notes && (
                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {item.notes}
                        </p>
                      )}

                      <div className="mt-auto pt-3 text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {t.inventoryUpdatedBy(item.updatedByName)}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
