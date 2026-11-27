import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Track } from '../types/music';
import userSeed from '../mock/userSeed.json';
import chartSeed from '../mock/chartSeed.json';

/**
 * URL прокси-функции Yandex Cloud Functions:
 * https://functions.yandexcloud.net/<FUNCTION_ID>
 * Можно задать через VITE_YANDEX_PROXY_URL при сборке или в настройках профиля в приложении.
 */
const DEFAULT_YANDEX_PROXY_URL = (import.meta as any).env?.VITE_YANDEX_PROXY_URL || '';
const PROXY_STORAGE_KEY = 'muzone_yc_proxy_url';

// TTL кэша в localStorage — 30 минут (Шаг 3.2 ТЗ)
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_PREFIX = 'muzone_cache_v2_';

const ZAYCEV_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'ru-RU,ru;q=0.9',
  Referer: 'https://zaycev.net/',
};

export function isCloudflarePagesHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.pages.dev');
}

export function getYandexProxyUrl(): string {
  try {
    const custom = localStorage.getItem(PROXY_STORAGE_KEY);
    if (custom && custom.trim().startsWith('http')) {
      return custom.trim();
    }
  } catch {}
  if (DEFAULT_YANDEX_PROXY_URL && DEFAULT_YANDEX_PROXY_URL.startsWith('http')) {
    return DEFAULT_YANDEX_PROXY_URL;
  }
  // Для локального запуска (npm run dev / npm run preview) используем встроенный локальный эмулятор yandex-proxy
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    !Capacitor.isNativePlatform()
  ) {
    const base = (import.meta as any).env?.BASE_URL || '/muzone/';
    return `${window.location.origin}${base.endsWith('/') ? base : `${base}/`}yc-proxy`;
  }
  return '';
}

export function setYandexProxyUrl(url: string): void {
  try {
    const clean = url.trim();
    if (!clean) {
      localStorage.removeItem(PROXY_STORAGE_KEY);
    } else if (/^[a-z0-9]{15,30}$/i.test(clean)) {
      // Если ввели только FUNCTION_ID, автоматически формируем полный URL Yandex Cloud Functions
      localStorage.setItem(PROXY_STORAGE_KEY, `https://functions.yandexcloud.net/${clean}`);
    } else {
      localStorage.setItem(PROXY_STORAGE_KEY, clean);
    }
  } catch {}
}

export const getApiBase = (): string => {
  return getYandexProxyUrl();
};

/**
 * Чтение из локального кэша с проверкой TTL 30 минут
 */
function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.data) {
      return parsed.data as T;
    }
  } catch {}
  return null;
}

/**
 * Запись в локальный кэш с TTL 30 минут
 */
function writeCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({
        ts: Date.now(),
        data,
      })
    );
  } catch {}
}

/**
 * Извлекает прямой URL аудиофайла из устаревших форматов (/api/stream?streamUrl=...)
 */
export function normalizeDirectAudioUrl(audioUrl?: string): string {
  if (!audioUrl || typeof audioUrl !== 'string') return '';
  // На хосте с собственными функциями (/api/stream) оставляем стрим-прокси как есть
  if (isCloudflarePagesHost() && audioUrl.startsWith('/api/stream')) {
    return audioUrl;
  }
  if (audioUrl.startsWith('http://') || audioUrl.startsWith('https://') || audioUrl.startsWith('blob:')) {
    return audioUrl;
  }
  if (audioUrl.startsWith('zaycev://')) {
    return audioUrl;
  }
  try {
    const qIdx = audioUrl.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(audioUrl.slice(qIdx + 1));
      const directStream = params.get('streamUrl');
      if (directStream && directStream.startsWith('http')) {
        return directStream;
      }
      const zHash = params.get('zaycevHash');
      if (zHash) {
        return `zaycev://${zHash}?id=${params.get('trackId') || ''}&q=${encodeURIComponent(params.get('q') || '')}`;
      }
    }
  } catch {}
  return audioUrl;
}

