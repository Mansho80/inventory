import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CloudDownload,
  CloudUpload,
  FileSpreadsheet,
  FolderSearch,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { ExcelDiffRow, MaterialItem, ParsedExcelRow } from '../types/inventory';
import {
  buildExcelDiff,
  ColumnIndices,
  downloadSampleStocktakeExcel,
  extractRowsWithColumns,
  parseExcelBuffer,
} from '../utils/excelStocktake';
import {
  downloadDriveExcelBuffer,
  DriveExcelFile,
  findLatestTargetDriveFile,
  listDriveExcelFiles,
  uploadInventoryToDriveXls,
} from '../services/googleDriveService';
import { GoogleSignInButton } from './GoogleSignInButton';
import { formatKWD, formatQty } from '../data/seedInventory';

interface StocktakeAndDrivePanelProps {
  inventory: MaterialItem[];
  driveUser: User | null;
  driveNeedsAuth: boolean;
  driveTargetName: string;
  lastDriveSyncInfo: {
    fileName: string;
    modifiedTime: string;
    syncedAt: string;
    fileId: string;
  } | null;
  onChangeDriveTargetName: (name: string) => void;
  onGoogleSignIn: () => Promise<string | null>;
  onGoogleSignOut: () => Promise<void>;
  getToken: () => string | null;
  incomingExcelFile?: {
    id: number;
    buffer: ArrayBuffer;
    fileName: string;
    driveMeta?: { fileId: string; fileName: string; modifiedTime: string };
  } | null;
  onClearIncomingExcel?: () => void;
  onApplyStocktake: (params: {
    rows: ExcelDiffRow[];
    allExcelRows?: ParsedExcelRow[];
    replaceAll?: boolean;
    updatePrices: boolean;
    addNewItems: boolean;
    sourceLabel: string;
    driveMeta?: { fileId: string; fileName: string; modifiedTime: string };
  }) => void;
}

