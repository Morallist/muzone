import { create } from 'zustand';
import { Track, RepeatMode } from '../types/music';
import { api, apiFetch, normalizeDirectAudioUrl } from '../services/api';
import { audioCache } from '../services/audioCache';
import { generateSmartRecommendations } from '../services/recommendations';
import { resolveTelegramUser } from '../hooks/useTelegram';
import userSeed from '../mock/userSeed.json';

const getStorageKey = (): string => {
  try {
    const user = resolveTelegramUser();
    if (user?.id) {
      return `muzone_favs_${user.id}`;
    }
    const cached = localStorage.getItem('muzone_tg_user_cache_v1');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.id) return `muzone_favs_${parsed.id}`;
    }
  } catch {}
  return 'muzone_favs_guest';
};

const getUpdatedKey = (): string => {
  return `${getStorageKey()}_updatedAt`;
};

const getLocalUpdatedAt = (): number => {
  try {
    const raw = localStorage.getItem(getUpdatedKey());
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
};

const setLocalUpdatedAt = (ts: number) => {
  try {
    localStorage.setItem(getUpdatedKey(), String(ts));
  } catch {}
};

const loadFavorites = (): Track[] => {
  try {
    const key = getStorageKey();
    const sanitizeList = (list: Track[]): Track[] =>
      list.map((t) => ({
        ...t,
        audioUrl: normalizeDirectAudioUrl(t.audioUrl),
        isLiked: true,
      }));

    const tryParse = (k: string): Track[] => {
      try {
        const raw = localStorage.getItem(k);
        if (!raw || raw === '[]') return [];
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return sanitizeList(parsed);
      } catch {}
      return [];
    };

    // 1. Для авторизованного пользователя загружаем его личные треки
    if (key !== 'muzone_favs_guest') {
      const userFavs = tryParse(key);
      if (userFavs.length > 0) return userFavs;
    }

    // 2. Проверяем гостевой ключ или старый vk_favorites
    let res = tryParse('muzone_favs_guest');
    if (res.length > 0) return res;

    res = tryParse('vk_favorites');
    if (res.length > 0) return res;

    // 3. Предзагруженная автономная коллекция владельца (38 треков с прямыми CDN-ссылками)
    if (Array.isArray(userSeed.tracks) && userSeed.tracks.length > 0) {
      const seeded = sanitizeList(userSeed.tracks as Track[]);
      localStorage.setItem(key, JSON.stringify(seeded));
      return seeded;
    }
  } catch {}
  return [];
};

const safeCloudSet = (key: string, data: any) => {
  try {
    const tgCloud = (window as any).Telegram?.WebApp?.CloudStorage;
    if (!tgCloud || typeof tgCloud.setItem !== 'function') return;

    let str = JSON.stringify(data);
    if (str.length > 4000 && Array.isArray(data)) {
      const compact = data.slice(0, 30).map((item: any) => ({
        id: item.id,
        title: item.title,
        artist: item.artist,
        duration: item.duration,
        audioUrl: item.audioUrl,
        coverUrl: item.coverUrl,
      }));
      str = JSON.stringify(compact);
    }
    if (str.length <= 4096) {
      tgCloud.setItem(key, str, () => {});
    }
  } catch {}
};

const saveFavorites = (tracks: Track[], updateTimestamp = true) => {
  try {
    const key = getStorageKey();
    localStorage.setItem(key, JSON.stringify(tracks));
    localStorage.setItem('vk_favorites', JSON.stringify(tracks));
    safeCloudSet(key, tracks);
    if (updateTimestamp) {
      setLocalUpdatedAt(Date.now());
    }
  } catch {}
};

let syncLock = false;
export const syncFavoritesWithCloud = async (): Promise<number> => {
  if (syncLock) return 0;
  syncLock = true;
  try {
    let tgUser = resolveTelegramUser();
    if (!tgUser?.id) {
      const cached = localStorage.getItem('muzone_tg_user_cache_v1');
      if (cached) tgUser = JSON.parse(cached);
    }
    if (!tgUser?.id) return 0;

    const currentFavs = usePlayerStore.getState().favoriteTracks;
    const currentDislikes = usePlayerStore.getState().dislikedTracks;
    const currentHistory = usePlayerStore.getState().historyTracks;
    const clientUpdatedAt = getLocalUpdatedAt();
    let currentFriends = [];
    try {
      currentFriends = JSON.parse(localStorage.getItem('muzone_saved_friends_v1') || '[]');
    } catch {}

    const res = await apiFetch('/api/shared-favs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sync_favorites',
        user: tgUser,
        tracks: currentFavs.slice(0, 300),
        dislikedTracks: currentDislikes,
        historyTracks: currentHistory.slice(0, 50),
        playlists: usePlayerStore.getState().customPlaylists,
        friends: currentFriends,
        clientUpdatedAt,
      }),
    });

    if (!res.ok) return 0;
    const data = await res.json();
    if (data.ok) {
      if (Array.isArray(data.dislikedTracks)) {
        saveDislikes(data.dislikedTracks);
        usePlayerStore.setState({ dislikedTracks: data.dislikedTracks });
      }

      if (Array.isArray(data.historyTracks) && data.historyTracks.length > 0) {
        const localHist = usePlayerStore.getState().historyTracks;
        const histMap = new Map<string, Track>();
        for (const t of localHist) {
          if (t?.id) histMap.set(String(t.id), t);
        }
        for (const t of data.historyTracks) {
          if (t?.id && !histMap.has(String(t.id))) {
            histMap.set(String(t.id), t);
          }
        }
        const mergedHist = Array.from(histMap.values()).slice(0, 50);
        saveHistory(mergedHist);
        usePlayerStore.setState({ historyTracks: mergedHist });
      }

      // Cloud Handoff: подтягиваем последний игравший на другом устройстве трек, если сейчас плеер на паузе
      if (data.lastPlayedSession && data.lastPlayedSession.track && data.lastPlayedSession.track.id) {
        const state = usePlayerStore.getState();
        const serverSessTs = Number(data.lastPlayedSession.updatedAt) || 0;
        const localSessTs = Number(localStorage.getItem('muzone_last_session_ts') || 0);
        if (!state.isPlaying && (!state.currentTrack || serverSessTs > localSessTs)) {
          const handoffTrack = data.lastPlayedSession.track;
          const handoffTime = Number(data.lastPlayedSession.currentTime) || 0;
          try {
            localStorage.setItem('muzone_last_session_ts', String(serverSessTs));
          } catch {}
          if (!state.currentTrack || String(state.currentTrack.id) !== String(handoffTrack.id)) {
            const newQ = state.queue.some((t) => String(t.id) === String(handoffTrack.id))
              ? state.queue
              : [handoffTrack, ...state.queue];
            savePlaybackState({
              currentTrack: handoffTrack,
              queue: newQ,
              currentIndex: 0,
              currentTime: handoffTime,
            });
            usePlayerStore.setState({
              currentTrack: handoffTrack,
              queue: newQ,
              currentIndex: 0,
              currentTime: handoffTime,
              duration: Number(handoffTrack.duration) || 180,
            });
          }
        }
      }

      if (Array.isArray(data.tracks)) {
        const serverTracks = data.tracks.map((t: Track) => ({ ...t, isLiked: true }));
        const serverUpdatedAt = Number(data.updatedAt) || Date.now();
        setLocalUpdatedAt(serverUpdatedAt);

        const serverDislikedIds = new Set((data.dislikedTracks || []).map((d: any) => String(d.id)));

        // Безопасное объединение: новые удаленные треки с другого устройства и локальные лайки СВЕРХУ
        const currentLocal = usePlayerStore.getState().favoriteTracks;
        const serverIds = new Set(serverTracks.map((t: Track) => String(t.id)));
        const localIds = new Set(currentLocal.map((t: Track) => String(t.id)));

        const localOnly = currentLocal.filter((t: Track) => t?.id && !serverIds.has(String(t.id)) && !serverDislikedIds.has(String(t.id)));
        const serverOnly = serverTracks.filter((t: Track) => t?.id && !localIds.has(String(t.id)));

        const trackMap = new Map<string, Track>();

        // 1. Свежие треки с другого устройства СВЕРХУ
        for (const t of serverOnly) {
          if (t?.id && !trackMap.has(String(t.id))) {
            trackMap.set(String(t.id), { ...t, isLiked: true });
          }
        }

        // 2. Свежие локальные треки СВЕРХУ
        for (const t of localOnly) {
          if (t?.id && !trackMap.has(String(t.id))) {
            trackMap.set(String(t.id), { ...t, isLiked: true });
          }
        }

        // 3. Основной порядок треков сервера как первоисточника (при совпадении ID берём обновлённый audioUrl с сервера)
        const serverUrlMap = new Map<string, string>();
        for (const st of serverTracks) {
          if (st?.id && st.audioUrl) serverUrlMap.set(String(st.id), st.audioUrl);
        }

        for (const t of serverTracks) {
          if (t?.id && !trackMap.has(String(t.id))) {
            trackMap.set(String(t.id), { ...t, isLiked: true });
          }
        }

        const finalTracks = Array.from(trackMap.values())
          .map((t) => {
            const sUrl = serverUrlMap.get(String(t.id));
            if (sUrl && sUrl.includes('hitmoz') && t.audioUrl && t.audioUrl.includes('zaycevHash')) {
              return { ...t, audioUrl: sUrl };
            }
            return t;
          })
          .slice(0, 300);
        saveFavorites(finalTracks, false);
        usePlayerStore.setState({ favoriteTracks: finalTracks });
      }

      if (Array.isArray(data.playlists) && data.playlists.length > 0) {
        usePlayerStore.setState({ customPlaylists: data.playlists });
        try {
          localStorage.setItem(`muzone_playlists_${tgUser.id}`, JSON.stringify(data.playlists));
        } catch {}
      }

      if (Array.isArray(data.friends) && data.friends.length > 0) {
        try {
          localStorage.setItem('muzone_saved_friends_v1', JSON.stringify(data.friends));
        } catch {}
      }
      return usePlayerStore.getState().favoriteTracks.length;
    }
  } catch (err) {
    console.warn('Sync favorites error:', err);
  } finally {
    syncLock = false;
  }
  return 0;
};

