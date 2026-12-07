import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-stone-800 dark:text-zinc-100 hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0'
        }
      >
        {compact ? <Smartphone className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        <span>{isInstallable ? 'تثبيت على أندرويد' : 'تثبيت التطبيق'}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-stone-300 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
                تثبيت التطبيق على الهاتف
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
                aria-label="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-2.5 text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
                <p>1. افتح هذا التطبيق في متصفح Safari.</p>
                <p>2. اضغط على زر المشاركة (Share) في شريط المتصفح.</p>
                <p>3. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
                <p>1. افتح رابط التطبيق في متصفح Chrome على هاتف أندرويد.</p>
                <p>2. اضغط على قائمة النقاط الثلاث (⋮) أعلى المتصفح.</p>
                <p>3. اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية» ليعمل كتطبيق أندرويد مستقل حتى بدون إنترنت.</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold text-sm hover:opacity-90 transition-opacity"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
