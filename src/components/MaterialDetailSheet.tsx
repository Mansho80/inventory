import React, { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { MaterialItem } from '../types/inventory';
import { formatKWD } from '../data/seedInventory';

interface MaterialDetailSheetProps {
  item: MaterialItem | null;
  onClose: () => void;
  onSaveEdit: (params: {
    id: string;
    newName: string;
    newQuantity: number;
    newPrice: number;
  }) => void;
}

export const MaterialDetailSheet: React.FC<MaterialDetailSheetProps> = ({
  item,
  onClose,
  onSaveEdit,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [qtyInput, setQtyInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (item) {
      setNameInput(item.name);
      setQtyInput(String(item.quantity));
      setPriceInput(item.unitPrice.toFixed(3));
    }
  }, [item]);

  if (!item) return null;

  const parseNum = (val: string, fallback = 0) => {
    const cleaned = val
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/,/g, '')
      .trim();
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const computedQty = Math.max(0, parseNum(qtyInput, 0));
  const computedPrice = Math.max(0, parseNum(priceInput, 0));
  const computedTotal = computedQty * computedPrice;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setValidationError('يرجى إدخال اسم المادة.');
      return;
    }

    onSaveEdit({
      id: item.id,
      newName: trimmedName,
      newQuantity: Number(computedQty.toFixed(3)),
      newPrice: Number(computedPrice.toFixed(3)),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-material-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 dark:border-zinc-800">
          <div className="min-w-0">
            <h2
              id="edit-material-title"
              className="text-base font-bold text-stone-900 dark:text-zinc-100 truncate"
            >
              تعديل بيانات المادة
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
              {item.code} · {item.unit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800 transition-colors"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {validationError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
              {validationError}
            </div>
          )}

          {/* Material Name */}
          <div>
            <label
              htmlFor="material-name-input"
              className="block text-sm font-semibold text-stone-800 dark:text-zinc-200 mb-1.5"
            >
              اسم المادة
            </label>
            <textarea
              id="material-name-input"
              rows={2}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="أدخل اسم المادة"
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-medium leading-snug text-stone-900 dark:text-zinc-100 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20 resize-none"
            />
          </div>

          {/* Quantity & Price Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="material-qty-input"
                className="block text-sm font-semibold text-stone-800 dark:text-zinc-200 mb-1.5"
              >
                الكمية ({item.unit})
              </label>
              <input
                id="material-qty-input"
                type="text"
                inputMode="decimal"
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                placeholder="0"
                className="w-full min-h-[46px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-center text-base font-bold font-mono tabular-nums text-stone-900 dark:text-zinc-100 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="material-price-input"
                className="block text-sm font-semibold text-stone-800 dark:text-zinc-200 mb-1.5"
              >
                السعر (د.ك)
              </label>
              <input
                id="material-price-input"
                type="text"
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="0.000"
                className="w-full min-h-[46px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-center text-base font-bold font-mono tabular-nums text-stone-900 dark:text-zinc-100 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
              />
            </div>
          </div>

          {/* Total Value */}
          <div className="flex items-center justify-between rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 px-4 py-3">
            <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              السعر الإجمالي
            </span>
            <span className="text-base font-bold font-mono tabular-nums text-amber-800 dark:text-amber-400">
              {formatKWD(computedTotal)}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] px-5 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 px-5 text-sm font-bold text-white hover:bg-amber-800 active:scale-[0.99] transition-all"
            >
              <Save className="h-4 w-4" />
              <span>حفظ</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