/**
 * Разрешает прямую ссылку на MP3 с CDN Zaycev.net (https://dl.zaycev.net/...)
 * с кэшированием на 30 минут.
 * - На Android APK: напрямую через CapacitorHttp к zaycev.net
 * - На iOS PWA / Web: через Yandex Cloud Functions
 */
export async function resolveDirectStreamUrl(
  urlOrHash?: string,
  track?: { id?: string; artist?: string; title?: string; audioUrl?: string } | null
): Promise<string> {
  const normalized = normalizeDirectAudioUrl(urlOrHash || track?.audioUrl);
  if (!normalized) return '';
  if (normalized.startsWith('blob:')) return normalized;

  // Если это уже прямой MP3 URL (например, dl.zaycev.net или ruz.hitmoz.org) — играем напрямую!
  if (
    (normalized.startsWith('http://') || normalized.startsWith('https://')) &&
    !normalized.includes('/api/stream') &&
    !normalized.includes('api.soundcloud.com')
  ) {
    return normalized;
  }

  let hash = '';
  let fallbackQ = track ? `${track.artist || ''} ${track.title || ''}`.trim() : '';

  if (normalized.startsWith('zaycev://')) {
    const withoutProto = normalized.slice('zaycev://'.length);
    const [h, qs] = withoutProto.split('?');
    hash = h || '';
    if (qs) {
      const p = new URLSearchParams(qs);
      if (!fallbackQ && p.get('q')) fallbackQ = p.get('q') || '';
    }
  }

  const cacheKey = `stream_${hash || fallbackQ}`;
  const cachedUrl = readCache<string>(cacheKey);
  if (cachedUrl && cachedUrl.startsWith('http')) {
    return cachedUrl;
  }

  // 1. Android APK (Capacitor): прямой запрос с телефона к zaycev.net через нативный CapacitorHttp
  if (Capacitor.isNativePlatform()) {
    if (hash) {
      try {
        const res = await CapacitorHttp.get({
          url: `https://zaycev.net/api/external/track/play/${encodeURIComponent(hash)}`,
          headers: ZAYCEV_HEADERS,
        });
        const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        if (data?.url && typeof data.url === 'string' && data.url.startsWith('http')) {
          writeCache(cacheKey, data.url);
          return data.url;
        }
      } catch {}
    }
    if (fallbackQ) {
      const hitmozTracks = await searchHitmozNative(fallbackQ);
      if (hitmozTracks.length > 0 && hitmozTracks[0].audioUrl) {
        writeCache(cacheKey, hitmozTracks[0].audioUrl);
        return hitmozTracks[0].audioUrl;
      }
    }
  }

  // 2. iOS PWA / Web-браузер: запрос метаданных ссылки через Yandex Cloud Functions
  const proxyUrl = getYandexProxyUrl();
  if (proxyUrl) {
    try {
      const sep = proxyUrl.includes('?') ? '&' : '?';
      const target = `${proxyUrl}${sep}action=resolve&hash=${encodeURIComponent(hash)}&q=${encodeURIComponent(
        fallbackQ
      )}`;
      const res = await fetch(target);
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.url && data.url.startsWith('http')) {
          writeCache(cacheKey, data.url);
          return data.url;
        }
      }
    } catch {}
  }

  return normalized.startsWith('http') ? normalized : '';
}

/**
 * Универсальный адаптер для запросов синхронизации (/api/shared-favs, /api/auth-code, /api/lyrics, /api/stats).
 * Если задан Yandex Cloud Proxy — отправляет запрос в Яндекс.Облако.
 * Если прокси не задан — выполняет операцию автономно в localStorage без ошибок и без запросов к Cloudflare!
 */
