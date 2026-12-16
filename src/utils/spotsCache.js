const DB_NAME = 'halalfinder_db';
const DB_VERSION = 1;
const STORE_NAME = 'cache';
const SPOTS_RECORD_KEY = 'spots';
const LAST_SPOT_COUNT_KEY = 'halalfinder_last_spot_count';

export function readLastSpotCount() {
  try {
    const raw = localStorage.getItem(LAST_SPOT_COUNT_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLastSpotCount(count) {
  try {
    if (Number.isFinite(count) && count > 0) {
      localStorage.setItem(LAST_SPOT_COUNT_KEY, String(count));
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export function clearLegacySpotsLocalStorage() {
  try {
    localStorage.removeItem('halalfinder_cached_spots_v2');
    localStorage.removeItem('halalfinder_cached_spots');
  } catch {
    // Abaikan
  }
}

function openSpotsDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported'));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function readSpotsFromIDB() {
  try {
    const db = await openSpotsDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SPOTS_RECORD_KEY);

      req.onsuccess = () => {
        const result = req.result;
        resolve(Array.isArray(result) && result.length > 0 ? result : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function writeSpotsToIDB(spots) {
  if (!Array.isArray(spots) || spots.length === 0) return;

  clearLegacySpotsLocalStorage();
  writeLastSpotCount(spots.length);

  try {
    const db = await openSpotsDB();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(spots, SPOTS_RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Abaikan jika IndexedDB diblokir (mis. private mode tertentu)
  }
}
