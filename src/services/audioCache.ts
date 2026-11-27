import { Track } from '../types/music';
import { resolveDirectStreamUrl } from './api';

const DB_NAME = 'MuzOneOfflineDB_v1';
const DB_VERSION = 1;
const STORE_NAME = 'offline_tracks';

interface OfflineRecord {
  id: string;
  track: Track;
  blob: Blob;
  mimeType: string;
  size: number;
  savedAt: number;
}

let dbInstance: IDBDatabase | null = null;

const getDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (dbInstance) return resolve(dbInstance);
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: any) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = (event: any) => {
      dbInstance = event.target.result;
      resolve(dbInstance!);
    };

    request.onerror = (event: any) => {
      reject(event.target.error);
    };
  });
};

export const audioCache = {
  // Проверить, сохранен ли трек в офлайн
  async isTrackSaved(trackId: string): Promise<boolean> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(trackId);
        req.onsuccess = () => resolve(!!req.result);
        req.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  },

  // Сохранить трек в память устройства для прослушивания без интернета
  async saveTrack(track: Track, onProgress?: (percent: number) => void): Promise<boolean> {
    try {
      const streamUrl = await resolveDirectStreamUrl(track.audioUrl, track);
      if (!streamUrl) throw new Error('No audio URL');

      const response = await fetch(streamUrl);
      if (!response.ok) throw new Error('Audio fetch failed');

      const blob = await response.blob();
      const record: OfflineRecord = {
        id: track.id,
        track: {
          ...track,
          audioUrl: '', // URL генерируется динамически из blob
        },
        blob,
        mimeType: blob.type || 'audio/mpeg',
        size: blob.size,
        savedAt: Date.now(),
      };

      const db = await getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(record);
        req.onsuccess = () => {
          if (onProgress) onProgress(100);
          resolve(true);
        };
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('Failed to save track offline:', e);
      return false;
    }
  },

  // Удалить трек из офлайна
  async removeTrack(trackId: string): Promise<boolean> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(trackId);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  },

  // Получить blob URL трека для воспроизведения без интернета
  async getAudioBlobUrl(trackId: string): Promise<string | null> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(trackId);
        req.onsuccess = () => {
          const rec: OfflineRecord = req.result;
          if (rec && rec.blob) {
            const url = URL.createObjectURL(rec.blob);
            resolve(url);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  },

  // Получить список всех сохраненных треков
  async getAllSavedTracks(): Promise<Track[]> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const list: OfflineRecord[] = req.result || [];
          const tracks = list
            .sort((a, b) => b.savedAt - a.savedAt)
            .map((rec) => ({
              ...rec.track,
              album: rec.track.album || 'Офлайн-трек',
            }));
          resolve(tracks);
        };
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  },

  // Общий объем занятой памяти в МБ
  async getTotalSizeMB(): Promise<number> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const list: OfflineRecord[] = req.result || [];
          const totalBytes = list.reduce((acc, item) => acc + (item.size || 0), 0);
          resolve(Math.round((totalBytes / (1024 * 1024)) * 10) / 10);
        };
        req.onerror = () => resolve(0);
      });
    } catch {
      return 0;
    }
  },
};
