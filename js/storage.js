import { DEFAULT_CLIENT_ID, STORAGE_KEYS } from './config.js';

const DB_NAME = 'driveall_db';
const DB_VERSION = 1;
const STORES = {
  ACCOUNTS: 'accounts',
  FILES: 'files'
};

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.ACCOUNTS)) {
        db.createObjectStore(STORES.ACCOUNTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.FILES)) {
        const filesStore = db.createObjectStore(STORES.FILES, { keyPath: 'uid' });
        filesStore.createIndex('accountId', 'accountId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function getClientId() {
  const custom = (localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '').trim();
  if (custom) return custom;
  const fromUrl = new URLSearchParams(window.location.search).get('cid')?.trim();
  if (fromUrl) return fromUrl;
  return DEFAULT_CLIENT_ID;
}

export function hasCustomClientId() {
  return Boolean((localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '').trim());
}

export function setClientId(clientId) {
  const cleaned = clientId.trim();
  if (cleaned) {
    localStorage.setItem(STORAGE_KEYS.CLIENT_ID, cleaned);
  } else {
    localStorage.removeItem(STORAGE_KEYS.CLIENT_ID);
  }
}

export function getTheme() {
  return localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
}

export function setTheme(theme) {
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
}

export function isDemoMode() {
  return localStorage.getItem(STORAGE_KEYS.DEMO_MODE) === '1';
}

export function setDemoMode(enabled) {
  if (enabled) {
    localStorage.setItem(STORAGE_KEYS.DEMO_MODE, '1');
  } else {
    localStorage.removeItem(STORAGE_KEYS.DEMO_MODE);
  }
}

export async function loadAccounts() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.ACCOUNTS, 'readonly');
    const req = tx.objectStore(STORES.ACCOUNTS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAccount(account) {
  const db = await openDb();
  const tx = db.transaction(STORES.ACCOUNTS, 'readwrite');
  tx.objectStore(STORES.ACCOUNTS).put(account);
  await txPromise(tx);
}

export async function deleteAccountData(accountId) {
  const db = await openDb();
  const tx = db.transaction([STORES.ACCOUNTS, STORES.FILES], 'readwrite');
  tx.objectStore(STORES.ACCOUNTS).delete(accountId);

  const filesStore = tx.objectStore(STORES.FILES);
  const idx = filesStore.index('accountId');
  const range = IDBKeyRange.only(accountId);
  await new Promise((resolve, reject) => {
    const cursorReq = idx.openKeyCursor(range);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        filesStore.delete(cursor.primaryKey);
        cursor.continue();
      } else {
        resolve();
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });

  await txPromise(tx);
}

export async function loadAllFiles() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.FILES, 'readonly');
    const req = tx.objectStore(STORES.FILES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function replaceAccountFiles(accountId, files) {
  const db = await openDb();
  const tx = db.transaction(STORES.FILES, 'readwrite');
  const filesStore = tx.objectStore(STORES.FILES);
  const idx = filesStore.index('accountId');

  await new Promise((resolve, reject) => {
    const cursorReq = idx.openKeyCursor(IDBKeyRange.only(accountId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        filesStore.delete(cursor.primaryKey);
        cursor.continue();
      } else {
        for (const file of files) {
          filesStore.put(file);
        }
        resolve();
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });

  await txPromise(tx);
}

export async function upsertFiles(files) {
  if (!files?.length) return;
  const db = await openDb();
  const tx = db.transaction(STORES.FILES, 'readwrite');
  const filesStore = tx.objectStore(STORES.FILES);
  for (const file of files) {
    filesStore.put(file);
  }
  await txPromise(tx);
}

export async function clearAllData() {
  localStorage.removeItem(STORAGE_KEYS.CLIENT_ID);
  localStorage.removeItem(STORAGE_KEYS.DEMO_MODE);

  const db = await openDb();
  const tx = db.transaction([STORES.ACCOUNTS, STORES.FILES], 'readwrite');
  tx.objectStore(STORES.ACCOUNTS).clear();
  tx.objectStore(STORES.FILES).clear();
  await txPromise(tx);
}
