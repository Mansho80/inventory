import * as XLSX from 'xlsx';
import { MaterialItem } from '../types/inventory';
import { clearDriveToken } from './googleDriveAuth';

export interface DriveExcelFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  shortcutDetails?: {
    targetId: string;
    targetMimeType: string;
  };
}

const EXCEL_MIME_QUERY =
  "(mimeType='application/vnd.ms-excel' or " +
  "mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or " +
  "mimeType='application/vnd.google-apps.spreadsheet' or " +
  "mimeType='text/csv' or " +
  "mimeType='application/octet-stream' or " +
  "name contains '.xls' or " +
  "name contains '.xlsx' or " +
  "name contains '.csv')";

export async function listDriveExcelFiles(
  accessToken: string,
  searchName?: string
): Promise<DriveExcelFile[]> {
  const escaped = searchName?.trim().replace(/'/g, "\\'");
  // When searching for a specific file name like "222", don't restrict by MIME type
  // so files saved without extensions, shortcuts, or octet-stream .xls are always found.
  const qParts = [
    'trashed = false',
    "mimeType != 'application/vnd.google-apps.folder'",
  ];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  } else {
    qParts.push(EXCEL_MIME_QUERY);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: '40',
    fields:
      'files(id,name,mimeType,modifiedTime,size,webViewLink,shortcutDetails)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 401) {
      clearDriveToken();
      throw new Error('انتهت صلاحية جلسة غوغل درايف. اضغط «تحديث» لتسجيل الدخول مجدداً.');
    }
    if (
      res.status === 403 &&
      (errText.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
        errText.includes('insufficientPermissions'))
    ) {
      clearDriveToken();
      throw new Error(
        'صلاحية قراءة Google Drive غير مفعلة لهذا الحساب. اضغط «تحديث (222)» مجدداً وتأكد من تحديد مربع الاختيار (✓) الخاص بصلاحية Google Drive في نافذة تسجيل الدخول.'
      );
    }
    throw new Error(`تعذر قراءة ملفات غوغل درايف (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { files?: DriveExcelFile[] };
  return data.files || [];
}

export async function findLatestTargetDriveFile(
  accessToken: string,
  targetName: string
): Promise<DriveExcelFile | null> {
  const cleanTarget = targetName.trim().toLowerCase();
  let files = await listDriveExcelFiles(accessToken, targetName);

  // Fallback: list all recent Excel files and do flexible substring match
  if (files.length === 0) {
    const allExcel = await listDriveExcelFiles(accessToken);
    files = allExcel.filter((f) => f.name.toLowerCase().includes(cleanTarget));
  }

  if (files.length === 0) return null;

  // Prefer exact filename match (222, 222.xls, 222.xlsx), ordered by newest modifiedTime
  const exact = files.find((f) => {
    const n = f.name.toLowerCase();
    return (
      n === cleanTarget ||
      n === `${cleanTarget}.xls` ||
      n === `${cleanTarget}.xlsx` ||
      n === `${cleanTarget}.csv`
    );
  });

  return exact || files[0];
}

export async function downloadDriveExcelBuffer(
  accessToken: string,
  file: DriveExcelFile
): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const targetId =
    file.mimeType === 'application/vnd.google-apps.shortcut' &&
    file.shortcutDetails?.targetId
      ? file.shortcutDetails.targetId
      : file.id;

  const effectiveMime =
    file.mimeType === 'application/vnd.google-apps.shortcut' &&
    file.shortcutDetails?.targetMimeType
      ? file.shortcutDetails.targetMimeType
      : file.mimeType;

  const isGoogleSheet =
    effectiveMime === 'application/vnd.google-apps.spreadsheet';
  const url = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        targetId
      )}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        targetId
      )}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 401 || res.status === 403) {
      clearDriveToken();
    }
    if (res.status === 401) {
      throw new Error('انتهت صلاحية جلسة غوغل درايف. يرجى تسجيل الدخول مرة أخرى.');
    }
    throw new Error(
      `تعذر تحميل الملف "${file.name}" من غوغل درايف (${res.status}): ${errText}`
    );
  }

  const buffer = await res.arrayBuffer();
  return {
    buffer,
    fileName: file.name,
  };
}

export async function uploadInventoryToDriveXls(
  accessToken: string,
  items: MaterialItem[],
  fileName: string,
  existingAppOwnedFileId?: string
): Promise<DriveExcelFile> {
  const today = new Date().toISOString().slice(0, 10);
  const rows = [
    ['جرد المواد', '', `تاريخ التحديث ${today}`, '', 'العملة د.ك', ''],
    ['رمز المادة', 'اسم المادة', 'الكمية', 'الوحدة', 'السعر', 'السعر الإجمالي'],
    ...items.map((item) => [
      item.code,
      item.name,
      Number(item.quantity.toFixed(3)),
      item.unit,
      Number(item.unitPrice.toFixed(3)),
      Number((item.quantity * item.unitPrice).toFixed(3)),
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 44 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  if (!wb.Workbook) wb.Workbook = {};
  wb.Workbook.Views = [{ RTL: true }];
  XLSX.utils.book_append_sheet(wb, ws, 'جرد_المواد');

  const isXls = fileName.toLowerCase().endsWith('.xls');
  const outArray = XLSX.write(wb, {
    type: 'array',
    bookType: isXls ? 'biff8' : 'xlsx',
  }) as ArrayBuffer;

  const mimeType = isXls
    ? 'application/vnd.ms-excel'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  const metadata = {
    name: fileName,
    mimeType,
  };

  const boundary = '-------marble_warehouse_boundary_' + Date.now();
  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;

  const encoder = new TextEncoder();
  const headBytes = encoder.encode(metadataPart);
  const bodyBytes = new Uint8Array(outArray);
  const tailBytes = encoder.encode(closingPart);

  const multipartBody = new Uint8Array(
    headBytes.length + bodyBytes.length + tailBytes.length
  );
  multipartBody.set(headBytes, 0);
  multipartBody.set(bodyBytes, headBytes.length);
  multipartBody.set(tailBytes, headBytes.length + bodyBytes.length);

  const endpoint = existingAppOwnedFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existingAppOwnedFileId
      )}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink';

  const res = await fetch(endpoint, {
    method: existingAppOwnedFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`فشل رفع الملف إلى غوغل درايف (${res.status}): ${txt}`);
  }

  return (await res.json()) as DriveExcelFile;
}
