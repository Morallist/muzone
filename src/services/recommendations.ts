import { Track } from '../types/music';
import { api } from './api';

export interface VibeFilterSettings {
  mood?: string; // 'energetic' | 'chill' | 'drive' | 'lyric' | 'focus' | 'party'
  character?: string; // 'taste' | 'favorites' | 'discover' | 'popular'
  language?: string; // 'all' | 'ru' | 'en'
  genre?: string; // 'hiphop' | 'pop' | 'rock' | 'phonk' | 'deephouse' | 'electronic' | 'indie' | 'rnb'
  era?: string; // '2026' | '2020s' | '2010s' | '2000s' | 'retro'
}

// Расширенная база похожих артистов и кластеров для точного попадания во вкус
const SIMILAR_ARTISTS_MAP: Record<string, string[]> = {
  // Пацанская и душевная лирика / Кальянный рэп
  chipachip: ["Ramil'", 'Xassa', 'Santiz', 'Ivan Valeev', 'Леша Свик', 'HOMIE', 'Kavabanga Depo Kolibri', 'Зомб', 'Raikaho', 'M()estro'],
  dvatipa: ['ChipaChip', 'Гио Пика', 'Каспийский Груз', 'Кравц', 'Santiz', 'Xassa', 'TRUEтень', 'Баста'],
  ramil: ['ChipaChip', 'Xassa', 'MACAN', 'JONY', 'Santiz', 'Леша Свик', 'Janaga', 'Xcho', 'Зомб'],
  santiz: ['ChipaChip', 'Miyagi & Эндшпиль', "Ramil'", 'Xassa', 'TumaniYO', 'Каспийский Груз', 'Кравц'],
  xassa: ['ChipaChip', "Ramil'", 'Santiz', 'Ivan Valeev', 'BODIEV', 'Janaga', 'Xcho', 'MACAN'],
  'леша свик': ["Ramil'", 'ChipaChip', 'HOMIE', 'Зомб', 'Мот', 'Mary Gu', 'MACAN', 'Loc-Dog'],
  macan: ['Miyagi & Эндшпиль', 'Xcho', 'Jakone', 'A-Sen', 'Navai', 'HammAli & Navai', 'Гио Пика', 'Баста', "Ramil'"],
  miyagi: ['Эндшпиль', 'Andy Panda', 'Santiz', 'TumaniYO', 'Krec', 'Каспийский Груз', 'Xcho', 'HLoy'],
  xcho: ['MACAN', 'Janaga', 'Rauf & Faik', 'JONY', 'Andro', 'The Limba', "Ramil'", 'Santiz'],
  баста: ['Гуф', 'Смоки Мо', 'Ноггано', 'Скриптонит', 'Каспийский Груз', 'Гио Пика', 'Loc-Dog', 'Кравц'],
  'гио пика': ['Каспийский Груз', 'Кравц', 'TRUEтень', 'Честный', 'Баста', 'Гуф', 'Словетский', 'ChipaChip'],
  'каспийский груз': ['Гио Пика', 'Брутто', 'Гуф', 'Баста', 'Словетский', 'Кравц', 'TRUEтень', 'Miyagi'],
  гуф: ['Баста', 'Каспийский Груз', 'Смоки Мо', 'Слим', 'Кравц', 'Ноггано', 'Гио Пика'],
  кравц: ['Гио Пика', 'Каспийский Груз', 'Баста', 'Гуф', 'ChipaChip', 'Tony Tonite'],

  // Car Music / Bass / House / Электроника
  kvpv: ['IzzaMuzzic', 'karmv', 'Rompasso', 'TRITICUM', 'Dynoro', 'Besomorph', 'Alok', 'Gaullin'],
  izzamuzzic: ['KVPV', 'karmv', 'Rompasso', 'Mahmut Orhan', 'Anton Ishutin', 'Pascal Junior', 'Alok'],
  kippage: ['KVPV', 'IzzaMuzzic', 'karmv', 'Alok', 'Gaullin', 'Dynoro', 'Filatov & Karas'],
  e11music: ['KVPV', 'IzzaMuzzic', 'DVRST', 'karmv', 'Rompasso', 'Dynoro', 'Besomorph'],
  oreshka: ['KVPV', 'Filatov & Karas', 'IzzaMuzzic', 'Rompasso', 'Gayazovs Brothers', 'DVRST'],
  'mahmut orhan': ['Filatov & Karas', 'Pascal Junior', 'Anton Ishutin', 'IzzaMuzzic', 'Alok', 'Burak Yeter'],

  // Новая школа / Хип-хоп / Трэп
  'friendly thug': ['Alblak 52', 'Big Baby Tape', 'Aarne', 'Скриптонит', 'Saluki', 'Kizaru', 'Obladaet'],
  'big baby tape': ['Kizaru', 'Aarne', 'OG Buda', 'Toxi$', 'Friendly Thug 52', 'Платина', 'Mayot'],
  'og buda': ['Mayot', 'Big Baby Tape', '163ONMYNECK', 'Bushido Zho', 'LOV66', 'Aarne'],
  toxi$: ['Big Baby Tape', 'Aarne', 'OG Buda', 'Bushido Zho', 'Mayot', 'Kizaru'],
  скриптонит: ['104', 'Truwer', 'T-Fest', 'Saluki', 'Баста', 'Miyagi', 'Andy Panda'],
  saluki: ['104', 'Скриптонит', 'Markul', 'T-Fest', 'Boulevard Depo', 'Aarne'],

  // Поп / Хит-парад
  'anna asti': ['Artik & Asti', 'Люся Чеботина', 'Zivert', 'Мари Краймбрери', 'Mary Gu', 'JONY', 'Ханна'],
  zivert: ['ANNA ASTI', 'Artik & Asti', 'JONY', 'Cream Soda', 'Моя Мишель', 'Мари Краймбрери'],
  jony: ['Andro', 'The Limba', 'Rauf & Faik', 'HammAli & Navai', 'MACAN', 'Xcho', 'Мот'],

  // Рок / Альтернатива
  'три дня дождя': ['Мукка', 'Нервы', 'Порнофильмы', 'Сплин', 'Би-2', 'кис-кис', 'Космонавтов Нет'],
  'король и шут': ['Кино', 'Сектор Газа', 'Ария', 'Сплин', 'Би-2', 'Северный Флот', 'Алиса'],
  нервы: ['Три дня дождя', 'Мукка', 'Сплин', 'Би-2', 'Земфира'],

  // Фонк / Drift
  phonk: ['DVRST', 'Kordhell', 'Ghostface Playa', 'Pharmacist', 'SXMPRA', 'Hensonn', 'MoonDeity', 'INTERWORLD'],
  dvrst: ['Kordhell', 'Ghostface Playa', 'PlayaPhonk', 'SXMPRA', 'MoonDeity', 'INTERWORLD'],
};

