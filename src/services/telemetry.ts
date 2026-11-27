import { Track } from '../types/music';
import { usePlayerStore } from '../store/usePlayerStore';
import { resolveTelegramUser } from '../hooks/useTelegram';
import { apiFetch } from './api';

export const ADMIN_TELEGRAM_ID = 6745727305;

interface LocalTelemetry {
  firstSeenAt: number;
  playsCount: number;
  searchesCount: number;
  downloadsCount: number;
}

export function getActiveUser() {
  const tgUser = resolveTelegramUser();
  if (tgUser && tgUser.id) {
    return tgUser;
  }

  // Фолбэк для браузерного гостя (с постоянным ID в localStorage)
  try {
    let guestId = localStorage.getItem('muzone_guest_uid');
    if (!guestId) {
      guestId = `guest_${Math.floor(100000 + Math.random() * 900000)}`;
      localStorage.setItem('muzone_guest_uid', guestId);
    }
    return {
      id: guestId,
      first_name: 'Гость',
      last_name: '',
      username: '',
    };
  } catch {
    return { id: 'guest_0', first_name: 'Гость' };
  }
}

function getTelemetryKey(uid: string | number) {
  return `muzone_telemetry_${uid}`;
}

function loadLocalTelemetry(uid: string | number): LocalTelemetry {
  try {
    const raw = localStorage.getItem(getTelemetryKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        firstSeenAt: parsed.firstSeenAt || Date.now(),
        playsCount: parsed.playsCount || 0,
        searchesCount: parsed.searchesCount || 0,
        downloadsCount: parsed.downloadsCount || 0,
      };
    }
  } catch {}
  const initial: LocalTelemetry = {
    firstSeenAt: Date.now(),
    playsCount: 0,
    searchesCount: 0,
    downloadsCount: 0,
  };
  try {
    localStorage.setItem(getTelemetryKey(uid), JSON.stringify(initial));
  } catch {}
  return initial;
}

function saveLocalTelemetry(uid: string | number, data: LocalTelemetry) {
  try {
    localStorage.setItem(getTelemetryKey(uid), JSON.stringify(data));
  } catch {}
}

export const telemetry = {
  isAdmin(): boolean {
    try {
      const tgUser = resolveTelegramUser();
      if (tgUser && Number(tgUser.id) === ADMIN_TELEGRAM_ID) {
        return true;
      }
      const params = new URLSearchParams(window.location.search);
      if (params.get('admin') === String(ADMIN_TELEGRAM_ID)) {
        return true;
      }
    } catch {}
    return false;
  },

  async report(
    action: 'heartbeat' | 'play' | 'search' | 'download',
    payload?: { track?: Track; query?: string }
  ) {
    try {
      const user = getActiveUser();
      const local = loadLocalTelemetry(user.id);

      if (action === 'play') {
        local.playsCount += 1;
      } else if (action === 'search') {
        local.searchesCount += 1;
      } else if (action === 'download') {
        local.downloadsCount += 1;
      }
      saveLocalTelemetry(user.id, local);

      const storeState = usePlayerStore.getState();

      await apiFetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          user,
          telemetry: {
            firstSeenAt: local.firstSeenAt,
            playsCount: local.playsCount,
            searchesCount: local.searchesCount,
            downloadsCount: local.downloadsCount,
            favoritesCount: storeState.favoriteTracks.length,
            playlistsCount: storeState.customPlaylists.length,
            dislikesCount: storeState.dislikedTracks.length,
            isPlaying: storeState.isPlaying,
            currentTrack: storeState.currentTrack
              ? {
                  title: storeState.currentTrack.title,
                  artist: storeState.currentTrack.artist,
                  coverUrl: storeState.currentTrack.coverUrl,
                }
              : null,
          },
          payload,
        }),
      });
    } catch {}
  },

  sendHeartbeat() {
    return this.report('heartbeat');
  },

  trackPlay(track: Track) {
    return this.report('play', { track });
  },

  trackSearch(query: string) {
    return this.report('search', { query });
  },

  trackDownload(track: Track) {
    return this.report('download', { track });
  },
};