export const apiFetch = async (path: string, init?: RequestInit): Promise<Response> => {
  if (isCloudflarePagesHost()) {
    return fetch(path, init);
  }
  const proxyUrl = getYandexProxyUrl();

  let bodyObj: any = {};
  if (init?.body && typeof init.body === 'string') {
    try {
      bodyObj = JSON.parse(init.body);
    } catch {}
  }

  // Преобразуем старые пути /api/... в параметры action для Yandex Cloud Function
  if (proxyUrl) {
    try {
      const urlObj = new URL(path, 'http://localhost');
      const params = new URLSearchParams(urlObj.search);

      if (urlObj.pathname.includes('/api/auth-code') && !params.has('action')) {
        params.set('action', 'auth_code');
      } else if (urlObj.pathname.includes('/api/lyrics') && !params.has('action')) {
        params.set('action', 'lyrics');
      } else if (urlObj.pathname.includes('/api/shared-favs') && !params.has('action') && !bodyObj.action) {
        params.set('action', init?.method === 'POST' ? 'sync_favorites' : 'get_profile');
      } else if (urlObj.pathname.includes('/api/stats')) {
        // Не тратим лимит вызовов Yandex Cloud Functions на фоновые пинги статистики
        return new Response(JSON.stringify({ ok: true, local: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const qs = params.toString();
      const sep = proxyUrl.includes('?') ? '&' : '?';
      const targetUrl = qs ? `${proxyUrl}${sep}${qs}` : proxyUrl;
      return await fetch(targetUrl, init);
    } catch {}
  }

  // Автономный локальный режим (когда FUNCTION_ID еще не задан или нет сети)
  if (path.includes('/api/lyrics')) {
    try {
      const u = new URL(path, 'http://localhost');
      const artist = u.searchParams.get('artist') || '';
      const title = u.searchParams.get('title') || '';
      const lrcRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(`${artist} ${title}`.trim())}`
      );
      if (lrcRes.ok) {
        const list = await lrcRes.json();
        if (Array.isArray(list) && list.length > 0) {
          return new Response(
            JSON.stringify({
              ok: true,
              plainLyrics: list[0].plainLyrics || null,
              syncedLyrics: list[0].syncedLyrics || null,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }
    } catch {}
    return new Response(JSON.stringify({ ok: false, error: 'Текст для этого трека пока не найден.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (path.includes('/api/shared-favs')) {
    const localFavs = JSON.parse(
      localStorage.getItem('muzone_favs_6745727305') ||
        localStorage.getItem('vk_favorites') ||
        JSON.stringify(userSeed.tracks || [])
    );
    const localDislikes = JSON.parse(
      localStorage.getItem('muzone_dislikes_6745727305') || JSON.stringify(userSeed.dislikedTracks || [])
    );
    return new Response(
      JSON.stringify({
        ok: true,
        tracks: localFavs,
        dislikedTracks: localDislikes,
        profile: {
          ...userSeed,
          tracks: localFavs,
          dislikedTracks: localDislikes,
        },
        updatedAt: Date.now(),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return new Response(JSON.stringify({ ok: true, local: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

const UKR_LETTERS = /[іїєґІЇЄҐ]/;
const UKR_APOSTROPHE = /[а-яёіїєґ]['’`][а-яёіїєґ]/i;
const UKR_WORDS =
  /(?<![а-яёіїєґa-z0-9])(кохання|додому|чому|навіщо|разом|назавжди|пісня|зачекай|сльози|долоні|думки|відпусти|не відпускай|україна|українськ|океан ельзи|океан эльзы|бумбокс|kazka|yaktak|shumei|cheev|jerry heil|alyona alyona|антитіла|антитела|оля полякова|анна трінчер|анна тринчер|wellboy|sadsvit|kalush|skofka|dorofeeva|надя дорофеева|артем пивоваров|parfeniuk|domiy|kola|enleo)(?![а-яёіїєґa-z0-9])/i;

const isUkrainianClient = (t: Track): boolean => {
  const text = `${t.artist || ''} ${t.title || ''}`;
  return UKR_LETTERS.test(text) || UKR_APOSTROPHE.test(text) || UKR_WORDS.test(text);
};

const filterValidFullTracks = (tracks: Track[]): Track[] => {
  const defaultCover = `${(import.meta as any).env?.BASE_URL || './'}logo.png`;
  return (tracks || [])
    .filter((t: Track) => {
      if (!t || !t.id || typeof t.audioUrl !== 'string' || !t.audioUrl.trim() || t.audioUrl.length < 5) {
        return false;
      }
      const dur = Number(t.duration) || 0;
      if (dur < 45 || dur > 600) return false;
      if (isUkrainianClient(t)) return false;
      return true;
    })
    .map((t: Track) => ({
      ...t,
      audioUrl: normalizeDirectAudioUrl(t.audioUrl),
      coverUrl:
        t.coverUrl && !t.coverUrl.includes('unsplash.com') ? t.coverUrl : defaultCover,
    }));
};

/**
 * Прямой нативный поиск на Zaycev.net через CapacitorHttp для Android APK (Шаг 3.1 ТЗ)
 */
async function searchZaycevNative(query: string): Promise<Track[]> {
  const cleanQ = query
    .replace(/\b(feat\.?|ft\.?|prod\.?\s*by|x|&)\b/gi, ' ')
    .replace(/[,;()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanQ) return [];

  try {
    const searchUrl = `https://zaycev.net/api/external/pages/search/tracks?q=${encodeURIComponent(
      cleanQ
    )}&page=1&limit=25`;
    const res = await CapacitorHttp.get({
      url: searchUrl,
      headers: ZAYCEV_HEADERS,
    });

    const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const trackIds: number[] = Array.isArray(data?.trackIds) ? data.trackIds : [];
    const tracksInfo = data?.tracksInfo || {};

    const results: Track[] = [];

    if (trackIds.length > 0 && !data?.popularInSearch) {
      const metaRes = await CapacitorHttp.post({
        url: 'https://zaycev.net/api/external/track/filezmeta',
        headers: {
          ...ZAYCEV_HEADERS,
          'Content-Type': 'application/json',
        },
        data: { trackIds, subscription: false },
      });

      const metaData = typeof metaRes.data === 'string' ? JSON.parse(metaRes.data) : metaRes.data;
      const hashMap: Record<string, string> = {};
      if (Array.isArray(metaData?.tracks)) {
        for (const t of metaData.tracks) {
          if (t.id && (t.streaming || t.download)) {
            hashMap[String(t.id)] = t.streaming || t.download;
          }
        }
      }

      const defaultCover = `${(import.meta as any).env?.BASE_URL || './'}logo.png`;
      for (const id of trackIds) {
        const info = tracksInfo[id];
        const hash = hashMap[String(id)];
        if (!info || !hash) continue;

        let durSec = 180;
        if (info.duration) {
          const parts = String(info.duration).split(':').map(Number);
          if (parts.length === 2) durSec = (parts[0] || 0) * 60 + (parts[1] || 0);
          else if (parts.length === 3) durSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
        }
        if (durSec < 45 || durSec > 600) continue;

        const trackTitle = info.track || 'Без названия';
        const trackArtist = info.artistName || 'Исполнитель';

        results.push({
          id: `zaycev_${id}`,
          title: trackTitle,
          artist: trackArtist,
          album: 'Zaycev.net',
          duration: durSec,
          audioUrl: `zaycev://${hash}?id=${id}&q=${encodeURIComponent(`${trackArtist} ${trackTitle}`)}`,
          coverUrl: info.imageJpg || info.imageWebp || defaultCover,
          isLiked: false,
        });
      }
    }

    const hitmoz = await searchHitmozNative(cleanQ).catch(() => []);
    return filterValidFullTracks([...results, ...hitmoz]);
  } catch {
    const hitmoz = await searchHitmozNative(cleanQ).catch(() => []);
    return filterValidFullTracks(hitmoz);
  }
}

/**
 * Резервный прямой нативный поиск MP3 через CapacitorHttp на Android APK
 */
async function searchHitmozNative(query: string): Promise<Track[]> {
  try {
    const res = await CapacitorHttp.get({
      url: `https://rus.hitmotop.com/search?q=${encodeURIComponent(query)}`,
      headers: {
        'User-Agent': ZAYCEV_HEADERS['User-Agent'],
        Referer: 'https://rus.hitmotop.com/',
      },
    });
    const html = typeof res.data === 'string' ? res.data : '';
    if (!html) return [];

    const tracks: Track[] = [];
    const defaultCover = `${(import.meta as any).env?.BASE_URL || './'}logo.png`;
    const itemRegex = /<li[^>]*class="[^"]*tracks__item[^"]*"[^>]*data-musmeta='([^']+)'[\s\S]*?<\/li>/g;
    let match;
    while ((match = itemRegex.exec(html)) !== null) {
      try {
        const meta = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&#039;/g, "'"));
        const dlMatch = match[0].match(/href="(https:\/\/[^"]+\/get\/music\/[^"]+\.mp3)"/i);
        const audioUrl = dlMatch ? dlMatch[1] : meta.url;
        if (!audioUrl || !audioUrl.startsWith('http')) continue;

        let durSec = 180;
        const durMatch = match[0].match(/class="track__fulltime"[^>]*>(\d{1,2}):(\d{2})</);
        if (durMatch) {
          durSec = parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10);
        }

        let cover = meta.img || defaultCover;
        if (cover.startsWith('/')) cover = `https://rus.hitmotop.com${cover}`;

        tracks.push({
          id: `hitmoz_${meta.id || Math.random().toString(36).slice(2, 9)}`,
          title: (meta.title || 'Без названия').trim(),
          artist: (meta.artist || 'Исполнитель').trim(),
          album: 'MuzOne Direct',
          duration: durSec,
          audioUrl,
          coverUrl: cover,
          isLiked: false,
        });
      } catch {}
    }
    return tracks;
  } catch {
    return [];
  }
}

export const api = {
  async getChart(forceRefresh: boolean = false): Promise<Track[]> {
    const cacheKey = 'chart_main';
    if (!forceRefresh) {
      const cached = readCache<Track[]>(cacheKey);
      if (cached && cached.length > 0) {
        return filterValidFullTracks(cached);
      }
    }

    if (isCloudflarePagesHost()) {
      try {
        const refreshParam = forceRefresh ? `&refresh=${Date.now()}` : '';
        const res = await fetch(`/api/search?chart=true${refreshParam}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch {}
    }

    // 1. Android APK: прямой запрос с устройства через CapacitorHttp
    if (Capacitor.isNativePlatform()) {
      const seeds = ['MACAN', 'Miyagi', 'ANNA ASTI', 'Баста', 'Xassa', 'Гио Пика']
        .sort(() => Math.random() - 0.5)
        .slice(0, 4);
      const lists = await Promise.all(seeds.map((s) => searchZaycevNative(s)));
      const combined = filterValidFullTracks(lists.flat());
      if (combined.length > 0) {
        writeCache(cacheKey, combined);
        return combined;
      }
    }

    // 2. iOS PWA / Web: запрос через Yandex Cloud Functions
    const proxyUrl = getYandexProxyUrl();
    if (proxyUrl) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const sep = proxyUrl.includes('?') ? '&' : '?';
        const refreshParam = forceRefresh ? `&refresh=${Date.now()}` : '';
        const res = await fetch(`${proxyUrl}${sep}chart=true${refreshParam}`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch (e) {
        console.warn('Chart fetch via Yandex Proxy error:', e);
      }
    }

    // 3. Автономный фолбэк из предзагруженного каталога (570+ треков с прямыми ссылками CDN)
    const pool = [...((chartSeed as Track[]) || []), ...((userSeed.tracks as Track[]) || [])];
    const shuffled = filterValidFullTracks(pool).sort(() => Math.random() - 0.5).slice(0, 60);
    return shuffled;
  },

  async searchByGenre(genre: string): Promise<Track[]> {
    const g = genre.trim();
    if (!g) return [];

    const cacheKey = `genre_${g.toLowerCase()}`;
    const cached = readCache<Track[]>(cacheKey);
    if (cached && cached.length > 0) {
      return filterValidFullTracks(cached);
    }

    if (isCloudflarePagesHost()) {
      try {
        const res = await fetch(`/api/search?genre=${encodeURIComponent(g)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch {}
    }

    if (Capacitor.isNativePlatform()) {
      const nativeRes = await searchZaycevNative(g);
      if (nativeRes.length > 0) {
        writeCache(cacheKey, nativeRes);
        return nativeRes;
      }
    }

    const proxyUrl = getYandexProxyUrl();
    if (proxyUrl) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const sep = proxyUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${proxyUrl}${sep}genre=${encodeURIComponent(g)}`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch (e) {
        console.warn('Genre search error:', e);
      }
    }

    return this.search(g);
  },

  async search(query: string, _userId?: number): Promise<Track[]> {
    const q = query.trim();
    if (!q) return [];

    const cacheKey = `search_${q.toLowerCase()}`;
    const cached = readCache<Track[]>(cacheKey);
    if (cached && cached.length > 0) {
      return filterValidFullTracks(cached);
    }

    if (isCloudflarePagesHost()) {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch {}
    }

    // 1. Android APK: прямой запрос к zaycev.net через CapacitorHttp
    if (Capacitor.isNativePlatform()) {
      const nativeTracks = await searchZaycevNative(q);
      if (nativeTracks.length > 0) {
        writeCache(cacheKey, nativeTracks);
        return nativeTracks;
      }
    }

    // 2. iOS PWA / Web: запрос через прокси Yandex Cloud Functions
    const proxyUrl = getYandexProxyUrl();
    if (proxyUrl) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const sep = proxyUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${proxyUrl}${sep}q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const valid = filterValidFullTracks(data.tracks);
            writeCache(cacheKey, valid);
            return valid;
          }
        }
      } catch (e) {
        console.warn('Track search error or timeout:', e);
      }
    }

    // 3. Локальный поиск по встроенному каталогу (600+ хитов) и сохраненной коллекции, если прокси еще не подключен
    const qLow = q
      .toLowerCase()
      .replace(/\b(feat\.?|ft\.?|prod\.?\s*by)\b/gi, ' ')
      .replace(/[,;()\[\]]/g, ' ')
      .trim();
    const words = qLow.split(/\s+/).filter((w) => w.length >= 2);
    const localPool = filterValidFullTracks([
      ...((userSeed.tracks as Track[]) || []),
      ...((chartSeed as Track[]) || []),
    ]);
    const exact = localPool.filter((t) => `${t.artist} ${t.title}`.toLowerCase().includes(qLow));
    if (exact.length > 0) return exact;
    if (words.length > 0) {
      const partial = localPool.filter((t) => {
        const hay = `${t.artist} ${t.title}`.toLowerCase();
        return words.some((w) => hay.includes(w));
      });
      if (partial.length > 0) return partial;
    }
    return localPool.slice(0, 30);
  },

  async getMyTracks(): Promise<Track[]> {
    return filterValidFullTracks((userSeed.tracks || []) as Track[]);
  },

  async toggleLike(
    _userId: number,
    track: Track
  ): Promise<{ success: boolean; isLiked: boolean; tracks_count: number }> {
    return { success: true, isLiked: !track.isLiked, tracks_count: 1 };
  },
};
