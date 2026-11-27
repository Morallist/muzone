/**
 * Yandex Cloud Functions (Node.js 18 / 20)
 * CORS-прокси для Zaycev.net + облачная синхронизация профилей MuzOne в РФ без VPN.
 *
 * Точка входа в Yandex Cloud Functions: index.handler
 */

const fs = require('fs');
const path = require('path');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Content-Type': 'application/json; charset=utf-8',
};

const ZAYCEV_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: 'https://zaycev.net/',
  Origin: 'https://zaycev.net',
};

const TMP_STORE_PATH = '/tmp/muzone_store_v1.json';
const SEED_PATH = path.join(__dirname, 'seed.json');

// Глобальный in-memory кэш между вызовами функции (TTL 30 минут)
const CACHE_TTL_MS = 30 * 60 * 1000;
const memorySearchCache = new Map();
const memoryPlayUrlCache = new Map();
let globalStore = null;

function loadStore() {
  if (globalStore) return globalStore;
  try {
    if (fs.existsSync(TMP_STORE_PATH)) {
      globalStore = JSON.parse(fs.readFileSync(TMP_STORE_PATH, 'utf8'));
      return globalStore;
    }
  } catch {}

  globalStore = { users: {}, codes: {}, jams: {}, stats: {} };
  try {
    if (fs.existsSync(SEED_PATH)) {
      const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
      if (seed && seed.profile && seed.profile.userId) {
        globalStore.users[String(seed.profile.userId)] = seed.profile;
      }
    }
  } catch {}
  return globalStore;
}

function saveStore(store) {
  globalStore = store;
  try {
    fs.writeFileSync(TMP_STORE_PATH, JSON.stringify(store), 'utf8');
  } catch {}
}

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(data),
  };
}

/**
 * Преобразует старый прокси-URL (/api/stream?...) в прямой аудио-URL CDN
 */
function extractDirectUrlFromLegacy(audioUrl) {
  if (!audioUrl || typeof audioUrl !== 'string') return '';
  if (audioUrl.startsWith('http://') || audioUrl.startsWith('https://')) {
    return audioUrl;
  }
  try {
    const qIdx = audioUrl.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(audioUrl.slice(qIdx + 1));
      const streamUrl = params.get('streamUrl');
      if (streamUrl && streamUrl.startsWith('http')) {
        return streamUrl;
      }
    }
  } catch {}
  return audioUrl;
}

/**
 * Получает прямую ссылку на MP3 с CDN Zaycev.net по хэшу трека
 */
async function resolveZaycevPlayUrl(hash) {
  if (!hash) return null;
  const cached = memoryPlayUrlCache.get(hash);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.url;
  }
  try {
    const res = await fetch(`https://zaycev.net/api/external/track/play/${encodeURIComponent(hash)}`, {
      headers: ZAYCEV_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.url === 'string' && data.url.startsWith('http')) {
        memoryPlayUrlCache.set(hash, { url: data.url, ts: Date.now() });
        return data.url;
      }
    }
  } catch {}
  return null;
}

/**
 * Резервный поиск прямой MP3-ссылки на Hitmoz (отдает прямые MP3 с российского CDN ruz.hitmoz.org)
 */
