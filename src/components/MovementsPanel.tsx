import React, { useState } from 'react';
import { History } from 'lucide-react';
import { InventoryMovement, MovementType } from '../types/inventory';
import { formatKWD, formatQty } from '../data/seedInventory';

interface MovementsPanelProps {
  movements: InventoryMovement[];
  searchQuery: string;
}

const TYPE_LABELS: Record<MovementType, string> = {
  manual_edit: 'تعديل يدوي',
  stock_in: 'وارد للمخزون',
  stock_out: 'صرف من المخزون',
  excel_stocktake: 'جرد إكسل / درايف',
  item_created: 'مادة جديدة',
};

export const MovementsPanel: React.FC<MovementsPanelProps> = ({
  movements,
  searchQuery,
}) => {
  const [filterType, setFilterType] = useState<'all' | MovementType>('all');

  const q = searchQuery.trim().toLowerCase();
  const filtered = movements.filter((m) => {
    if (filterType !== 'all' && m.type !== filterType) return false;
    if (!q) return true;
    return (
      m.itemCode.toLowerCase().includes(q) ||
      m.itemName.toLowerCase().includes(q) ||
      m.note.toLowerCase().includes(q) ||
      (m.batchName && m.batchName.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
          سجل حركات المخزون والجرد
        </h2>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-stone-200/70 dark:bg-zinc-800 p-1">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'excel_stocktake', label: 'جرد إكسل' },
              { id: 'manual_edit', label: 'تعديل مباشر' },
              { id: 'stock_in', label: 'وارد' },
              { id: 'stock_out', label: 'صادر' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterType === tab.id
                  ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                  : 'text-stone-600 dark:text-zinc-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center">
          <History className="h-8 w-8 mx-auto text-stone-400 mb-3" />
          <p className="text-sm font-semibold text-stone-800 dark:text-zinc-200">
            لا توجد حركات مسجلة مطابقة للبحث
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400">
            أي تعديل في الكمية أو السعر أو مزامنة إكسل سيظهر هنا تلقائياً.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-stone-100 dark:divide-zinc-800 overflow-hidden">
          {filtered.map((mov) => {
            const qtyDiff = mov.newQty - mov.previousQty;
            const priceChanged = Math.abs(mov.newPrice - mov.previousPrice) > 0.0001;

            return (
              <div
                key={mov.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-zinc-400">
                    <span className="font-semibold text-amber-800 dark:text-amber-400">
                      {TYPE_LABELS[mov.type]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{mov.itemCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(mov.timestamp).toLocaleString('en-GB')}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-stone-900 dark:text-zinc-100 truncate">
                    {mov.itemName}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-zinc-400">
                    {mov.note}
                    {mov.batchName ? ` (${mov.batchName})` : ''}
                  </p>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 font-mono tabular-nums">
                  <div className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                    <span className="text-stone-400 text-xs ml-1.5">
                      {formatQty(mov.previousQty)} ←
                    </span>
                    <span>
                      {formatQty(mov.newQty)} {mov.unit}
                    </span>
                  </div>
                  {Math.abs(qtyDiff) > 0.0001 && (
                    <span
                      className={`text-xs font-semibold ${
                        qtyDiff > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {qtyDiff > 0 ? `+${formatQty(qtyDiff)}` : formatQty(qtyDiff)}
                    </span>
                  )}
                  {priceChanged && (
                    <span className="text-xs text-stone-500 dark:text-zinc-400">
                      السعر: {formatKWD(mov.previousPrice)} ← {formatKWD(mov.newPrice)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
