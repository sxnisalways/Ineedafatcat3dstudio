import { INDEXED_DB_CONFIG } from '../constants/studio';
import type { LibraryAssetRecord } from '../types/studio';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('เบราว์เซอร์นี้ไม่รองรับ IndexedDB สำหรับเก็บคลังโมเดล'));
      return;
    }

    const request = indexedDB.open(INDEXED_DB_CONFIG.dbName, INDEXED_DB_CONFIG.dbVersion);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(INDEXED_DB_CONFIG.storeName)) {
        const store = db.createObjectStore(INDEXED_DB_CONFIG.storeName, {
          keyPath: 'id',
        });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('ไม่สามารถเปิดฐานข้อมูล IndexedDB ได้'));
  });
}

export async function saveAsset(record: LibraryAssetRecord): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(INDEXED_DB_CONFIG.storeName, 'readwrite');
      const store = tx.objectStore(INDEXED_DB_CONFIG.storeName);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('ไม่สามารถบันทึกไฟล์ลงคลังในเครื่องได้'));
    });
  } finally {
    db.close();
  }
}

export async function listAssets(): Promise<LibraryAssetRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openDb();
  try {
    const records = await new Promise<LibraryAssetRecord[]>((resolve, reject) => {
      const tx = db.transaction(INDEXED_DB_CONFIG.storeName, 'readonly');
      const store = tx.objectStore(INDEXED_DB_CONFIG.storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as LibraryAssetRecord[]) ?? []);
      req.onerror = () =>
        reject(req.error ?? new Error('ไม่สามารถอ่านรายการคลังในเครื่องได้'));
    });
    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } finally {
    db.close();
  }
}

export async function getAsset(id: string): Promise<LibraryAssetRecord | null> {
  const db = await openDb();
  try {
    return await new Promise<LibraryAssetRecord | null>((resolve, reject) => {
      const tx = db.transaction(INDEXED_DB_CONFIG.storeName, 'readonly');
      const store = tx.objectStore(INDEXED_DB_CONFIG.storeName);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as LibraryAssetRecord) ?? null);
      req.onerror = () =>
        reject(req.error ?? new Error('ไม่สามารถดึงไฟล์จากคลังในเครื่องได้'));
    });
  } finally {
    db.close();
  }
}

export async function deleteAsset(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(INDEXED_DB_CONFIG.storeName, 'readwrite');
      const store = tx.objectStore(INDEXED_DB_CONFIG.storeName);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('ไม่สามารถลบไฟล์ออกจากคลังในเครื่องได้'));
    });
  } finally {
    db.close();
  }
}