async function searchHitmozDirect(query) {
  if (!query) return [];
  try {
    const url = `https://rus.hitmotop.com/search?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': ZAYCEV_HEADERS['User-Agent'],
        Referer: 'https://rus.hitmotop.com/',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const tracks = [];
    const itemRegex = /<li[^>]*class="[^"]*tracks__item[^"]*"[^>]*data-musmeta='([^']+)'[\s\S]*?<\/li>/g;
    let match;
    while ((match = itemRegex.exec(html)) !== null) {
      try {
        const metaRaw = match[1].replace(/&quot;/g, '"').replace(/&#039;/g, "'");
        const meta = JSON.parse(metaRaw);
        const dlMatch = match[0].match(/href="(https:\/\/[^"]+\/get\/music\/[^"]+\.mp3)"/i);
        const audioUrl = dlMatch ? dlMatch[1] : meta.url;
        if (!audioUrl || !audioUrl.startsWith('http')) continue;

        let durSec = 180;
        const durMatch = match[0].match(/class="track__fulltime"[^>]*>(\d{1,2}):(\d{2})</);
        if (durMatch) {
          durSec = parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10);
        }
        if (durSec < 45 || durSec > 600) continue;

        let cover = meta.img || '';
        if (cover && cover.startsWith('/')) {
          cover = `https://rus.hitmotop.com${cover}`;
        }

        tracks.push({
          id: `hitmoz_${meta.id || Math.random().toString(36).slice(2, 10)}`,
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

/**
 * Поиск треков на Zaycev.net с получением прямых CDN-ссылок
 */
async function searchZaycevTracks(query, limit = 25) {
  const cleanQ = String(query || '')
    .replace(/\b(feat\.?|ft\.?|prod\.?\s*by|x|&)\b/gi, ' ')
    .replace(/[,;()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanQ) return [];

  const cacheKey = `q:${cleanQ.toLowerCase()}`;
  const cached = memorySearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.tracks;
  }

  try {
    const searchUrl = `https://zaycev.net/api/external/pages/search/tracks?q=${encodeURIComponent(cleanQ)}&page=1&limit=${limit}`;
    const [zaycevRes, hitmozTracks] = await Promise.all([
      fetch(searchUrl, { headers: ZAYCEV_HEADERS, signal: AbortSignal.timeout(4500) }).catch(() => null),
      searchHitmozDirect(cleanQ),
    ]);

    const results = [];

    if (zaycevRes && zaycevRes.ok) {
      const data = await zaycevRes.json();
      const trackIds = Array.isArray(data.trackIds) ? data.trackIds : [];
      const tracksInfo = data.tracksInfo || {};

      if (trackIds.length > 0 && !data.popularInSearch) {
        const metaRes = await fetch('https://zaycev.net/api/external/track/filezmeta', {
          method: 'POST',
          headers: { ...ZAYCEV_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({ trackIds, subscription: false }),
          signal: AbortSignal.timeout(4500),
        }).catch(() => null);

        const hashMap = {};
        if (metaRes && metaRes.ok) {
          const metaData = await metaRes.json();
          if (Array.isArray(metaData.tracks)) {
            for (const t of metaData.tracks) {
              if (t.id && (t.streaming || t.download)) {
                hashMap[t.id] = t.streaming || t.download;
              }
            }
          }
        }

        // Параллельно разрешаем прямые ссылки dl.zaycev.net для первых 12 треков
        const activeIds = trackIds.filter((id) => tracksInfo[id] && hashMap[id]).slice(0, 15);
        const playUrls = await Promise.all(activeIds.map((id) => resolveZaycevPlayUrl(hashMap[id])));

        for (let i = 0; i < activeIds.length; i++) {
          const id = activeIds[i];
          const info = tracksInfo[id];
          const hash = hashMap[id];
          const directUrl = playUrls[i];

          let durSec = 180;
          if (info.duration) {
            const parts = String(info.duration).split(':').map(Number);
            if (parts.length === 2) durSec = (parts[0] || 0) * 60 + (parts[1] || 0);
            else if (parts.length === 3) durSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
          }
          if (durSec < 45 || durSec > 600) continue;

          const trackTitle = info.track || 'Без названия';
          const trackArtist = info.artistName || 'Исполнитель';
          const cover = info.imageJpg || info.imageWebp || '';

          results.push({
            id: `zaycev_${id}`,
            title: trackTitle,
            artist: trackArtist,
            album: 'Zaycev.net',
            duration: durSec,
            zaycevHash: hash,
            // Если Zaycev сразу отдал прямой URL (из РФ датацентра Яндекс.Облака) — ставим его напрямую!
            audioUrl: directUrl || `zaycev://${hash}?id=${id}&q=${encodeURIComponent(`${trackArtist} ${trackTitle}`)}`,
            coverUrl: cover,
            isLiked: false,
          });
        }
      }
    }

    // Дополняем прямыми MP3-треками с Hitmoz CDN и дедуплицируем
    const seen = new Set();
    const merged = [];
    for (const t of [...results, ...hitmozTracks]) {
      const key = `${(t.artist || '').toLowerCase().trim()}__${(t.title || '').toLowerCase().trim()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(t);
      }
    }

    if (merged.length > 0) {
      memorySearchCache.set(cacheKey, { tracks: merged, ts: Date.now() });
    }
    return merged;
  } catch {
    return [];
  }
}

const CHART_SEEDS = [
  'MACAN',
  'Miyagi & Эндшпиль',
  'Гио Пика',
  'ChipaChip',
  'Баста',
  'Big Baby Tape',
  'ANNA ASTI',
  "Ramil'",
  'Santiz',
  'Xcho',
  'Скриптонит',
  'Zivert',
  'JONY',
  'Xassa',
  'Леша Свик',
  'Король и Шут',
];

async function getChartTracks(forceRefresh = false) {
  const cacheKey = 'chart:main';
  const cached = memorySearchCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.tracks;
  }

  const picked = [...CHART_SEEDS].sort(() => Math.random() - 0.5).slice(0, 5);
  const lists = await Promise.all(picked.map((artist) => searchZaycevTracks(artist, 10)));
  const all = [];
  const seen = new Set();
  for (const list of lists) {
    for (const t of list) {
      const k = `${t.artist.toLowerCase()}__${t.title.toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        all.push(t);
      }
    }
  }
  const shuffled = all.sort(() => Math.random() - 0.5).slice(0, 45);
  if (shuffled.length > 0) {
    memorySearchCache.set(cacheKey, { tracks: shuffled, ts: Date.now() });
  }
  return shuffled;
}

/**
 * Основной обработчик Yandex Cloud Functions
 */
async function handler(event, _context) {
  const method = (event.httpMethod || 'GET').toUpperCase();

  // 1. Обработка CORS Preflight (OPTIONS)
  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: CORS_HEADERS,
      body: '',
    };
  }

  const params = event.queryStringParameters || {};
  let bodyData = {};
  if (event.body) {
    try {
      const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;
      bodyData = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
    } catch {}
  }

  const action = params.action || bodyData.action || '';

  // 2. Прямое проксирование произвольного URL к zaycev.net (?url=https://zaycev.net/...)
  if (params.url && params.url.includes('zaycev.net')) {
    try {
      const fetchOpts = {
        method,
        headers: {
          ...ZAYCEV_HEADERS,
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        },
        signal: AbortSignal.timeout(6000),
      };
      if (method === 'POST' && event.body) {
        fetchOpts.body = event.isBase64Encoded
          ? Buffer.from(event.body, 'base64').toString('utf8')
          : typeof event.body === 'string'
          ? event.body
          : JSON.stringify(event.body);
      }
      const upstream = await fetch(params.url, fetchOpts);
      const text = await upstream.text();
      return {
        statusCode: upstream.status,
        headers: CORS_HEADERS,
        body: text,
      };
    } catch (e) {
      return jsonResponse(502, { ok: false, error: e.message || 'Upstream zaycev.net error' });
    }
  }

  // 3. Разрешение прямой ссылки на аудиопоток (?action=resolve&hash=...&q=...)
  if (action === 'resolve' || params.zaycevHash) {
    const hash = params.hash || params.zaycevHash || bodyData.hash;
    const fallbackQuery = params.q || bodyData.q || '';
    const directZaycev = await resolveZaycevPlayUrl(hash);
    if (directZaycev) {
      return jsonResponse(200, { ok: true, url: directZaycev, source: 'zaycev-cdn' });
    }
    if (fallbackQuery) {
      const hitmoz = await searchHitmozDirect(fallbackQuery);
      if (hitmoz.length > 0 && hitmoz[0].audioUrl) {
        return jsonResponse(200, { ok: true, url: hitmoz[0].audioUrl, source: 'hitmoz-cdn' });
      }
    }
    return jsonResponse(404, { ok: false, error: 'Stream URL not found' });
  }

  // 4. Чарт (?chart=true или ?action=chart)
  if (params.chart === 'true' || action === 'chart') {
    const force = Boolean(params.refresh);
    const tracks = await getChartTracks(force);
    return jsonResponse(200, { ok: true, tracks });
  }

  // 5. Поиск по жанру (?genre=... или ?action=genre)
  if (params.genre || action === 'genre') {
    const g = params.genre || bodyData.genre || 'Хиты';
    const tracks = await searchZaycevTracks(g, 30);
    return jsonResponse(200, { ok: true, tracks });
  }

  // 6. Тексты песен (?action=lyrics&artist=...&title=...)
  if (action === 'lyrics') {
    const artist = (params.artist || '').trim();
    const title = (params.title || '').trim();
    try {
      const lrcUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${artist} ${title}`)}`;
      const res = await fetch(lrcUrl, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          return jsonResponse(200, {
            ok: true,
            plainLyrics: list[0].plainLyrics || null,
            syncedLyrics: list[0].syncedLyrics || null,
          });
        }
      }
    } catch {}
    return jsonResponse(200, { ok: false, error: 'Текст для этого трека пока не найден.' });
  }

  // 7. Облачная синхронизация профилей, лайков, дизлайков и PIN-кодов (Вариант Б)
  if (
    action === 'sync_favorites' ||
    action === 'toggle_like' ||
    action === 'toggle_dislike' ||
    action === 'update_playback' ||
    action === 'update_profile' ||
    action === 'get_profile' ||
    action === 'auth_code' ||
    params.userId ||
    params.username ||
    params.code
  ) {
    const store = loadStore();

    // Проверка или генерация 4-значного PIN-кода для переноса между устройствами
    if (action === 'auth_code' || params.code) {
      if (method === 'POST' && bodyData.user?.id) {
        const code = String(Math.floor(1000 + Math.random() * 9000));
        const uid = String(bodyData.user.id);
        const existing = store.users[uid] || {};
        store.users[uid] = {
          ...existing,
          userId: Number(uid),
          user: bodyData.user,
          tracks: Array.isArray(bodyData.tracks) ? bodyData.tracks : existing.tracks || [],
          playlists: Array.isArray(bodyData.playlists) ? bodyData.playlists : existing.playlists || [],
          friends: Array.isArray(bodyData.friends) ? bodyData.friends : existing.friends || [],
          updatedAt: Date.now(),
        };
        store.codes[code] = { uid, expiresAt: Date.now() + 5 * 60 * 1000 };
        saveStore(store);
        return jsonResponse(200, { ok: true, code });
      }
      const code = String(params.code || bodyData.code || '').trim();
      const entry = store.codes[code];
      if (entry && entry.expiresAt > Date.now() && store.users[entry.uid]) {
        const prof = store.users[entry.uid];
        return jsonResponse(200, {
          ok: true,
          user: prof.user || { id: prof.userId, first_name: 'Слушатель' },
          tracks: prof.tracks || [],
          playlists: prof.playlists || [],
          friends: prof.friends || [],
          dislikedTracks: prof.dislikedTracks || [],
        });
      }
      return jsonResponse(404, { ok: false, error: 'Код не найден или истек' });
    }

    // GET профиля по userId / username
    if (method === 'GET' && (params.userId || params.username || params.q)) {
      const targetId = String(params.userId || params.q || '').trim();
      const targetUn = String(params.username || params.q || '').replace(/^@/, '').toLowerCase().trim();
      let found = store.users[targetId];
      if (!found && targetUn) {
        found = Object.values(store.users).find(
          (u) => (u.user?.username || '').toLowerCase() === targetUn
        );
      }
      if (found) {
        // Очищаем прокси-ссылки в сохраненных треках до прямых CDN ссылок
        const cleanTracks = (found.tracks || []).map((t) => ({
          ...t,
          audioUrl: extractDirectUrlFromLegacy(t.audioUrl),
        }));
        return jsonResponse(200, { ok: true, profile: { ...found, tracks: cleanTracks } });
      }
      return jsonResponse(404, { ok: false, error: 'Профиль не найден' });
    }

    // POST операции с профилем
    const uid = String(bodyData.user?.id || bodyData.userId || '6745727305');
    const existing = store.users[uid] || {
      userId: Number(uid),
      user: bodyData.user || { id: Number(uid), first_name: 'Слушатель' },
      tracks: [],
      dislikedTracks: [],
      historyTracks: [],
      playlists: [],
      friends: [],
      updatedAt: 0,
    };

    if (action === 'toggle_like') {
      const trackId = String(bodyData.trackId || bodyData.track?.id || '');
      const isLiked = Boolean(bodyData.isLiked);
      if (isLiked && bodyData.track) {
        const cleanTrack = {
          ...bodyData.track,
          id: trackId,
          audioUrl: extractDirectUrlFromLegacy(bodyData.track.audioUrl),
          isLiked: true,
        };
        existing.tracks = [cleanTrack, ...(existing.tracks || []).filter((t) => String(t.id) !== trackId)];
      } else {
        existing.tracks = (existing.tracks || []).filter((t) => String(t.id) !== trackId);
      }
      existing.updatedAt = Date.now();
      store.users[uid] = existing;
      saveStore(store);
      return jsonResponse(200, { ok: true, tracks: existing.tracks, updatedAt: existing.updatedAt });
    }

    if (action === 'toggle_dislike') {
      if (Array.isArray(bodyData.dislikedTracks)) {
        existing.dislikedTracks = bodyData.dislikedTracks;
      }
      const trackId = String(bodyData.trackId || bodyData.track?.id || '');
      if (bodyData.isDisliked && trackId) {
        existing.tracks = (existing.tracks || []).filter((t) => String(t.id) !== trackId);
      }
      existing.updatedAt = Date.now();
      store.users[uid] = existing;
      saveStore(store);
      return jsonResponse(200, { ok: true, dislikedTracks: existing.dislikedTracks, updatedAt: existing.updatedAt });
    }

    if (action === 'update_playback' && bodyData.track) {
      existing.lastPlayedSession = {
        track: bodyData.track,
        currentTime: Number(bodyData.currentTime) || 0,
        updatedAt: Date.now(),
      };
      store.users[uid] = existing;
      saveStore(store);
      return jsonResponse(200, { ok: true });
    }

    if (action === 'update_profile') {
      existing.user = {
        ...(existing.user || {}),
        id: Number(uid),
        first_name: bodyData.firstName || existing.user?.first_name || 'Слушатель',
        last_name: bodyData.lastName || '',
        username: bodyData.username || '',
      };
      store.users[uid] = existing;
      saveStore(store);
      return jsonResponse(200, { ok: true, profile: existing });
    }

    // Двусторонняя синхронизация (sync_favorites)
    const clientTracks = Array.isArray(bodyData.tracks) ? bodyData.tracks : [];
    const serverTracks = Array.isArray(existing.tracks) ? existing.tracks : [];
    const dislikedList = Array.isArray(bodyData.dislikedTracks) && bodyData.dislikedTracks.length >= (existing.dislikedTracks || []).length
      ? bodyData.dislikedTracks
      : existing.dislikedTracks || [];
    const dislikedIds = new Set(dislikedList.map((d) => String(d.id)));

    const mergedMap = new Map();
    const clientUpdated = Number(bodyData.clientUpdatedAt) || 0;
    const primary = clientUpdated >= (existing.updatedAt || 0) ? clientTracks : serverTracks;
    const secondary = clientUpdated >= (existing.updatedAt || 0) ? serverTracks : clientTracks;

    for (const t of [...primary, ...secondary]) {
      if (t && t.id && !dislikedIds.has(String(t.id)) && !mergedMap.has(String(t.id))) {
        mergedMap.set(String(t.id), {
          ...t,
          audioUrl: extractDirectUrlFromLegacy(t.audioUrl),
          isLiked: true,
        });
      }
    }

    existing.tracks = Array.from(mergedMap.values()).slice(0, 300);
    existing.dislikedTracks = dislikedList;
    if (Array.isArray(bodyData.historyTracks) && bodyData.historyTracks.length > 0) {
      existing.historyTracks = bodyData.historyTracks.slice(0, 50);
    }
    if (Array.isArray(bodyData.playlists) && bodyData.playlists.length > 0) {
      existing.playlists = bodyData.playlists;
    }
    if (Array.isArray(bodyData.friends) && bodyData.friends.length > 0) {
      existing.friends = bodyData.friends;
    }
    existing.updatedAt = Date.now();
    store.users[uid] = existing;
    saveStore(store);

    return jsonResponse(200, {
      ok: true,
      tracks: existing.tracks,
      dislikedTracks: existing.dislikedTracks,
      historyTracks: existing.historyTracks,
      playlists: existing.playlists,
      friends: existing.friends,
      lastPlayedSession: existing.lastPlayedSession || null,
      updatedAt: existing.updatedAt,
    });
  }

  // 8. Поиск треков по запросу (?q=...)
  const searchQuery = params.q || bodyData.q || '';
  if (searchQuery) {
    const tracks = await searchZaycevTracks(searchQuery, 25);
    return jsonResponse(200, { ok: true, tracks });
  }

  return jsonResponse(200, {
    ok: true,
    service: 'MuzOne Yandex Cloud Proxy & Sync',
    region: 'ru-central1',
  });
}

module.exports = { handler };
