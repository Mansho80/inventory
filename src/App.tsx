import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { MaterialItem, ParsedExcelRow } from './types/inventory';
import {
  formatKWD,
  formatQty,
  SEED_INVENTORY,
} from './data/seedInventory';
import { getMarbleVisual } from './data/marbleMedia';
import {
  ColumnIndices,
  extractRowsWithColumns,
  parseExcelBuffer,
} from './utils/excelStocktake';
import { MaterialDetailSheet } from './components/MaterialDetailSheet';
import { OfflineIndicator } from './components/OfflineIndicator';

const STORAGE_KEYS = {
  INVENTORY: 'marble_warehouse_inventory_v1',
  DARK_MODE: 'marble_warehouse_dark_v1',
};

export default function App() {
  const [inventory, setInventory] = useState<MaterialItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.INVENTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to seed
    }
    return SEED_INVENTORY;
  });

  const [darkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.DARK_MODE) === 'true';
    } catch {
      return false;
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [editingItem, setEditingItem] = useState<MaterialItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState('');

  // Fallback column-mapper modal only shown if an Excel file has unrecognized headers
  const [pendingMapping, setPendingMapping] = useState<{
    fileName: string;
    rawRows: unknown[][];
    cols: ColumnIndices;
    parseError?: string;
  } | null>(null);

  const excelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(inventory));
    } catch {
      // ignore storage quota errors
    }
  }, [inventory]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = inventory.filter((item) => {
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) =>
      a.code.localeCompare(b.code, undefined, { numeric: true })
    );
  }, [inventory, searchQuery]);

  const handleSaveEdit = (params: {
    id: string;
    newName: string;
    newQuantity: number;
    newPrice: number;
  }) => {
    const nowIso = new Date().toISOString();
    setInventory((prev) =>
      prev.map((item) =>
        item.id === params.id
          ? {
              ...item,
              name: params.newName,
              quantity: params.newQuantity,
              unitPrice: params.newPrice,
              updatedAt: nowIso,
            }
          : item
      )
    );
    showToast(`تم حفظ تعديل «${params.newName}»`);
  };

  const replaceInventoryFromExcel = (rows: ParsedExcelRow[], fileName: string) => {
    const nowIso = new Date().toISOString();
    const existingByCode = new Map<string, MaterialItem>();
    for (const item of inventory) {
      existingByCode.set(item.code.trim().toLowerCase(), item);
    }

    const nextInventory: MaterialItem[] = rows.map((row, idx) => {
      const prev = existingByCode.get(row.code.trim().toLowerCase());
      const unitPrice =
        row.unitPrice !== undefined
          ? Number(row.unitPrice.toFixed(3))
          : prev?.unitPrice ?? 0;

      return {
        id: prev?.id || `mat-${Date.now()}-${idx}-${row.code}`,
        code: row.code,
        name: row.name,
        categoryCode: row.categoryCode || '999',
        categoryName: row.categoryName || 'مضاف من الإكسل',
        quantity: Number(row.quantity.toFixed(3)),
        unit: row.unit || 'M2',
        unitPrice,
        minThreshold: prev?.minThreshold ?? 50,
        rackLocation: prev?.rackLocation,
        updatedAt: nowIso,
      };
    });

    setInventory(nextInventory);
    setEditingItem(null);
    showToast(`تم حذف البيانات القديمة وإدراج ${nextInventory.length} مادة من «${fileName}»`);
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseExcelBuffer(buffer);

      if (parsed.parseError) {
        showToast(parsed.parseError);
        return;
      }

      if (parsed.detectedColumns && parsed.rows.length > 0) {
        replaceInventoryFromExcel(parsed.rows, file.name);
        return;
      }

      if (parsed.rawRows.length > 0) {
        setPendingMapping({
          fileName: file.name,
          rawRows: parsed.rawRows,
          cols: parsed.detectedColumns || {
            codeIdx: 0,
            nameIdx: 1,
            qtyIdx: 2,
            unitIdx: 3,
            priceIdx: 4,
            headerRowIdx: 0,
          },
        });
      } else {
        showToast('لم يتم العثور على صفوف صالحة في ملف الإكسل.');
      }
    } catch {
      showToast('تعذر قراءة ملف الإكسل المحدد.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmManualMapping = () => {
    if (!pendingMapping) return;
    const rows = extractRowsWithColumns(pendingMapping.rawRows, pendingMapping.cols);
    if (rows.length === 0) {
      setPendingMapping((prev) =>
        prev ? { ...prev, parseError: 'لم يتم العثور على مواد بالأعمدة المحددة.' } : null
      );
      return;
    }
    replaceInventoryFromExcel(rows, pendingMapping.fileName);
    setPendingMapping(null);
  };

  const maxColumns = useMemo(() => {
    if (!pendingMapping) return 6;
    return Math.max(
      1,
      ...pendingMapping.rawRows.slice(0, 20).map((r) => (Array.isArray(r) ? r.length : 0))
    );
  }, [pendingMapping]);

  return (
    <div className="min-h-screen bg-[#F6F5F1] dark:bg-zinc-950 text-stone-900 dark:text-zinc-100 pb-8">
      {/* Sticky Top Bar: Taller Title Strip + Search Field + Add Excel Button */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-stone-200 dark:border-zinc-800 pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3.5 pb-3 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between min-h-[28px]">
            <span className="text-lg sm:text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
              GulfTower
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-1">
            {/* Search Field */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم المادة أو الرمز..."
                className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-zinc-700 bg-stone-100/80 dark:bg-zinc-950 pr-9 pl-3 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 focus:bg-white dark:focus:bg-zinc-900 focus:border-amber-700 focus:outline-none transition-colors"
              />
            </div>

            {/* Add Excel File Button */}
            <input
              ref={excelInputRef}
              type="file"
              accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleExcelFileSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              aria-label="إضافة ملف إكسل"
              title="إضافة ملف إكسل"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-amber-700 text-white hover:bg-amber-800 active:scale-[0.98] transition-all shrink-0"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Materials Display Field */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
        {filteredInventory.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center">
            <p className="text-base font-bold text-stone-800 dark:text-zinc-200">
              {searchQuery.trim()
                ? 'لا توجد مواد مطابقة للبحث الحالي'
                : 'لا توجد مواد حالياً — أضف ملف إكسل لعرض المواد'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Touch List */}
            <div className="lg:hidden rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-stone-100 dark:divide-zinc-800 overflow-hidden">
              {filteredInventory.map((item) => {
                const visual = getMarbleVisual(item.name, item.categoryName);
                const totalVal = item.quantity * item.unitPrice;
                const imgFailed = brokenImages[item.id];

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEditingItem(item)}
                    className="w-full min-h-[70px] p-3.5 flex items-center justify-between gap-3 text-right hover:bg-stone-50 dark:hover:bg-zinc-800/70 active:bg-stone-100 dark:active:bg-zinc-800 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 rounded-xl overflow-hidden shrink-0 border border-stone-200 dark:border-zinc-700 bg-stone-100 dark:bg-zinc-800">
                        {!imgFailed ? (
                          <img
                            src={visual.image}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className={`h-full w-full ${visual.swatchClass}`} />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-stone-900 dark:text-zinc-100 whitespace-normal break-words leading-snug">
                          {item.name}
                        </p>
                        <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400 font-mono">
                          {item.code} · {item.unit}
                        </p>
                      </div>
                    </div>

                    <div className="text-left shrink-0 font-mono tabular-nums">
                      <p className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                        {formatQty(item.quantity)}{' '}
                        <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">
                          {item.unit}
                        </span>
                      </p>
                      <p className="text-xs text-amber-800 dark:text-amber-400 font-semibold">
                        {formatKWD(item.unitPrice)}
                      </p>
                      <p className="text-[11px] text-stone-400 dark:text-zinc-500">
                        {formatKWD(totalVal)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/60 text-xs font-semibold text-stone-500 dark:text-zinc-400">
                    <th className="py-3.5 px-4">رمز المادة</th>
                    <th className="py-3.5 px-4">اسم المادة</th>
                    <th className="py-3.5 px-4 text-left">الكمية</th>
                    <th className="py-3.5 px-4">الوحدة</th>
                    <th className="py-3.5 px-4 text-left">السعر</th>
                    <th className="py-3.5 px-4 text-left">السعر الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800 text-sm">
                  {filteredInventory.map((item) => {
                    const totalVal = item.quantity * item.unitPrice;
                    const visual = getMarbleVisual(item.name, item.categoryName);
                    const imgFailed = brokenImages[item.id];

                    return (
                      <tr
                        key={item.id}
                        onClick={() => setEditingItem(item)}
                        className="cursor-pointer hover:bg-stone-50 dark:hover:bg-zinc-800/60 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-stone-700 dark:text-zinc-300 tabular-nums">
                          {item.code}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-lg overflow-hidden shrink-0 border border-stone-200 dark:border-zinc-700">
                              {!imgFailed ? (
                                <img
                                  src={visual.image}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                                  }
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className={`h-full w-full ${visual.swatchClass}`} />
                              )}
                            </div>
                            <span className="font-semibold text-stone-900 dark:text-zinc-100 whitespace-normal break-words leading-snug">
                              {item.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-left font-mono font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                          {formatQty(item.quantity)}
                        </td>
                        <td className="py-3 px-4 text-stone-500 dark:text-zinc-400 font-mono">
                          {item.unit}
                        </td>
                        <td className="py-3 px-4 text-left font-mono font-semibold text-amber-800 dark:text-amber-400 tabular-nums">
                          {formatKWD(item.unitPrice)}
                        </td>
                        <td className="py-3 px-4 text-left font-mono font-semibold text-stone-800 dark:text-zinc-200 tabular-nums">
                          {formatKWD(totalVal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {/* Small Edit Modal: Quantity, Price, Material Name */}
      <MaterialDetailSheet
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaveEdit={handleSaveEdit}
      />

      {/* Fallback Column Mapping Modal (only appears if Excel headers weren't auto-detected) */}
      {pendingMapping && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setPendingMapping(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">
                تحديد أعمدة ملف الإكسل
              </h3>
              <button
                type="button"
                onClick={() => setPendingMapping(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pendingMapping.parseError && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {pendingMapping.parseError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block mb-1 font-medium text-stone-600 dark:text-zinc-400">
                  عمود الرمز
                </label>
                <select
                  value={pendingMapping.cols.codeIdx}
                  onChange={(e) =>
                    setPendingMapping((prev) =>
                      prev
                        ? { ...prev, cols: { ...prev.cols, codeIdx: Number(e.target.value) } }
                        : null
                    )
                  }
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5"
                >
                  {Array.from({ length: maxColumns }).map((_, i) => (
                    <option key={i} value={i}>
                      عمود {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium text-stone-600 dark:text-zinc-400">
                  عمود الاسم
                </label>
                <select
                  value={pendingMapping.cols.nameIdx}
                  onChange={(e) =>
                    setPendingMapping((prev) =>
                      prev
                        ? { ...prev, cols: { ...prev.cols, nameIdx: Number(e.target.value) } }
                        : null
                    )
                  }
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5"
                >
                  {Array.from({ length: maxColumns }).map((_, i) => (
                    <option key={i} value={i}>
                      عمود {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium text-stone-600 dark:text-zinc-400">
                  عمود الكمية
                </label>
                <select
                  value={pendingMapping.cols.qtyIdx}
                  onChange={(e) =>
                    setPendingMapping((prev) =>
                      prev
                        ? { ...prev, cols: { ...prev.cols, qtyIdx: Number(e.target.value) } }
                        : null
                    )
                  }
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5"
                >
                  {Array.from({ length: maxColumns }).map((_, i) => (
                    <option key={i} value={i}>
                      عمود {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium text-stone-600 dark:text-zinc-400">
                  عمود السعر
                </label>
                <select
                  value={pendingMapping.cols.priceIdx}
                  onChange={(e) =>
                    setPendingMapping((prev) =>
                      prev
                        ? { ...prev, cols: { ...prev.cols, priceIdx: Number(e.target.value) } }
                        : null
                    )
                  }
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5"
                >
                  <option value={-1}>غير متوفر</option>
                  {Array.from({ length: maxColumns }).map((_, i) => (
                    <option key={i} value={i}>
                      عمود {i + 1}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingMapping(null)}
                className="min-h-[42px] px-4 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-medium"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmManualMapping}
                className="min-h-[42px] px-4 rounded-xl bg-amber-700 text-xs font-semibold text-white hover:bg-amber-800"
              >
                استيراد المواد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-4 z-50 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-lg">
          {toastMsg}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