interface PlaybackSession {
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  currentTime: number;
  isShuffle: boolean;
  repeatMode: RepeatMode;
}

const getPlaybackKey = (): string => {
  try {
    const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
    if (tgUser?.id) {
      return `muzone_session_${tgUser.id}`;
    }
    const cached = localStorage.getItem('muzone_tg_user_cache_v1');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.id) return `muzone_session_${parsed.id}`;
    }
  } catch {}
  return 'muzone_session_guest';
};

const loadPlaybackState = (): Partial<PlaybackSession> => {
  try {
    const key = getPlaybackKey();
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : {};
  } catch {
    return {};
  }
};

let lastSavedTime = 0;
const savePlaybackState = (session: Partial<PlaybackSession>) => {
  try {
    const key = getPlaybackKey();
    const existing = loadPlaybackState();
    const merged = { ...existing, ...session };
    localStorage.setItem(key, JSON.stringify(merged));
  } catch {}
};

export interface DislikedTrackItem {
  id: string;
  title: string;
  artist: string;
}

const getDislikesStorageKey = (): string => {
  try {
    const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
    if (tgUser?.id) {
      return `muzone_dislikes_${tgUser.id}`;
    }
    const cached = localStorage.getItem('muzone_tg_user_cache_v1');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.id) return `muzone_dislikes_${parsed.id}`;
    }
  } catch {}
  return 'muzone_dislikes_guest';
};

const loadDislikes = (): DislikedTrackItem[] => {
  try {
    const key = getDislikesStorageKey();
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
};

const saveDislikes = (dislikes: DislikedTrackItem[]) => {
  try {
    const key = getDislikesStorageKey();
    localStorage.setItem(key, JSON.stringify(dislikes));
    safeCloudSet(key, dislikes);
  } catch {}
};

export interface CustomPlaylist {
  id: string;
  title: string;
  createdAt: number;
  tracks: Track[];
}

const getPlaylistsStorageKey = (): string => {
  try {
    const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
    if (tgUser?.id) {
      return `muzone_playlists_${tgUser.id}`;
    }
    const cached = localStorage.getItem('muzone_tg_user_cache_v1');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.id) return `muzone_playlists_${parsed.id}`;
    }
  } catch {}
  return 'muzone_playlists_guest';
};

