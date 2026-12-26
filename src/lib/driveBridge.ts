export const DRIVE_BRIDGE_URL_KEY = 'ineedafatcat_drive_bridge_url';
export const DRIVE_BRIDGE_TOKEN_KEY = 'ineedafatcat_drive_bridge_token';
export const MASTER_ASSETS_FOLDER_ID = '1rwfIJj7sTh3WNzp90YPBroHa1iFt8N9Z';

export interface DriveBridgeConfig {
  bridgeUrl: string;
  secretToken: string;
}

export interface DriveBridgeUploadResult {
  ok: boolean;
  fileId?: string;
  viewUrl?: string;
  error?: string;
}

export interface WebShareResult {
  shared: boolean;
  cancelled?: boolean;
  unsupported?: boolean;
  error?: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface ShareNavigatorLike {
  canShare?: (data?: { files?: unknown[]; title?: string }) => boolean;
  share?: (data?: { files?: unknown[]; title?: string }) => Promise<void>;
}

interface FileCtorLike {
  new (bits: unknown[], name: string, options?: { type?: string }): unknown;
}

function getStorage(): StorageLike | null {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (!ls || typeof ls.getItem !== 'function') return null;
    return ls;
  } catch {
    return null;
  }
}

export function isValidDriveBridgeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function loadDriveBridgeConfig(): DriveBridgeConfig {
  const storage = getStorage();
  if (!storage) {
    return { bridgeUrl: '', secretToken: '' };
  }
  return {
    bridgeUrl: storage.getItem(DRIVE_BRIDGE_URL_KEY) ?? '',
    secretToken: storage.getItem(DRIVE_BRIDGE_TOKEN_KEY) ?? '',
  };
}

export function saveDriveBridgeConfig(config: DriveBridgeConfig): void {
  const storage = getStorage();
  if (!storage) return;
  const trimmedUrl = config.bridgeUrl.trim();
  const trimmedToken = config.secretToken.trim();
  if (trimmedUrl) {
    storage.setItem(DRIVE_BRIDGE_URL_KEY, trimmedUrl);
  } else {
    storage.removeItem(DRIVE_BRIDGE_URL_KEY);
  }
  if (trimmedToken) {
    storage.setItem(DRIVE_BRIDGE_TOKEN_KEY, trimmedToken);
  } else {
    storage.removeItem(DRIVE_BRIDGE_TOKEN_KEY);
  }
}

export function clearDriveBridgeConfig(): void {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem(DRIVE_BRIDGE_URL_KEY);
  storage.removeItem(DRIVE_BRIDGE_TOKEN_KEY);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function canUseWebShareFiles(): boolean {
  const nav = (globalThis as { navigator?: ShareNavigatorLike }).navigator;
  const FileCtor = (globalThis as { File?: FileCtorLike }).File;
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return false;
  }
  if (typeof FileCtor !== 'function') {
    return false;
  }
  try {
    const probe = new FileCtor([''], 'probe.txt', { type: 'text/plain' });
    return nav.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareFileViaWebShare(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<WebShareResult> {
  const nav = (globalThis as { navigator?: ShareNavigatorLike }).navigator;
  const FileCtor = (globalThis as { File?: FileCtorLike }).File;
  if (
    !nav ||
    typeof nav.share !== 'function' ||
    typeof nav.canShare !== 'function' ||
    typeof FileCtor !== 'function'
  ) {
    return { shared: false, unsupported: true };
  }

  const file = new FileCtor([blob], filename, { type: mimeType });
  if (!nav.canShare({ files: [file] })) {
    return { shared: false, unsupported: true };
  }

  try {
    await nav.share({ files: [file], title: filename });
    return { shared: true };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { shared: false, cancelled: true };
    }
    return {
      shared: false,
      error: err instanceof Error ? err.message : 'ไม่สามารถเปิดหน้าต่างแชร์ไฟล์ได้',
    };
  }
}

export async function uploadToDriveBridge(
  bridgeUrl: string,
  blob: Blob,
  filename: string,
  mimeType: string,
  secretToken?: string
): Promise<DriveBridgeUploadResult> {
  const trimmedUrl = bridgeUrl.trim();
  if (!isValidDriveBridgeUrl(trimmedUrl)) {
    return {
      ok: false,
      error: 'URL ของ Apps Script Bridge ไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)',
    };
  }

  try {
    const base64 = await blobToBase64(blob);
    const payload = {
      filename,
      mimeType,
      base64,
      token: secretToken || '',
    };

    const response = await fetch(trimmedUrl, {
      method: 'POST',
      // Use text/plain to avoid CORS preflight OPTIONS requests on Google Apps Script Web Apps
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `เชื่อมต่อ Drive Bridge ไม่สำเร็จ (HTTP ${response.status})`,
      };
    }

    const rawText = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        error: 'การตอบกลับจาก Apps Script ไม่ใช่ JSON กรุณาตรวจสอบสิทธิ์ Web App (Anyone)',
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        error: 'รูปแบบข้อมูลตอบกลับจาก Drive Bridge ไม่ถูกต้อง',
      };
    }

    const record = parsed as Record<string, unknown>;
    if (record.ok === true) {
      return {
        ok: true,
        fileId: typeof record.fileId === 'string' ? record.fileId : undefined,
        viewUrl: typeof record.viewUrl === 'string' ? record.viewUrl : undefined,
      };
    }

    return {
      ok: false,
      error:
        typeof record.error === 'string' && record.error.trim()
          ? record.error
          : 'อัปโหลดขึ้น Google Drive ไม่สำเร็จ',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดเครือข่ายขณะอัปโหลดไป Google Drive',
    };
  }
}

export const APPS_SCRIPT_TEMPLATE = `// Google Apps Script Bridge — Ineedafatcat 3D Director Studio
// ปลายทางโฟลเดอร์: 3D_Master_Assets
const FOLDER_ID = "${MASTER_ASSETS_FOLDER_ID}";
const SECRET_TOKEN = ""; // เว้นว่างได้ หรือตั้งรหัสผ่านให้ตรงกับหน้าตั้งค่าในแอป

function doGet() {
  return jsonResponse({ ok: true, service: "Ineedafatcat Drive Bridge", folderId: FOLDER_ID });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (SECRET_TOKEN && body.token !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: "Invalid secret token" });
    }
    if (!body.filename || !body.base64) {
      return jsonResponse({ ok: false, error: "Missing filename or base64 payload" });
    }

    const folder = DriveApp.getFolderById(FOLDER_ID);
    const bytes = Utilities.base64Decode(body.base64);
    const mimeType = body.mimeType || "application/octet-stream";
    const blob = Utilities.newBlob(bytes, mimeType, body.filename);

    // แทนที่ไฟล์ชื่อเดิมถ้ามีอยู่ในโฟลเดอร์แล้ว เพื่อไม่ให้ไฟล์ซ้ำซ้อน
    const existing = folder.getFilesByName(body.filename);
    while (existing.hasNext()) {
      existing.next().setTrashed(true);
    }

    const file = folder.createFile(blob);
    return jsonResponse({
      ok: true,
      fileId: file.getId(),
      viewUrl: file.getUrl()
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;