// Запросы по настроению и вайбу
const MOOD_QUERIES: Record<string, { ru: string[]; en: string[] }> = {
  energetic: {
    ru: ['Big Baby Tape', 'MACAN', 'DVRST', 'Friendly Thug 52', 'Aarne', 'Гио Пика', 'KVPV'],
    en: ['DVRST', 'Kordhell', 'Alok', 'Dynoro', 'Travis Scott', 'SXMPRA'],
  },
  chill: {
    ru: ['Miyagi & Эндшпиль', 'ChipaChip', 'Santiz', "Ramil'", 'Xassa', 'JONY', 'Xcho'],
    en: ['IzzaMuzzic', 'Mahmut Orhan', 'Anton Ishutin', 'Pascal Junior', 'karmv'],
  },
  drive: {
    ru: ['KVPV', 'IzzaMuzzic', 'DVRST', 'Гио Пика', 'Каспийский Груз', 'MACAN', 'karmv'],
    en: ['KVPV', 'IzzaMuzzic', 'DVRST', 'Kordhell', 'Rompasso', 'Dynoro', 'Besomorph'],
  },
  lyric: {
    ru: ['ChipaChip', "Ramil'", 'Santiz', 'Xassa', 'Miyagi & Эндшпиль', 'MACAN', 'Гио Пика', 'Баста', 'Леша Свик'],
    en: ['IzzaMuzzic', 'karmv', 'Mahmut Orhan', 'Billie Eilish'],
  },
  focus: {
    ru: ['Сироткин', 'Моя Мишель', 'Zoloto', 'IzzaMuzzic', 'Santiz'],
    en: ['IzzaMuzzic', 'karmv', 'Pascal Junior', 'Anton Ishutin', 'Mahmut Orhan'],
  },
  party: {
    ru: ['ANNA ASTI', 'Zivert', 'Filatov & Karas', 'Artik & Asti', 'Gayazovs Brothers', 'Люся Чеботина'],
    en: ['Alok', 'Dynoro', 'Gaullin', 'Rompasso', 'KVPV', 'Meduza'],
  },
};