const loadCustomPlaylists = (): CustomPlaylist[] => {
  try {
    const key = getPlaylistsStorageKey();
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
};

const saveCustomPlaylists = (playlists: CustomPlaylist[]) => {
  try {
    const key = getPlaylistsStorageKey();
    localStorage.setItem(key, JSON.stringify(playlists));
    safeCloudSet(key, playlists);
  } catch {}
};

const getHistoryStorageKey = (): string => {
  try {
    const user = resolveTelegramUser();
    if (user?.id) return `muzone_history_${user.id}`;
    const cached = localStorage.getItem('muzone_tg_user_cache_v1');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.id) return `muzone_history_${parsed.id}`;
    }
  } catch {}
  return 'muzone_history_guest';
};

const loadHistory = (): Track[] => {
  try {
    const raw = localStorage.getItem(getHistoryStorageKey());
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveHistory = (tracks: Track[]) => {
  try {
    localStorage.setItem(getHistoryStorageKey(), JSON.stringify(tracks.slice(0, 50)));
  } catch {}
};

const syncPlaybackToCloud = (track: Track, currentTime: number = 0) => {
  try {
    let tgUser = resolveTelegramUser();
    if (!tgUser?.id) {
      const cached = localStorage.getItem('muzone_tg_user_cache_v1');
      if (cached) tgUser = JSON.parse(cached);
    }
    localStorage.setItem('muzone_last_session_ts', String(Date.now()));
    if (tgUser?.id && track?.id) {
      apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_playback',
          user: tgUser,
          userId: tgUser.id,
          track,
          currentTime,
        }),
      }).catch(() => {});
    }
  } catch {}
};

interface PlayerState {
  currentTrack: Track | null;
  isPlaying: boolean;
  queue: Track[];
  originalQueue: Track[];
  currentIndex: number;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  isFullScreenOpen: boolean;
  favoriteTracks: Track[];
  dislikedTracks: DislikedTrackItem[];
  historyTracks: Track[];
  playbackRate: number;
  cyclePlaybackRate: () => number;
  clearHistory: () => void;

  // Sleep Timer
  sleepTimerMinutes: number | null;
  sleepTimerEndTime: number | null;
  setSleepTimer: (minutes: number | null) => void;

  // Custom Playlists
  customPlaylists: CustomPlaylist[];
  createPlaylist: (title: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;

  // Offline Mode
  offlineTracks: Track[];
  offlineTrackIds: Set<string>;
  isOfflineSaved: (trackId: string) => boolean;
  saveTrackOffline: (track: Track) => Promise<boolean>;
  removeTrackOffline: (trackId: string) => Promise<boolean>;
  loadOfflineTracks: () => Promise<void>;

  // Artist Profile
  selectedArtistName: string | null;
  openArtistProfile: (artist: string) => void;
  closeArtistProfile: () => void;

  // Equalizer
  isEqualizerOpen: boolean;
  setEqualizerOpen: (isOpen: boolean) => void;

  // Telegram Jam (Listen Together)
  isJamOpen: boolean;
  setJamOpen: (isOpen: boolean) => void;
  jamRoomId: string | null;
  isJamHost: boolean;
  jamParticipants: any[];
  startJamSession: (hostUser: any) => Promise<string>;
  joinJamSession: (roomId: string, user: any) => Promise<boolean>;
  leaveJamSession: () => void;
  updateJamRoom: (track: Track, isPlaying: boolean, currentTime: number) => void;

  // Моя Волна (Бесконечный умный поток)
  isWaveActive: boolean;
  waveMood: string;
  isWaveLoading: boolean;
  startWave: (mood?: string) => Promise<void>;
  setWaveMood: (mood: string) => Promise<void>;
  fetchMoreWaveTracks: () => Promise<void>;
  stopWave: () => void;

  // Actions
  playTrack: (track: Track, newQueue?: Track[]) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (time: number) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  isFavorite: (trackId: string) => boolean;
  toggleLike: (trackOrId: Track | string) => void;
  addFavoriteTracks: (newTracks: Track[]) => void;
  isDisliked: (trackOrId: Track | string) => boolean;
  dislikeTrack: (track: Track) => void;
  undislikeTrack: (trackId: string) => void;
  startRadioByTrack: (track: Track) => Promise<number>;
  setFullScreenOpen: (isOpen: boolean) => void;
  reloadUserCollection: () => void;
  updateTrackAudioUrl: (trackId: string, newAudioUrl: string) => void;
}

const savedPlayback = loadPlaybackState();

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: savedPlayback.currentTrack || null,
  isPlaying: false,
  queue:
    savedPlayback.queue && savedPlayback.queue.length > 0
      ? savedPlayback.queue
      : savedPlayback.currentTrack
      ? [savedPlayback.currentTrack]
      : [],
  originalQueue:
    savedPlayback.queue && savedPlayback.queue.length > 0
      ? savedPlayback.queue
      : savedPlayback.currentTrack
      ? [savedPlayback.currentTrack]
      : [],
  currentIndex:
    typeof savedPlayback.currentIndex === 'number'
      ? savedPlayback.currentIndex
      : savedPlayback.currentTrack
      ? 0
      : -1,
  currentTime: savedPlayback.currentTime || 0,
  duration: savedPlayback.currentTrack?.duration || 0,
  volume: 1,
  isMuted: false,
  isShuffle: !!savedPlayback.isShuffle,
  repeatMode: savedPlayback.repeatMode || 'off',
  isFullScreenOpen: false,
  isWaveActive: false,
  waveMood: 'taste',
  isWaveLoading: false,
  favoriteTracks: (() => {
    const favs = loadFavorites();
    setTimeout(() => {
      syncFavoritesWithCloud();
    }, 1200);
    return favs;
  })(),
  dislikedTracks: loadDislikes(),
  historyTracks: loadHistory(),
  playbackRate: 1.0,
  cyclePlaybackRate: () => {
    const current = get().playbackRate;
    const next = current === 1.0 ? 0.85 : current === 0.85 ? 1.15 : 1.0;
    set({ playbackRate: next });
    return next;
  },
  clearHistory: () => {
    saveHistory([]);
    set({ historyTracks: [] });
  },
  sleepTimerMinutes: null,
  sleepTimerEndTime: null,
  customPlaylists: loadCustomPlaylists(),

