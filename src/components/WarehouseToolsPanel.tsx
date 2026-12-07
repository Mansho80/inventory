import React, { useRef, useState } from 'react';
import {
  Calculator,
  Download,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { MaterialItem } from '../types/inventory';
import { formatKWD, formatNumber } from '../data/seedInventory';
import { exportInventoryToExcel } from '../utils/excelStocktake';
import { PWAInstallButton } from './PWAInstallButton';

interface CutPiece {
  id: string;
  count: number;
  lengthCm: number;
  widthCm: number;
}

interface WarehouseToolsPanelProps {
  inventory: MaterialItem[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetToSeed: () => void;
  onDeductFromCalculator: (itemId: string, areaM2: number, note: string) => void;
}

export const WarehouseToolsPanel: React.FC<WarehouseToolsPanelProps> = ({
  inventory,
  darkMode,
  onToggleDarkMode,
  onExportJson,
  onImportJson,
  onResetToSeed,
  onDeductFromCalculator,
}) => {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Marble Cut & Area Calculator
  const [selectedItemId, setSelectedItemId] = useState(inventory[0]?.id || '');
  const [wastePct, setWastePct] = useState(5);
  const [pieces, setPieces] = useState<CutPiece[]>([
    { id: 'p-1', count: 12, lengthCm: 140, widthCm: 33 },
    { id: 'p-2', count: 12, lengthCm: 140, widthCm: 15 },
  ]);
  const [calcAppliedMsg, setCalcAppliedMsg] = useState('');

  const selectedItem = inventory.find((i) => i.id === selectedItemId) || inventory[0];

  const netAreaM2 = pieces.reduce(
    (sum, p) => sum + (p.count * p.lengthCm * p.widthCm) / 10000,
    0
  );
  const grossAreaM2 = netAreaM2 * (1 + wastePct / 100);
  const estimatedCost = selectedItem ? grossAreaM2 * selectedItem.unitPrice : 0;

  const updatePiece = (id: string, field: keyof Omit<CutPiece, 'id'>, val: number) => {
    setPieces((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: Math.max(0, val) } : p))
    );
  };

  const handleAddPiece = () => {
    setPieces((prev) => [
      ...prev,
      { id: `p-${Date.now()}`, count: 1, lengthCm: 120, widthCm: 60 },
    ]);
  };

  const handleRemovePiece = (id: string) => {
    if (pieces.length <= 1) return;
    setPieces((prev) => prev.filter((p) => p.id !== id));
  };

  const handleDeductCalc = () => {
    if (!selectedItem || grossAreaM2 <= 0) return;
    onDeductFromCalculator(
      selectedItem.id,
      Number(grossAreaM2.toFixed(3)),
      `صرف من حاسبة القص (${formatNumber(grossAreaM2, 2)} M2 شاملة ${wastePct}% هدر)`
    );
    setCalcAppliedMsg(
      `تم خصم ${formatNumber(grossAreaM2, 2)} M2 من رصيد «${selectedItem.name}».`
    );
    setTimeout(() => setCalcAppliedMsg(''), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Marble Cut & Area Calculator */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Calculator className="h-5 w-5 text-amber-700 dark:text-amber-400" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
            حاسبة مقاسات القص والأمتار (M²)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
              اختر المادة للتسعير والخصم
            </label>
            <select
              value={selectedItem?.id || ''}
              onChange={(e) => setSelectedItemId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3 text-sm text-stone-900 dark:text-zinc-100"
            >
              {inventory.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} — {item.name} ({formatKWD(item.unitPrice)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
              نسبة الهدر والقص
            </label>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-stone-100 dark:bg-zinc-800 p-1">
              {[0, 5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setWastePct(pct)}
                  className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold transition-colors ${
                    wastePct === pct
                      ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                      : 'text-stone-600 dark:text-zinc-400'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Piece Rows */}
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 text-xs text-stone-500 dark:text-zinc-400 px-1">
            <span className="col-span-3">العدد</span>
            <span className="col-span-4">الطول (سم)</span>
            <span className="col-span-4">العرض (سم)</span>
            <span className="col-span-1" />
          </div>

          {pieces.map((piece) => (
            <div key={piece.id} className="grid grid-cols-12 gap-2 items-center">
              <input
                type="number"
                min={0}
                value={piece.count}
                onChange={(e) => updatePiece(piece.id, 'count', Number(e.target.value))}
                className="col-span-3 min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 text-center text-sm font-mono tabular-nums"
              />
              <input
                type="number"
                min={0}
                value={piece.lengthCm}
                onChange={(e) => updatePiece(piece.id, 'lengthCm', Number(e.target.value))}
                className="col-span-4 min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 text-center text-sm font-mono tabular-nums"
              />
              <input
                type="number"
                min={0}
                value={piece.widthCm}
                onChange={(e) => updatePiece(piece.id, 'widthCm', Number(e.target.value))}
                className="col-span-4 min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 text-center text-sm font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => handleRemovePiece(piece.id)}
                disabled={pieces.length <= 1}
                className="col-span-1 min-h-[44px] flex items-center justify-center text-stone-400 hover:text-red-600 disabled:opacity-30"
                aria-label="حذف"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={handleAddPiece}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline pt-1"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة مقاس آخر</span>
          </button>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/60 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <p className="text-xs text-stone-500 dark:text-zinc-400">الصافي / الإجمالي بالهدر</p>
            <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-stone-900 dark:text-zinc-100">
              {formatNumber(netAreaM2, 2)} / {formatNumber(grossAreaM2, 2)} M²
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500 dark:text-zinc-400">التكلفة التقديرية</p>
            <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-amber-800 dark:text-amber-400">
              {formatKWD(estimatedCost)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDeductCalc}
            disabled={!selectedItem || grossAreaM2 <= 0}
            className="min-h-[44px] rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold px-4 hover:opacity-90 disabled:opacity-50"
          >
            صرف الكمية من المخزون
          </button>
        </div>

        {calcAppliedMsg && (
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {calcAppliedMsg}
          </p>
        )}
      </section>

      {/* Export, Backup & App Settings */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
              التصدير والنسخ الاحتياطي وإعدادات التطبيق
            </h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
              يعمل التطبيق محلياً بدون إنترنت ويمكن تثبيته كتطبيق أندرويد مستقل.
            </p>
          </div>

          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => exportInventoryToExcel(inventory, 'xls')}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-4 text-sm font-semibold text-stone-800 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" />
            <span>تصدير إكسل (.xls)</span>
          </button>

          <button
            type="button"
            onClick={() => exportInventoryToExcel(inventory, 'xlsx')}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-4 text-sm font-semibold text-stone-800 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" />
            <span>تصدير إكسل (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={onExportJson}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-4 text-sm font-semibold text-stone-800 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" />
            <span>نسخة احتياطية JSON</span>
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-4 text-sm font-semibold text-stone-800 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-700"
          >
            <Upload className="h-4 w-4" />
            <span>استعادة نسخة JSON</span>
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportJson(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 px-4 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'التبديل للوضع النهاري الفاتح' : 'التبديل للوضع الداكن'}</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[44px] inline-flex items-center gap-2 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              <RotateCcw className="h-4 w-4" />
              <span>إعادة ضبط البيانات الافتراضية</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-600 dark:text-red-400">تأكيد إعادة الضبط؟</span>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[36px] px-3 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetToSeed();
                  setConfirmReset(false);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                تأكيد
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