export const StocktakeAndDrivePanel: React.FC<StocktakeAndDrivePanelProps> = ({
  inventory,
  driveUser,
  driveNeedsAuth,
  driveTargetName,
  lastDriveSyncInfo,
  onChangeDriveTargetName,
  onGoogleSignIn,
  onGoogleSignOut,
  getToken,
  incomingExcelFile,
  onClearIncomingExcel,
  onApplyStocktake,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDriveBusy, setIsDriveBusy] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveExcelFile[]>([]);
  const [driveError, setDriveError] = useState('');
  const [driveSuccessMsg, setDriveSuccessMsg] = useState('');

  // Parsed spreadsheet state (works identically for Drive & Local .xls/.xlsx)
  const [activeSourceName, setActiveSourceName] = useState('');
  const [activeDriveMeta, setActiveDriveMeta] = useState<{
    fileId: string;
    fileName: string;
    modifiedTime: string;
  } | undefined>(undefined);
  const [parsedRows, setParsedRows] = useState<ParsedExcelRow[]>([]);
  const [rawExcelRows, setRawExcelRows] = useState<unknown[][]>([]);
  const [needsColumnMapping, setNeedsColumnMapping] = useState(false);
  const [manualCols, setManualCols] = useState<ColumnIndices>({
    codeIdx: 0,
    nameIdx: 1,
    qtyIdx: 2,
    unitIdx: 3,
    priceIdx: 4,
    headerRowIdx: 0,
  });

  const [diffRows, setDiffRows] = useState<ExcelDiffRow[]>([]);
  const [diffFilter, setDiffFilter] = useState<'all' | 'changed' | 'new'>('all');
  const [replaceAll, setReplaceAll] = useState(true);
  const [updatePrices, setUpdatePrices] = useState(true);
  const [addNewItems, setAddNewItems] = useState(true);

  // Confirmation modal for mutating Drive (uploading updated .xls)
  const [showDriveUploadConfirm, setShowDriveUploadConfirm] = useState(false);
  const [uploadFileName, setUploadFileName] = useState(`${driveTargetName || '222'}.xls`);

  const rebuildDiff = (
    rows: ParsedExcelRow[],
    priceFlag: boolean,
    selectAll = replaceAll
  ) => {
    const computed = buildExcelDiff(rows, inventory, priceFlag).map((r) =>
      selectAll ? { ...r, selected: true } : r
    );
    setDiffRows(computed);
  };

  const handleBufferParsed = (
    buffer: ArrayBuffer,
    fileName: string,
    driveMeta?: { fileId: string; fileName: string; modifiedTime: string }
  ) => {
    setDriveError('');
    setDriveSuccessMsg('');
    try {
      const result = parseExcelBuffer(buffer);
      setActiveSourceName(fileName);
      setActiveDriveMeta(driveMeta);
      setRawExcelRows(result.rawRows);

      if (result.parseError) {
        setNeedsColumnMapping(false);
        setParsedRows([]);
        setDiffRows([]);
        setDriveError(`تعذر قراءة ملف «${fileName}»: ${result.parseError}`);
        return;
      }

      if (!result.detectedColumns || result.rows.length === 0) {
        setNeedsColumnMapping(true);
        setParsedRows([]);
        setDiffRows([]);
        if (result.rawRows.length === 0) {
          setDriveError(`الملف «${fileName}» لا يحتوي على صفوف بيانات قابلة للقراءة.`);
        }
        return;
      }

      setNeedsColumnMapping(false);
      setParsedRows(result.rows);
      rebuildDiff(result.rows, updatePrices);
    } catch (err) {
      setNeedsColumnMapping(false);
      setParsedRows([]);
      setDiffRows([]);
      setDriveError(
        err instanceof Error
          ? `خطأ أثناء معالجة الملف «${fileName}»: ${err.message}`
          : `تعذر تحليل ملف «${fileName}».`
      );
    }
  };

  useEffect(() => {
    if (!incomingExcelFile) return;
    handleBufferParsed(
      incomingExcelFile.buffer,
      incomingExcelFile.fileName,
      incomingExcelFile.driveMeta
    );
    onClearIncomingExcel?.();
  }, [incomingExcelFile]);

  const handleApplyManualMapping = () => {
    const extracted = extractRowsWithColumns(rawExcelRows, manualCols);
    if (extracted.length === 0) {
      setDriveError('لم يتم العثور على صفوف كميات صالحة بهذه الأعمدة. تأكد من رقم عمود الرمز والكمية.');
      return;
    }
    setNeedsColumnMapping(false);
    setParsedRows(extracted);
    rebuildDiff(extracted, updatePrices);
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      handleBufferParsed(buffer, file.name);
    } catch (err) {
      setDriveError(
        err instanceof Error ? err.message : 'تعذر قراءة ملف الإكسل المحدد.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const ensureDriveToken = async (): Promise<string | null> => {
    const existing = getToken();
    if (existing) return existing;
    return await onGoogleSignIn();
  };

  const handleSyncLatestTarget = async () => {
    setIsDriveBusy(true);
    setDriveError('');
    setDriveSuccessMsg('');
    try {
      const token = await ensureDriveToken();
      if (!token) return;

      const target = driveTargetName.trim() || '222';
      const found = await findLatestTargetDriveFile(token, target);
      if (!found) {
        setDriveError(`لم يتم العثور على ملف إكسل باسم «${target}» في غوغل درايف.`);
        const all = await listDriveExcelFiles(token);
        setDriveFiles(all);
        return;
      }

      const { buffer, fileName } = await downloadDriveExcelBuffer(token, found);
      handleBufferParsed(buffer, fileName, {
        fileId: found.id,
        fileName: found.name,
        modifiedTime: found.modifiedTime,
      });

      const list = await listDriveExcelFiles(token);
      setDriveFiles(list);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بغوغل درايف.');
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleBrowseDriveFiles = async () => {
    setIsDriveBusy(true);
    setDriveError('');
    try {
      const token = await ensureDriveToken();
      if (!token) return;
      const files = await listDriveExcelFiles(token);
      setDriveFiles(files);
      if (files.length === 0) {
        setDriveError('لا توجد ملفات إكسل (.xls / .xlsx) في غوغل درايف حالياً.');
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'تعذر استعراض ملفات غوغل درايف.');
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handlePickDriveFile = async (file: DriveExcelFile) => {
    setIsDriveBusy(true);
    setDriveError('');
    setDriveSuccessMsg('');
    try {
      const token = await ensureDriveToken();
      if (!token) return;
      const { buffer, fileName } = await downloadDriveExcelBuffer(token, file);
      handleBufferParsed(buffer, fileName, {
        fileId: file.id,
        fileName: file.name,
        modifiedTime: file.modifiedTime,
      });
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'تعذر تحميل الملف من غوغل درايف.');
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleConfirmUploadToDrive = async () => {
    setShowDriveUploadConfirm(false);
    setIsDriveBusy(true);
    setDriveError('');
    setDriveSuccessMsg('');
    try {
      const token = await ensureDriveToken();
      if (!token) return;
      const cleanName = uploadFileName.trim() || '222.xls';
      const uploaded = await uploadInventoryToDriveXls(token, inventory, cleanName);
      setDriveSuccessMsg(`تم حفظ ملف «${uploaded.name}» بنجاح على غوغل درايف (${inventory.length} مادة).`);
      const files = await listDriveExcelFiles(token);
      setDriveFiles(files);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'تعذر رفع الملف إلى غوغل درايف.');
    } finally {
      setIsDriveBusy(false);
    }
  };

  const toggleRowSelected = (code: string) => {
    setDiffRows((prev) =>
      prev.map((row) =>
        row.code === code ? { ...row, selected: !row.selected } : row
      )
    );
  };

  const handlePriceToggle = (checked: boolean) => {
    setUpdatePrices(checked);
    if (parsedRows.length > 0) {
      rebuildDiff(parsedRows, checked, replaceAll);
    }
  };

  const handleReplaceAllToggle = (checked: boolean) => {
    setReplaceAll(checked);
    if (parsedRows.length > 0) {
      rebuildDiff(parsedRows, updatePrices, checked);
    }
  };

  const handleApply = () => {
    const selectedRows = diffRows.filter((r) => {
      if (!r.selected) return false;
      if (!replaceAll && r.status === 'new' && !addNewItems) return false;
      return true;
    });
    if (selectedRows.length === 0) return;

    onApplyStocktake({
      rows: selectedRows,
      replaceAll,
      updatePrices,
      addNewItems: replaceAll ? true : addNewItems,
      sourceLabel: activeSourceName || 'ملف إكسل',
      driveMeta: activeDriveMeta,
    });

    setDriveSuccessMsg(
      replaceAll
        ? `تم حذف البيانات القديمة وإدراج ${selectedRows.length} مادة جديدة من «${activeSourceName}».`
        : `تم تحديث المخزون بنجاح (${selectedRows.length} مادة) من «${activeSourceName}».`
    );
    setDiffRows([]);
    setParsedRows([]);
    setActiveSourceName('');
    setActiveDriveMeta(undefined);
  };

  const changedCount = diffRows.filter((r) => r.status === 'changed').length;
  const newCount = diffRows.filter((r) => r.status === 'new').length;
  const unchangedCount = diffRows.filter((r) => r.status === 'unchanged').length;
  const selectedApplicableCount = diffRows.filter(
    (r) => r.selected && (replaceAll || r.status !== 'new' || addNewItems)
  ).length;

  const visibleDiff = diffRows.filter((r) => {
    if (diffFilter === 'changed') return r.status === 'changed';
    if (diffFilter === 'new') return r.status === 'new';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Section 1: Google Drive Sync */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
              مزامنة Google Drive التلقائية
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
              اربط حساب Google Drive لقراءة أحدث نسخة من ملف الإكسل (<span className="font-mono font-semibold">{driveTargetName || '222'}.xls</span>) ومزامنة الكميات والأسعار تلقائياً.
            </p>
          </div>

          {driveUser && !driveNeedsAuth ? (
            <div className="flex items-center gap-3">
              <div className="text-left sm:text-right">
                <p className="text-xs font-semibold text-stone-900 dark:text-zinc-100">
                  {driveUser.displayName || driveUser.email}
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  متصل بـ Google Drive
                </p>
              </div>
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-zinc-700 px-3 text-xs font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800"
              >
                <LogOut className="h-4 w-4" />
                <span>خروج</span>
              </button>
            </div>
          ) : (
            <GoogleSignInButton onClick={onGoogleSignIn} loading={isDriveBusy} />
          )}
        </div>

        {/* Target File Name + Quick Sync Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-stone-100 dark:border-zinc-800">
          <div className="lg:col-span-4">
            <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
              اسم ملف الإكسل في Google Drive
            </label>
            <input
              type="text"
              value={driveTargetName}
              onChange={(e) => onChangeDriveTargetName(e.target.value)}
              placeholder="222"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3.5 text-sm font-mono font-semibold text-stone-900 dark:text-zinc-100 focus:border-amber-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-8 flex flex-wrap items-end gap-2.5">
            <button
              type="button"
              onClick={handleSyncLatestTarget}
              disabled={isDriveBusy}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 px-5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${isDriveBusy ? 'animate-spin' : ''}`} />
              <span>مزامنة مع أحدث «{driveTargetName || '222'}»</span>
            </button>

            <button
              type="button"
              onClick={handleBrowseDriveFiles}
              disabled={isDriveBusy}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 text-sm font-medium text-stone-800 dark:text-zinc-200 hover:bg-stone-50 dark:hover:bg-zinc-800 disabled:opacity-60 whitespace-nowrap"
            >
              <FolderSearch className="h-4 w-4" />
              <span>استعراض ملفات درايف</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUploadFileName(`${driveTargetName || '222'}_${new Date().toISOString().slice(0, 10)}.xls`);
                setShowDriveUploadConfirm(true);
              }}
              disabled={isDriveBusy}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 text-sm font-medium text-stone-800 dark:text-zinc-200 hover:bg-stone-50 dark:hover:bg-zinc-800 disabled:opacity-60 whitespace-nowrap"
            >
              <CloudUpload className="h-4 w-4" />
              <span>حفظ نسخة على درايف</span>
            </button>
          </div>
        </div>

        {lastDriveSyncInfo && (
          <div className="text-xs text-stone-500 dark:text-zinc-400 flex flex-wrap items-center gap-2 pt-1">
            <span>آخر مزامنة من درايف:</span>
            <span className="font-mono font-medium text-stone-700 dark:text-zinc-300">
              {lastDriveSyncInfo.fileName}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              تعديل الملف: {new Date(lastDriveSyncInfo.modifiedTime).toLocaleString('en-GB')}
            </span>
          </div>
        )}

        {/* Drive File List */}
        {driveFiles.length > 0 && (
          <div className="pt-3 border-t border-stone-100 dark:border-zinc-800 space-y-2">
            <p className="text-xs font-semibold text-stone-600 dark:text-zinc-400">
              أحدث ملفات الإكسل في Google Drive (اضغط على الملف لقراءته):
            </p>
            <div className="divide-y divide-stone-100 dark:divide-zinc-800 rounded-xl border border-stone-200 dark:border-zinc-800 overflow-hidden">
              {driveFiles.slice(0, 8).map((file) => {
                const isTarget = file.name
                  .toLowerCase()
                  .includes((driveTargetName || '222').toLowerCase());
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => handlePickDriveFile(file)}
                    className="w-full min-h-[52px] px-4 py-2.5 flex items-center justify-between gap-3 text-right bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100 truncate">
                        {file.name}
                        {isTarget && (
                          <span className="mr-2 text-xs font-medium text-amber-700 dark:text-amber-400">
                            · مطابق للاسم
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                        آخر تعديل: {new Date(file.modifiedTime).toLocaleString('en-GB')}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                      <CloudDownload className="h-4 w-4" />
                      <span>قراءة ومقارنة</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Local Excel (.xls / .xlsx) Upload */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-zinc-100">
              أو استيراد ملف إكسل من الهاتف مباشرة (.xls / .xlsx)
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-stone-500 dark:text-zinc-400">
              يدعم صيغة <span className="font-mono">.xls</span> و<span className="font-mono">.xlsx</span> وأعمدة الجرد: رمز المادة، اسم المادة، الكمية، الوحدة، السعر.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleLocalFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-stone-900 dark:bg-zinc-100 px-4 text-sm font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>اختيار ملف إكسل</span>
            </button>
            <button
              type="button"
              onClick={() => downloadSampleStocktakeExcel(inventory)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-stone-300 dark:border-zinc-700 px-4 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>تنزيل نموذج 222.xls</span>
            </button>
          </div>
        </div>
      </section>

      {/* Feedback Alerts */}
      {driveError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-red-800 dark:text-red-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{driveError}</span>
          </div>
          {driveError.includes('صلاحية') && (
            <button
              type="button"
              onClick={handleSyncLatestTarget}
              className="min-h-[38px] rounded-lg bg-red-700 px-3.5 text-xs font-semibold text-white hover:bg-red-800 shrink-0"
            >
              إعادة تسجيل الدخول ومنح الصلاحية
            </button>
          )}
        </div>
      )}

      {driveSuccessMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-start gap-3 text-sm text-emerald-800 dark:text-emerald-300">
          <Check className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{driveSuccessMsg}</span>
        </div>
      )}

      {/* Manual Column Mapping Fallback if Excel Headers Are Non-Standard */}
      {needsColumnMapping && rawExcelRows.length > 0 && (
        <section className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 p-4 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">
              تحديد أعمدة ملف «{activeSourceName}»
            </h3>
            <p className="mt-1 text-xs text-stone-600 dark:text-zinc-400">
              لم يتم التعرف تلقائياً على عناوين الأعمدة في الملف. راجع المعاينة أدناه ثم حدد رقم العمود وصف العناوين (يبدأ من 0):
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-zinc-900">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                  <th className="p-2 border-b border-stone-200 dark:border-zinc-700 font-mono">صف</th>
                  {(rawExcelRows[0] || []).slice(0, 8).map((_, colIdx) => (
                    <th key={colIdx} className="p-2 border-b border-stone-200 dark:border-zinc-700 font-mono">
                      عمود {colIdx}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rawExcelRows.slice(0, 6).map((row, rIdx) => (
                  <tr key={rIdx} className="border-b border-stone-100 dark:border-zinc-800">
                    <td className="p-2 font-mono font-bold text-amber-700 dark:text-amber-400">{rIdx}</td>
                    {(Array.isArray(row) ? row : []).slice(0, 8).map((cell, cIdx) => (
                      <td key={cIdx} className="p-2 max-w-[140px] truncate text-stone-800 dark:text-zinc-200">
                        {String(cell ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'صف العناوين', key: 'headerRowIdx' as const },
              { label: 'عمود الرمز', key: 'codeIdx' as const },
              { label: 'عمود الاسم', key: 'nameIdx' as const },
              { label: 'عمود الكمية', key: 'qtyIdx' as const },
              { label: 'عمود الوحدة', key: 'unitIdx' as const },
              { label: 'عمود السعر', key: 'priceIdx' as const },
            ].map((field) => (
              <div key={field.key}>
                <label className="block text-xs text-stone-600 dark:text-zinc-400 mb-1">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={-1}
                  value={manualCols[field.key]}
                  onChange={(e) =>
                    setManualCols((prev) => ({
                      ...prev,
                      [field.key]: Number(e.target.value),
                    }))
                  }
                  className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm font-mono text-stone-900 dark:text-zinc-100"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={handleApplyManualMapping}
            className="min-h-[44px] rounded-xl bg-amber-700 px-5 text-sm font-semibold text-white hover:bg-amber-800"
          >
            قراءة البيانات بهذه الأعمدة
          </button>
        </section>
      )}

      {/* Diff Preview Table */}
      {diffRows.length > 0 && (
        <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-stone-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100">
                  معاينة التعديلات من «{activeSourceName}»
                </h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
                  تغيّرت كميتها: {changedCount} · مواد جديدة: {newCount} · مطابقة بدون تغيير: {unchangedCount}
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-stone-100 dark:bg-zinc-800 p-1">
                {[
                  { id: 'all' as const, label: `الكل (${diffRows.length})` },
                  { id: 'changed' as const, label: `متغير (${changedCount})` },
                  { id: 'new' as const, label: `جديد (${newCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDiffFilter(tab.id)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      diffFilter === tab.id
                        ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                        : 'text-stone-600 dark:text-zinc-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={replaceAll}
                  onChange={(e) => handleReplaceAllToggle(e.target.checked)}
                  className="h-4 w-4 accent-amber-700 rounded"
                />
                <span className="font-semibold text-amber-800 dark:text-amber-400">
                  حذف جميع البيانات القديمة وإدراج بيانات الملف بالكامل
                </span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={updatePrices}
                  onChange={(e) => handlePriceToggle(e.target.checked)}
                  className="h-4 w-4 accent-amber-700 rounded"
                />
                <span className="text-stone-700 dark:text-zinc-300">
                  تحديث الأسعار أيضاً من ملف الإكسل
                </span>
              </label>

              {!replaceAll && (
                <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={addNewItems}
                    onChange={(e) => setAddNewItems(e.target.checked)}
                    className="h-4 w-4 accent-amber-700 rounded"
                  />
                  <span className="text-stone-700 dark:text-zinc-300">
                    إضافة المواد الجديدة تلقائياً
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="divide-y divide-stone-100 dark:divide-zinc-800 max-h-[440px] overflow-y-auto">
            {visibleDiff.map((row) => (
              <label
                key={row.code}
                className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 hover:bg-stone-50 dark:hover:bg-zinc-800/60 cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={row.selected}
                    onChange={() => toggleRowSelected(row.code)}
                    className="mt-1 h-4 w-4 accent-amber-700 rounded shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100 truncate">
                      {row.name}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                      {row.code} · {row.unit}
                      {row.status === 'new'
                        ? ' · مادة جديدة'
                        : row.status === 'changed'
                          ? ' · تحديث'
                          : ' · مطابق'}
                    </p>
                  </div>
                </div>

                <div className="text-left shrink-0 font-mono tabular-nums">
                  {row.existingItem ? (
                    <div className="text-xs sm:text-sm">
                      <span className="text-stone-400 line-through ml-1.5">
                        {formatQty(row.existingItem.quantity)}
                      </span>
                      <span className="font-bold text-stone-900 dark:text-zinc-100">
                        {formatQty(row.excelQty)}
                      </span>
                      {Math.abs(row.qtyDelta) > 0.0001 && (
                        <span
                          className={`block text-[11px] font-semibold ${
                            row.qtyDelta > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {row.qtyDelta > 0
                            ? `+${formatQty(row.qtyDelta)}`
                            : formatQty(row.qtyDelta)}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      +{formatQty(row.excelQty)}
                    </span>
                  )}

                  {updatePrices && row.excelPrice !== undefined && (
                    <span className="block text-[11px] text-stone-500 dark:text-zinc-400">
                      {formatKWD(row.excelPrice)}
                    </span>
                  )}
                </div>
              </label>
            ))}
          </div>

          <div className="p-4 sm:p-5 bg-stone-50 dark:bg-zinc-950/60 border-t border-stone-200 dark:border-zinc-800 space-y-3">
            {selectedApplicableCount === 0 && (
              <p className="text-xs text-stone-600 dark:text-zinc-400">
                لا توجد فروقات محددة للتحديث حالياً (الأصناف مطابقة للرصيد الحالي أو غير محددة).
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDiffRows([]);
                    setParsedRows([]);
                    setActiveSourceName('');
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
                >
                  إلغاء المعاينة
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDiffRows((prev) =>
                      prev.map((r) => ({ ...r, selected: true }))
                    )
                  }
                  className="min-h-[44px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-medium text-stone-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
                >
                  تحديد الكل
                </button>
              </div>

              <button
                type="button"
                onClick={handleApply}
                disabled={selectedApplicableCount === 0}
                className="min-h-[48px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 px-6 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-50 transition-colors"
              >
                <Check className="h-4 w-4" />
                <span>
                  {replaceAll
                    ? `استبدال وإدراج البيانات (${selectedApplicableCount} مادة)`
                    : `اعتماد وتحديث المخزون (${selectedApplicableCount} مادة)`}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Explicit Confirmation Modal for Uploading/Mutating Google Drive */}
      {showDriveUploadConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowDriveUploadConfirm(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
              تأكيد حفظ ملف الجرد في Google Drive
            </h3>
            <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed">
              سيتم إنشاء وحفظ ملف إكسل جديد بصيغة <span className="font-mono">.xls</span> يحتوي على جميع أصناف المستودع الحالية ({inventory.length} مادة) داخل حسابك في Google Drive.
            </p>
            <div>
              <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
                اسم الملف للحفظ
              </label>
              <input
                type="text"
                value={uploadFileName}
                onChange={(e) => setUploadFileName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3 text-sm font-mono text-stone-900 dark:text-zinc-100"
              />
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDriveUploadConfirm(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-medium text-stone-700 dark:text-zinc-300"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmUploadToDrive}
                className="min-h-[44px] flex-1 rounded-xl bg-amber-700 text-sm font-bold text-white hover:bg-amber-800"
              >
                تأكيد الرفع إلى درايف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