// Запросы по эпохам
const ERA_QUERIES: Record<string, string[]> = {
  '2026': ['MACAN', 'Miyagi & Эндшпиль', 'ChipaChip', 'Гио Пика', 'KVPV', 'ANNA ASTI'],
  '2020s': ['Miyagi & Эндшпиль', 'MACAN', "Ramil'", 'Big Baby Tape', 'ANNA ASTI', 'Zivert', 'DVRST'],
  '2010s': ['Скриптонит', 'Баста', 'Гуф', 'Каспийский Груз', 'Макс Корж', 'ChipaChip'],
  '2000s': ['Баста', 'Гуф', 'Каста', '50 Cent', 'Eminem', 'Linkin Park'],
  retro: ['Кино', 'Король и Шут', 'Сектор Газа', 'Руки Вверх'],
};

const shuffle = <T,>(arr: T[]): T[] => {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

// Извлечение топ-артистов пользователя (с очисткой мусорных префиксов и названий каналов)
export const extractUserTopArtists = (tracks: Track[]): { artist: string; count: number }[] => {
  const counts: Record<string, number> = {};
  for (const t of tracks) {
    if (!t || !t.artist) continue;
    let rawArtist = t.artist;
    // Если в title зашито "Артист - Название", а в artist название канала (например "✵BLATNOY OKRUG✵ Гио Пика - ...")
    if (t.title && t.title.includes(' - ')) {
      const titleParts = t.title.split(' - ');
      const candidate = titleParts[0].replace(/[✵⚜️ℳ|]/g, '').replace(/BLATNOY OKRUG/gi, '').trim();
      if (candidate.length >= 2 && candidate.length <= 30) {
        rawArtist = candidate;
      }
    }
    const clean = rawArtist
      .replace(/[✵⚜️ℳ|]/g, '')
      .replace(/BLATNOY OKRUG/gi, '')
      .split(/[,&/]|feat\.|ft\./i)[0]
      .trim();

    if (clean.length > 1 && !/^(слушатель|исполнитель|неизвестный)$/i.test(clean)) {
      counts[clean] = (counts[clean] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => b.count - a.count);
};

// Нахождение похожих артистов на основе любимых треков пользователя
export const findSimilarArtists = (userArtists: string[], userTracks: Track[] = []): string[] => {
  const similarSet = new Set<string>();
  const searchPool = [
    ...userArtists,
    ...userTracks.map((t) => `${t.artist || ''} ${t.title || ''}`),
  ];

  for (const text of searchPool) {
    const low = text.toLowerCase().trim();
    for (const [key, list] of Object.entries(SIMILAR_ARTISTS_MAP)) {
      if (low.includes(key) || (low.length >= 3 && key.includes(low))) {
        list.forEach((item) => similarSet.add(item));
      }
    }
  }

  return Array.from(similarSet);
};

// Главная функция генерации умной подборки / потока "Моя Волна"
export const generateSmartRecommendations = async (params: {
  favoriteTracks: Track[];
  settings: VibeFilterSettings;
  isDisliked: (id: string) => boolean;
  limit?: number;
}): Promise<Track[]> => {
  const { favoriteTracks, settings, isDisliked, limit = 30 } = params;

  const topArtists = extractUserTopArtists(favoriteTracks).map((a) => a.artist);
  const similarArtists = findSimilarArtists(topArtists, favoriteTracks);

  const queries: string[] = [];
  const lang = settings.language || 'all';
  const mood = settings.mood || 'energetic';

  // 1. Учет характера подборки
  if (settings.character === 'favorites') {
    if (topArtists.length > 0) {
      queries.push(...shuffle(topArtists).slice(0, 4));
    }
  } else if (settings.character === 'discover') {
    const fresh = similarArtists.filter((a) => !topArtists.includes(a));
    if (fresh.length > 0) {
      queries.push(...shuffle(fresh).slice(0, 4));
    }
  } else if (settings.character === 'popular') {
    const moodObj = MOOD_QUERIES[mood] || MOOD_QUERIES.energetic;
    if (lang === 'ru') queries.push(...shuffle(moodObj.ru).slice(0, 3));
    else if (lang === 'en') queries.push(...shuffle(moodObj.en).slice(0, 3));
    else queries.push(...shuffle(moodObj.ru).slice(0, 2), ...shuffle(moodObj.en).slice(0, 1));
  } else {
    // Режим "Мой вкус" (80% новых похожих треков + 20% любимых):
    // Приоритет артистам из коллекции пользователя и похожим на них
    if (topArtists.length > 0) {
      queries.push(...shuffle(topArtists.slice(0, 8)).slice(0, 2));
    }
    if (similarArtists.length > 0) {
      queries.push(...shuffle(similarArtists).slice(0, 2));
    }
  }

  // 2. Учет настроения (Mood) и языка
  const moodObj = MOOD_QUERIES[mood] || MOOD_QUERIES.energetic;
  if (lang === 'ru') {
    queries.push(...shuffle(moodObj.ru).slice(0, 2));
  } else if (lang === 'en') {
    queries.push(...shuffle(moodObj.en).slice(0, 2));
  } else if (queries.length < 4) {
    queries.push(shuffle(moodObj.ru)[0], shuffle(moodObj.en)[0]);
  }

  // 3. Учет эпохи (если выбрана отличная от дефолтной)
  if (settings.era && settings.era !== '2026' && ERA_QUERIES[settings.era]) {
    queries.unshift(...shuffle(ERA_QUERIES[settings.era]).slice(0, 2));
  }

  if (queries.length < 3) {
    queries.push('ChipaChip', 'Гио Пика', 'Miyagi & Эндшпиль', 'KVPV');
  }

  // Запускаем 4 быстрых параллельных запроса для минимальной задержки старта
  const pickedQueries = Array.from(new Set(queries.filter(Boolean))).slice(0, 4);
  const results = await Promise.allSettled(
    pickedQueries.map((q) => api.search(q).catch(() => []))
  );

  const discoveredTracks: Track[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      discoveredTracks.push(...r.value);
    }
  }

  // Множество ID и названий уже лайкнутых треков, чтобы отличать новые треки от старых
  const favIds = new Set(favoriteTracks.map((t) => String(t.id)));
  const favNorms = new Set(
    favoriteTracks.map((t) => `${t.title?.toLowerCase().trim()}--${t.artist?.toLowerCase().trim()}`)
  );

  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const freshPool: Track[] = [];

  for (const t of discoveredTracks) {
    if (!t || !t.id || !t.audioUrl || !t.audioUrl.trim() || isDisliked(t.id)) continue;
    const norm = `${t.title?.toLowerCase().trim()}--${t.artist?.toLowerCase().trim()}`;
    // В пул открытий берем только НОВЫЕ треки, которых ещё нет в Избранном
    if (!seenIds.has(t.id) && !seenTitles.has(norm) && !favIds.has(String(t.id)) && !favNorms.has(norm)) {
      seenIds.add(t.id);
      seenTitles.add(norm);
      freshPool.push({
        ...t,
        album: t.album || 'MuzOne Волна',
      });
    }
  }

  const shuffledFresh = shuffle(freshPool);
  const finalTracks: Track[] = [];

  // Пропорция 80% новых похожих треков + 20% любимых треков из Избранного (4 новых -> 1 любимый),
  // причем Волна ВСЕГДА стартует со свежих треков!
  if (favoriteTracks.length > 0 && settings.character !== 'discover' && settings.character !== 'popular') {
    const validFavorites = shuffle(
      favoriteTracks.filter((t) => t && t.id && t.audioUrl && t.audioUrl.trim() && !isDisliked(t.id))
    );
    let favIdx = 0;
    let discIdx = 0;

    while (finalTracks.length < limit && (discIdx < shuffledFresh.length || favIdx < validFavorites.length)) {
      // 4 новых подходящих трека (80%)
      for (let k = 0; k < 4 && discIdx < shuffledFresh.length && finalTracks.length < limit; k++) {
        const disc = shuffledFresh[discIdx++];
        if (!finalTracks.some((t) => t.id === disc.id)) {
          finalTracks.push(disc);
        }
      }
      // 1 любимый трек из коллекции пользователя (20%)
      if (favIdx < validFavorites.length && finalTracks.length < limit) {
        const fav = validFavorites[favIdx++];
        if (!finalTracks.some((t) => t.id === fav.id)) {
          finalTracks.push({ ...fav, album: 'MuzOne Волна' });
        }
      }
    }
  } else {
    finalTracks.push(...shuffledFresh.slice(0, limit));
  }

  if (finalTracks.length > 0) return finalTracks;
  if (shuffledFresh.length > 0) return shuffledFresh.slice(0, limit);

  const fallback = await api.getChart().catch(() => []);
  return fallback.slice(0, limit);
};