  // Offline Mode
  offlineTracks: [],
  offlineTrackIds: new Set<string>(),
  isOfflineSaved: (trackId: string) => get().offlineTrackIds.has(trackId),
  saveTrackOffline: async (track: Track) => {
    const ok = await audioCache.saveTrack(track);
    if (ok) {
      await get().loadOfflineTracks();
    }
    return ok;
  },
  removeTrackOffline: async (trackId: string) => {
    const ok = await audioCache.removeTrack(trackId);
    if (ok) {
      await get().loadOfflineTracks();
    }
    return ok;
  },
  loadOfflineTracks: async () => {
    const list = await audioCache.getAllSavedTracks();
    const ids = new Set(list.map((t) => t.id));
    set({ offlineTracks: list, offlineTrackIds: ids });
  },

  updateTrackAudioUrl: (trackId: string, newAudioUrl: string) => {
    if (!trackId || !newAudioUrl) return;
    const targetId = String(trackId);
    const { favoriteTracks, queue, originalQueue, currentTrack } = get();

    let favChanged = false;
    const updatedFavs = favoriteTracks.map((t) => {
      if (t && String(t.id) === targetId && t.audioUrl !== newAudioUrl) {
        favChanged = true;
        return { ...t, audioUrl: newAudioUrl };
      }
      return t;
    });

    if (favChanged) {
      saveFavorites(updatedFavs, true);
      syncFavoritesWithCloud();
    }

    const updateList = (list: Track[]) =>
      list.map((t) => (t && String(t.id) === targetId ? { ...t, audioUrl: newAudioUrl } : t));

    set({
      favoriteTracks: favChanged ? updatedFavs : favoriteTracks,
      queue: updateList(queue),
      originalQueue: updateList(originalQueue),
      currentTrack:
        currentTrack && String(currentTrack.id) === targetId
          ? { ...currentTrack, audioUrl: newAudioUrl }
          : currentTrack,
    });
  },

  // Artist Profile
  selectedArtistName: null,
  openArtistProfile: (artist: string) => set({ selectedArtistName: artist }),
  closeArtistProfile: () => set({ selectedArtistName: null }),

  // Equalizer
  isEqualizerOpen: false,
  setEqualizerOpen: (isOpen: boolean) => set({ isEqualizerOpen: isOpen }),

  // Telegram Jam
  isJamOpen: false,
  setJamOpen: (isOpen: boolean) => set({ isJamOpen: isOpen }),
  jamRoomId: null,
  isJamHost: false,
  jamParticipants: [],
  startJamSession: async (hostUser: any) => {
    const roomId = 'jam_' + Math.random().toString(36).substring(2, 9);
    set({ jamRoomId: roomId, isJamHost: true, jamParticipants: [] });
    apiFetch('/api/shared-favs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'jam_update',
        roomId,
        hostUser,
        track: get().currentTrack,
        isPlaying: get().isPlaying,
        currentTime: get().currentTime,
      }),
    }).catch(() => {});
    return roomId;
  },
  joinJamSession: async (roomId: string, user: any) => {
    try {
      const res = await apiFetch(`/api/shared-favs?action=jam_get&roomId=${encodeURIComponent(roomId)}`);
      const data = await res.json();
      if (data.ok && data.room) {
        set({
          jamRoomId: roomId,
          isJamHost: false,
          jamParticipants: data.room.participants || [],
        });
        apiFetch('/api/shared-favs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'jam_update',
            roomId,
            participant: user,
          }),
        }).catch(() => {});
        if (data.room.track) {
          get().playTrack(data.room.track);
        }
        return true;
      }
    } catch {}
    return false;
  },
  leaveJamSession: () => set({ jamRoomId: null, isJamHost: false, jamParticipants: [] }),
  updateJamRoom: (track: Track, isPlaying: boolean, currentTime: number) => {
    const { jamRoomId, isJamHost } = get();
    if (!jamRoomId || !isJamHost) return;
    apiFetch('/api/shared-favs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'jam_update',
        roomId: jamRoomId,
        track,
        isPlaying,
        currentTime,
      }),
    }).catch(() => {});
  },

  playTrack: (track, newQueue) => {
    const prevCurrentTrack = get().currentTrack;
    const rawQueue = newQueue || get().queue;
    // Очищаем очередь от пустышек без аудио
    const sanitizedQueue = rawQueue.filter(
      (t) => t && t.id && typeof t.audioUrl === 'string' && t.audioUrl.trim().length > 0
    );
    let finalQueue = sanitizedQueue.length > 0 ? [...sanitizedQueue] : [track];
    let index = finalQueue.findIndex((t) => String(t.id) === String(track.id));
    if (index === -1) {
      finalQueue = [track, ...finalQueue];
      index = 0;
    }
    const targetIndex = index;
    const isWave = track.album === 'Моя Волна' || track.album === 'MuzOne Волна';

    // Если у трека отсутствует ссылка на аудио (например, старый импорт), моментально находим рабочий стрим
    if (!track.audioUrl || !track.audioUrl.trim()) {
      api.search(`${track.artist} ${track.title}`).then((found) => {
        if (found.length > 0 && found[0].audioUrl) {
          const healed = { ...track, audioUrl: found[0].audioUrl, duration: found[0].duration || track.duration };
          get().playTrack(healed, finalQueue.map((t) => (String(t.id) === String(track.id) ? healed : t)));
        }
      }).catch(() => {});
    }

    savePlaybackState({
      currentTrack: track,
      queue: finalQueue,
      currentIndex: targetIndex,
      currentTime: 0,
    });

    const prevHist = get().historyTracks;
    const updatedHist = [track, ...prevHist.filter((h) => h && String(h.id) !== String(track.id))].slice(0, 50);
    saveHistory(updatedHist);
    syncPlaybackToCloud(track, 0);

    set({
      currentTrack: track,
      historyTracks: updatedHist,
      queue: finalQueue,
      originalQueue: newQueue ? [...finalQueue] : get().originalQueue.length > 0 ? get().originalQueue : [...finalQueue],
      isShuffle: newQueue ? false : get().isShuffle,
      currentIndex: targetIndex,
      isPlaying: true,
      currentTime: 0,
      isWaveActive: newQueue ? isWave : isWave ? true : get().isWaveActive,
    });

    // Если кликнули по уже играющему треку — принудительно перематываем HTML5 Audio в 0:00
    if (prevCurrentTrack && String(prevCurrentTrack.id) === String(track.id) && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('muzone:seek', { detail: { time: 0 } }));
    }
  },

  togglePlay: () => {
    set((state) => ({ isPlaying: !state.isPlaying }));
  },

  nextTrack: () => {
    const { queue, currentIndex, currentTrack, repeatMode, isWaveActive, fetchMoreWaveTracks } = get();
    if (queue.length === 0) return;

    if (repeatMode === 'one') {
      set({ currentTime: 0, isPlaying: true });
      savePlaybackState({ currentTime: 0 });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('muzone:seek', { detail: { time: 0 } }));
      }
      return;
    }

    // Всегда вычисляем реальную позицию текущего трека в очереди, чтобы избежать перескока через трек при мутациях очереди
    const actualIndex = currentTrack
      ? queue.findIndex((t) => t && String(t.id) === String(currentTrack.id))
      : currentIndex;
    const baseIndex = actualIndex !== -1 ? actualIndex : currentIndex;

    // Если активна Моя Волна и приближаемся к концу очереди (осталось <= 3 треков), заранее подгружаем следующую пачку
    if (isWaveActive && baseIndex >= queue.length - 4) {
      fetchMoreWaveTracks().catch(() => {});
    }

    let nextIndex = baseIndex + 1;
    let attempts = 0;
    while (attempts < queue.length) {
      if (nextIndex >= queue.length) {
        if (isWaveActive) {
          // Волна никогда не должна останавливаться!
          fetchMoreWaveTracks().then(() => {
            const freshQueue = get().queue;
            if (nextIndex < freshQueue.length) {
              const nextWaveTrack = freshQueue[nextIndex];
              savePlaybackState({
                currentTrack: nextWaveTrack,
                currentIndex: nextIndex,
                currentTime: 0,
              });
              const prevHist = get().historyTracks;
              const updatedHist = [
                nextWaveTrack,
                ...prevHist.filter((h) => h && String(h.id) !== String(nextWaveTrack.id)),
              ].slice(0, 50);
              saveHistory(updatedHist);
              syncPlaybackToCloud(nextWaveTrack, 0);
              set({
                currentIndex: nextIndex,
                currentTrack: nextWaveTrack,
                historyTracks: updatedHist,
                currentTime: 0,
                isPlaying: true,
              });
            }
          });
          return;
        }

        if (repeatMode === 'all') {
          nextIndex = 0;
        } else {
          set({ isPlaying: false });
          return;
        }
      }

      const candidate = queue[nextIndex];
      if (candidate && candidate.audioUrl && candidate.audioUrl.trim()) {
        break;
      }
      nextIndex++;
      attempts++;
    }

    const nextTrackItem = queue[nextIndex];
    if (!nextTrackItem) return;

    const prevTrackId = currentTrack ? String(currentTrack.id) : null;

    savePlaybackState({
      currentTrack: nextTrackItem,
      currentIndex: nextIndex,
      currentTime: 0,
    });

    const prevHist = get().historyTracks;
    const updatedHist = [
      nextTrackItem,
      ...prevHist.filter((h) => h && String(h.id) !== String(nextTrackItem.id)),
    ].slice(0, 50);
    saveHistory(updatedHist);
    syncPlaybackToCloud(nextTrackItem, 0);

    set({
      currentIndex: nextIndex,
      currentTrack: nextTrackItem,
      historyTracks: updatedHist,
      currentTime: 0,
      isPlaying: true,
    });

    if (prevTrackId && prevTrackId === String(nextTrackItem.id) && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('muzone:seek', { detail: { time: 0 } }));
    }
  },

  prevTrack: () => {
    const { queue, currentIndex, currentTrack, currentTime } = get();
    if (queue.length === 0) return;

    // Если трек играет уже дольше 3 секунд (или в очереди всего 1 трек) — кнопка «Назад» сначала перематывает в начало (0:00)
    if (currentTime > 3 || queue.length === 1) {
      lastSavedTime = 0;
      savePlaybackState({ currentTime: 0 });
      set({ currentTime: 0, isPlaying: true });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('muzone:seek', { detail: { time: 0 } }));
      }
      return;
    }

    const actualIndex = currentTrack
      ? queue.findIndex((t) => t && String(t.id) === String(currentTrack.id))
      : currentIndex;
    const baseIndex = actualIndex !== -1 ? actualIndex : currentIndex;

    let prevIndex = baseIndex - 1;
    let attempts = 0;
    while (attempts < queue.length) {
      if (prevIndex < 0) {
        prevIndex = queue.length - 1;
      }
      const candidate = queue[prevIndex];
      if (candidate && candidate.audioUrl && candidate.audioUrl.trim()) {
        break;
      }
      prevIndex--;
      attempts++;
    }

    const prevTrackItem = queue[prevIndex];
    if (!prevTrackItem) return;

    savePlaybackState({
      currentTrack: prevTrackItem,
      currentIndex: prevIndex,
      currentTime: 0,
    });

    const prevHist = get().historyTracks;
    const updatedHist = [
      prevTrackItem,
      ...prevHist.filter((h) => h && String(h.id) !== String(prevTrackItem.id)),
    ].slice(0, 50);
    saveHistory(updatedHist);
    syncPlaybackToCloud(prevTrackItem, 0);

    set({
      currentIndex: prevIndex,
      currentTrack: prevTrackItem,
      historyTracks: updatedHist,
      currentTime: 0,
      isPlaying: true,
    });
  },

  seek: (time) => {
    lastSavedTime = time;
    savePlaybackState({ currentTime: time });
    set({ currentTime: time });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('muzone:seek', { detail: { time } }));
    }
  },

  setCurrentTime: (time) => {
    if (Math.abs(time - lastSavedTime) >= 2) {
      lastSavedTime = time;
      savePlaybackState({ currentTime: time });
    }
    set({ currentTime: time });
  },

  setDuration: (duration) => {
    set({ duration });
  },

  setVolume: (volume) => {
    set({ volume, isMuted: volume === 0 });
  },

  toggleShuffle: () => {
    const { isShuffle, originalQueue, queue, currentTrack } = get();
    const baseOrig = originalQueue.length > 0 ? originalQueue : queue;
    if (!isShuffle) {
      // Включаем Shuffle
      const shuffled = [...baseOrig].sort(() => Math.random() - 0.5);
      if (currentTrack) {
        // Текущий трек держим первым
        const filtered = shuffled.filter((t) => String(t.id) !== String(currentTrack.id));
        const newQueue = [currentTrack, ...filtered];
        set({ isShuffle: true, queue: newQueue, originalQueue: baseOrig, currentIndex: 0 });
      } else {
        set({ isShuffle: true, queue: shuffled, originalQueue: baseOrig });
      }
    } else {
      // Выключаем Shuffle, возвращаем исходный порядок
      const index = baseOrig.findIndex((t) => currentTrack && String(t.id) === String(currentTrack.id));
      set({
        isShuffle: false,
        queue: [...baseOrig],
        currentIndex: index !== -1 ? index : 0,
      });
    }
    savePlaybackState({ isShuffle: !isShuffle });
  },

  toggleRepeat: () => {
    const modes: RepeatMode[] = ['off', 'all', 'one'];
    const current = get().repeatMode;
    const nextMode = modes[(modes.indexOf(current) + 1) % modes.length];
    savePlaybackState({ repeatMode: nextMode });
    set({ repeatMode: nextMode });
  },

  isFavorite: (trackId) => {
    if (!trackId) return false;
    const target = String(trackId);
    return get().favoriteTracks.some((t) => t && String(t.id) === target);
  },

  toggleLike: (trackOrId) => {
    const { favoriteTracks, dislikedTracks, queue, originalQueue, currentTrack } = get();

    let trackToToggle: Track | undefined;
    let targetId: string;

    if (typeof trackOrId === 'string') {
      targetId = String(trackOrId);
      trackToToggle =
        favoriteTracks.find((t) => t && String(t.id) === targetId) ||
        (currentTrack && String(currentTrack.id) === targetId ? currentTrack : undefined) ||
        queue.find((t) => t && String(t.id) === targetId) ||
        originalQueue.find((t) => t && String(t.id) === targetId);
    } else if (trackOrId && trackOrId.id) {
      targetId = String(trackOrId.id);
      trackToToggle = trackOrId;
    } else {
      return;
    }

    const isCurrentlyLiked = favoriteTracks.some((t) => t && String(t.id) === targetId);
    let newFavorites: Track[];

    if (isCurrentlyLiked) {
      newFavorites = favoriteTracks.filter((t) => t && String(t.id) !== targetId);
    } else if (trackToToggle) {
      const cleanTrack: Track = {
        id: targetId,
        title: trackToToggle.title || 'Без названия',
        artist: trackToToggle.artist || 'Неизвестный исполнитель',
        duration: Number(trackToToggle.duration) || 180,
        audioUrl: trackToToggle.audioUrl || '',
        coverUrl: trackToToggle.coverUrl || '',
        isLiked: true,
      };
      // Новый лайкнутый трек моментально ставится САМЫМ ПЕРВЫМ в коллекцию!
      newFavorites = [cleanTrack, ...favoriteTracks.filter((t) => t && String(t.id) !== targetId)];
    } else {
      newFavorites = favoriteTracks;
    }

    saveFavorites(newFavorites, true);

    const nextLikedState = !isCurrentlyLiked;
    const updateLikes = (tracks: Track[]) =>
      tracks.map((t) => (t && String(t.id) === targetId ? { ...t, isLiked: nextLikedState } : t));

    // Если трек добавляется в лайки, автоматически убираем его из дизлайков
    let updatedDislikes = dislikedTracks;
    if (nextLikedState && dislikedTracks.some((d: DislikedTrackItem) => d.id === targetId)) {
      updatedDislikes = dislikedTracks.filter((d: DislikedTrackItem) => d.id !== targetId);
      saveDislikes(updatedDislikes);
    }

    set({
      favoriteTracks: newFavorites,
      dislikedTracks: updatedDislikes,
      queue: updateLikes(queue),
      originalQueue: updateLikes(originalQueue),
      currentTrack:
        currentTrack && String(currentTrack.id) === targetId
          ? { ...currentTrack, isLiked: nextLikedState }
          : currentTrack,
    });

    // Атомарная отправка на сервер для мгновенной синхронизации на всех устройствах
    try {
      let tgUser = resolveTelegramUser();
      if (!tgUser?.id) {
        const cached = localStorage.getItem('muzone_tg_user_cache_v1');
        if (cached) tgUser = JSON.parse(cached);
      }
      if (tgUser?.id) {
        apiFetch('/api/shared-favs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'toggle_like',
            user: tgUser,
            trackId: targetId,
            track: trackToToggle || { id: targetId },
            isLiked: nextLikedState,
            tracks: newFavorites.slice(0, 300),
          }),
        })
          .then((r) => r.json())
          .then((data) => {
            if (data?.ok && data.updatedAt) {
              setLocalUpdatedAt(Number(data.updatedAt));
            }
          })
          .catch(() => {});
      }
    } catch {}
  },

  addFavoriteTracks: (newTracks) => {
    const { favoriteTracks } = get();
    const existingIds = new Set(favoriteTracks.map((t) => t.id));
    const toAdd = newTracks
      .filter((t) => !existingIds.has(t.id))
      .map((t) => ({ ...t, isLiked: true }));

    if (toAdd.length === 0) return;

    const merged = [...toAdd, ...favoriteTracks];
    saveFavorites(merged, true);
    set({ favoriteTracks: merged });
    syncFavoritesWithCloud();
  },

  isDisliked: (trackOrId) => {
    const { dislikedTracks } = get();
    if (!dislikedTracks || dislikedTracks.length === 0) return false;
    if (typeof trackOrId === 'string') {
      return dislikedTracks.some((d) => String(d.id) === String(trackOrId));
    }
    const cleanTitle = (trackOrId.title || '').trim().toLowerCase();
    const cleanArtist = (trackOrId.artist || '').trim().toLowerCase();
    return dislikedTracks.some(
      (d) =>
        String(d.id) === String(trackOrId.id) ||
        (cleanTitle.length > 0 &&
          cleanArtist.length > 0 &&
          (d.title || '').trim().toLowerCase() === cleanTitle &&
          (d.artist || '').trim().toLowerCase() === cleanArtist)
    );
  },

  dislikeTrack: (track) => {
    const {
      dislikedTracks,
      favoriteTracks,
      currentTrack,
      currentIndex,
      queue,
      originalQueue,
      isWaveActive,
      fetchMoreWaveTracks,
    } = get();
    const isAlready = get().isDisliked(track);
    if (isAlready) return;

    const cleanTitle = (track.title || '').trim().toLowerCase();
    const cleanArtist = (track.artist || '').trim().toLowerCase();
    const isSameTrack = (t?: { id?: string; title?: string; artist?: string } | null) => {
      if (!t) return false;
      if (String(t.id) === String(track.id)) return true;
      return (
        cleanTitle.length > 0 &&
        cleanArtist.length > 0 &&
        (t.title || '').trim().toLowerCase() === cleanTitle &&
        (t.artist || '').trim().toLowerCase() === cleanArtist
      );
    };

    const newDislikes: DislikedTrackItem[] = [
      { id: String(track.id), title: track.title, artist: track.artist },
      ...dislikedTracks,
    ];
    saveDislikes(newDislikes);

    // Удаляем из Избранного, если он там был
    const updatedFavs = favoriteTracks.filter((t) => !isSameTrack(t));
    if (updatedFavs.length !== favoriteTracks.length) {
      saveFavorites(updatedFavs, true);
    }

    // Запоминаем позицию дизлайкнутого трека ДО удаления из очереди
    const dislikedIdx = queue.findIndex((t) => isSameTrack(t));
    const isCurrentDisliked = isSameTrack(currentTrack);

    // Удаляем из текущей очереди
    const updatedQueue = queue.filter((t) => !isSameTrack(t));
    const updatedOrig = originalQueue.filter((t) => !isSameTrack(t));

    // Мгновенная отправка дизлайка в Cloudflare KV на сервер
    try {
      let tgUser = resolveTelegramUser();
      if (!tgUser?.id) {
        const cached = localStorage.getItem('muzone_tg_user_cache_v1');
        if (cached) tgUser = JSON.parse(cached);
      }
      if (tgUser?.id) {
        apiFetch('/api/shared-favs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'toggle_dislike',
            user: tgUser,
            userId: tgUser.id,
            trackId: String(track.id),
            track,
            isDisliked: true,
            dislikedTracks: newDislikes,
          }),
        }).catch(() => {});
      }
    } catch {}

    // Если дизлайкнули текущий играющий трек — следующий по очереди трек УЖЕ сместился на индекс dislikedIdx!
    // Ни в коем случае не вызываем nextTrack() поверх урезанной очереди, чтобы не перескакивать через один трек.
    if (isCurrentDisliked) {
      if (updatedQueue.length === 0) {
        set({
          dislikedTracks: newDislikes,
          favoriteTracks: updatedFavs,
          queue: updatedQueue,
          originalQueue: updatedOrig,
          currentTrack: null,
          currentIndex: -1,
          isPlaying: false,
          currentTime: 0,
        });
        if (isWaveActive) {
          fetchMoreWaveTracks().then(() => {
            const freshQueue = get().queue;
            if (freshQueue.length > 0) {
              get().playTrack(freshQueue[0], freshQueue);
            }
          }).catch(() => {});
        }
        return;
      }

      const baseTargetIdx = dislikedIdx !== -1 ? dislikedIdx : currentIndex;
      const nextIdx = baseTargetIdx < updatedQueue.length ? Math.max(0, baseTargetIdx) : 0;
      const nextTrackItem = updatedQueue[nextIdx];

      if (isWaveActive && nextIdx >= updatedQueue.length - 4) {
        fetchMoreWaveTracks().catch(() => {});
      }

      savePlaybackState({
        currentTrack: nextTrackItem,
        queue: updatedQueue,
        currentIndex: nextIdx,
        currentTime: 0,
      });

      const prevHist = get().historyTracks;
      const updatedHist = [
        nextTrackItem,
        ...prevHist.filter((h) => h && String(h.id) !== String(nextTrackItem.id)),
      ].slice(0, 50);
      saveHistory(updatedHist);
      syncPlaybackToCloud(nextTrackItem, 0);

      set({
        dislikedTracks: newDislikes,
        favoriteTracks: updatedFavs,
        queue: updatedQueue,
        originalQueue: updatedOrig,
        currentTrack: nextTrackItem,
        currentIndex: nextIdx,
        historyTracks: updatedHist,
        currentTime: 0,
        isPlaying: true,
      });
    } else {
      // Если дизлайкнули другой трек в списке — корректируем currentIndex, чтобы он не сбился
      const newCurrentIdx = currentTrack
        ? updatedQueue.findIndex((t) => String(t.id) === String(currentTrack.id))
        : currentIndex;
      set({
        dislikedTracks: newDislikes,
        favoriteTracks: updatedFavs,
        queue: updatedQueue,
        originalQueue: updatedOrig,
        currentIndex: newCurrentIdx !== -1 ? newCurrentIdx : currentIndex,
      });
    }
  },

  undislikeTrack: (trackId) => {
    const { dislikedTracks } = get();
    const updated = dislikedTracks.filter((d) => String(d.id) !== String(trackId));
    saveDislikes(updated);
    set({ dislikedTracks: updated });

    // Отправка отмены дизлайка в Cloudflare KV
    try {
      let tgUser = resolveTelegramUser();
      if (!tgUser?.id) {
        const cached = localStorage.getItem('muzone_tg_user_cache_v1');
        if (cached) tgUser = JSON.parse(cached);
      }
      if (tgUser?.id) {
        apiFetch('/api/shared-favs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'toggle_dislike',
            user: tgUser,
            userId: tgUser.id,
            trackId,
            isDisliked: false,
            dislikedTracks: updated,
          }),
        }).catch(() => {});
      }
    } catch {}
  },

  setSleepTimer: (minutes) => {
    if (minutes === null) {
      set({ sleepTimerMinutes: null, sleepTimerEndTime: null });
    } else if (minutes === -1) {
      set({ sleepTimerMinutes: -1, sleepTimerEndTime: null });
    } else {
      const endTime = Date.now() + minutes * 60 * 1000;
      set({ sleepTimerMinutes: minutes, sleepTimerEndTime: endTime });
    }
  },

  createPlaylist: (title) => {
    const { customPlaylists } = get();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const newPlaylist: CustomPlaylist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      title: cleanTitle,
      createdAt: Date.now(),
      tracks: [],
    };
    const updated = [newPlaylist, ...customPlaylists];
    saveCustomPlaylists(updated);
    set({ customPlaylists: updated });
  },

  deletePlaylist: (playlistId) => {
    const { customPlaylists } = get();
    const updated = customPlaylists.filter((p) => p.id !== playlistId);
    saveCustomPlaylists(updated);
    set({ customPlaylists: updated });
  },

  addTrackToPlaylist: (playlistId, track) => {
    const { customPlaylists } = get();
    const updated = customPlaylists.map((p) => {
      if (p.id === playlistId) {
        if (p.tracks.some((t) => t.id === track.id)) return p;
        return { ...p, tracks: [...p.tracks, track] };
      }
      return p;
    });
    saveCustomPlaylists(updated);
    set({ customPlaylists: updated });
  },

  removeTrackFromPlaylist: (playlistId, trackId) => {
    const { customPlaylists } = get();
    const updated = customPlaylists.map((p) => {
      if (p.id === playlistId) {
        return { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) };
      }
      return p;
    });
    saveCustomPlaylists(updated);
    set({ customPlaylists: updated });
  },

  startRadioByTrack: async (track: Track) => {
    const { playTrack, isDisliked } = get();
    const mainArtist = track.artist.split(/[,&/]|feat\.|ft\./i)[0].trim();
    const cleanTitle = track.title.replace(/\(.*?\)/g, '').replace(/\[.*?\]/g, '').trim();

    const searchQueries = [
      mainArtist,
      `${mainArtist} ${cleanTitle}`,
      track.artist,
    ].filter((q) => q.length > 1);

    const results = await Promise.allSettled(
      searchQueries.map((q) => api.search(q))
    );

    const foundTracks: Track[] = [];
    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        foundTracks.push(...r.value);
      }
    }

    const uniqueMap = new Map<string, Track>();
    for (const t of foundTracks) {
      if (!uniqueMap.has(t.id) && t.id !== track.id && !isDisliked(t)) {
        uniqueMap.set(t.id, { ...t, album: `Радио: ${track.title}` });
      }
    }

    const similar = Array.from(uniqueMap.values()).sort(() => Math.random() - 0.5).slice(0, 30);
    const radioQueue = [{ ...track, album: `Радио: ${track.title}` }, ...similar];

    playTrack(track, radioQueue);
    return radioQueue.length;
  },

  setFullScreenOpen: (isOpen) => {
    set({ isFullScreenOpen: isOpen });
  },

  reloadUserCollection: () => {
    const favs = loadFavorites();
    const dislikes = loadDislikes();
    const playlists = loadCustomPlaylists();
    const history = loadHistory();
    set({
      favoriteTracks: favs,
      dislikedTracks: dislikes,
      customPlaylists: playlists,
      historyTracks: history,
    });
    // Запускаем двустороннюю синхронизацию с облаком
    syncFavoritesWithCloud();
  },

  startWave: async (mood?: string) => {
    const targetMood = mood || get().waveMood || 'taste';
    set({ isWaveLoading: true, waveMood: targetMood, isWaveActive: true });

    let savedWaveSettings: { language?: string; era?: string; character?: string } = {};
    try {
      const u = resolveTelegramUser();
      const key = u?.id ? `muzone_wave_${u.id}` : 'muzone_wave_guest';
      const raw = localStorage.getItem(key);
      if (raw) savedWaveSettings = JSON.parse(raw);
    } catch {}

    try {
      const { favoriteTracks, isDisliked } = get();
      const waveQueue = await generateSmartRecommendations({
        favoriteTracks,
        settings: {
          mood: targetMood === 'taste' ? 'lyric' : targetMood,
          character: targetMood === 'taste' ? 'taste' : (savedWaveSettings.character || 'taste'),
          language: savedWaveSettings.language || 'all',
          era: savedWaveSettings.era || '2026',
        },
        isDisliked,
        limit: 30,
      });

      const taggedQueue = waveQueue.map((t) => ({ ...t, album: 'Моя Волна' }));

      if (taggedQueue.length > 0) {
        get().playTrack(taggedQueue[0], taggedQueue);
        set({ isWaveActive: true, isWaveLoading: false });
      } else if (favoriteTracks.length > 0) {
        const fallback = favoriteTracks.map((t) => ({ ...t, album: 'Моя Волна' }));
        get().playTrack(fallback[0], fallback);
        set({ isWaveActive: true, isWaveLoading: false });
      } else {
        set({ isWaveLoading: false });
      }
    } catch (e) {
      console.warn('startWave error:', e);
      set({ isWaveLoading: false });
    }
  },

  setWaveMood: async (mood: string) => {
    set({ waveMood: mood });
    await get().startWave(mood);
  },

  fetchMoreWaveTracks: async () => {
    const { isWaveLoading, queue, favoriteTracks, waveMood, isDisliked } = get();
    if (isWaveLoading) return;
    set({ isWaveLoading: true });

    let savedWaveSettings: { language?: string; era?: string; character?: string } = {};
    try {
      const u = resolveTelegramUser();
      const key = u?.id ? `muzone_wave_${u.id}` : 'muzone_wave_guest';
      const raw = localStorage.getItem(key);
      if (raw) savedWaveSettings = JSON.parse(raw);
    } catch {}

    try {
      const moreTracks = await generateSmartRecommendations({
        favoriteTracks,
        settings: {
          mood: waveMood === 'taste' ? 'lyric' : waveMood,
          character: waveMood === 'taste' ? 'taste' : (savedWaveSettings.character || 'taste'),
          language: savedWaveSettings.language || 'all',
          era: savedWaveSettings.era || '2026',
        },
        isDisliked,
        limit: 20,
      });

      const existingIds = new Set(queue.map((t) => t.id));
      const freshTracks = moreTracks
        .filter((t) => !existingIds.has(t.id))
        .map((t) => ({ ...t, album: 'Моя Волна' }));

      if (freshTracks.length > 0) {
        set((state) => ({
          queue: [...state.queue, ...freshTracks],
          originalQueue: [...state.originalQueue, ...freshTracks],
          isWaveLoading: false,
        }));
      } else {
        set({ isWaveLoading: false });
      }
    } catch (e) {
      console.warn('fetchMoreWaveTracks error:', e);
      set({ isWaveLoading: false });
    }
  },

  stopWave: () => {
    set({ isWaveActive: false });
  },
}));
