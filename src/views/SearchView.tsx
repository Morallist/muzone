import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  Loader2,
  Play,
  Shuffle,
  ChevronLeft,
  ArrowLeft,
  Sliders,
  Compass,
} from 'lucide-react';
import { TrackItem } from '../components/player/TrackItem';
import { api } from '../services/api';
import { Track } from '../types/music';
import { useTelegram } from '../hooks/useTelegram';
import { usePlayerStore } from '../store/usePlayerStore';
import { telemetry } from '../services/telemetry';
import {
  generateSmartRecommendations,
  VibeFilterSettings,
} from '../services/recommendations';

interface Genre {
  id: string;
  name: string;
  description: string;
  queries: string[];
  gradient: string;
}

const GENRES: Genre[] = [
  {
    id: 'deep-house',
    name: 'Дип-хаус',
    description: 'Mahmut Orhan, Filatov & Karas, Pascal Junior, Anton Ishutin, Alok',
    queries: [
      'Mahmut Orhan',
      'Filatov & Karas',
      'Pascal Junior',
      'Anton Ishutin',
      'Going Deeper',
      'Alok',
      'Shanguy',
      'Hugel',
      'Burak Yeter',
      'Gorgon City',
      'Meduza',
    ],
    gradient: 'from-violet-600 to-fuchsia-900',
  },
  {
    id: 'phonk',
    name: 'Фонк',
    description: 'DVRST, Kordhell, Ghostface Playa, SXMPRA, MoonDeity, Pharmacist',
    queries: [
      'DVRST',
      'Kordhell',
      'Ghostface Playa',
      'SXMPRA',
      'MoonDeity',
      'Pharmacist',
      'Hensonn',
      'Twisted',
      'INTERWORLD',
      'green orxnge',
    ],
    gradient: 'from-red-600 to-neutral-900',
  },
  {
    id: 'sopli-rap',
    name: 'Сопливый Рэп',
    description: 'ChipaChip, Ramil\', Xassa, Ivan Valeev, Santiz, Леша Свик',
    queries: [
      'ChipaChip',
      'Ramil\'',
      'Xassa',
      'Ivan Valeev',
      'Santiz',
      'M()estro',
      'Леша Свик',
      'Raikaho',
      'HOMIE',
      'Dramma',
      'MACAN',
    ],
    gradient: 'from-sky-700 via-indigo-900 to-zinc-950',
  },
  {
    id: 'hip-hop',
    name: 'Хип-хоп',
    description: 'Big Baby Tape, Скриптонит, Баста, Гуф, Saluki, Friendly Thug 52',
    queries: [
      'Big Baby Tape',
      'Скриптонит',
      'Баста',
      'Гуф',
      'Saluki',
      'Friendly Thug 52',
      'OG Buda',
      'Heronwater',
      'Kizaru',
      'Bushido Zho',
      'Mayot',
    ],
    gradient: 'from-purple-600 to-indigo-800',
  },
  {
    id: 'rock',
    name: 'Рок',
    description: 'Король и Шут, Кино, Сплин, Би-2, Linkin Park, Ария, Порнофильмы',
    queries: [
      'Король и Шут',
      'Кино',
      'Сплин',
      'Би-2',
      'Linkin Park',
      'Ария',
      'Rammstein',
      'Порнофильмы',
      'Три дня дождя',
      'Нервы',
    ],
    gradient: 'from-amber-600 to-orange-800',
  },
  {
    id: 'pop',
    name: 'Поп',
    description: 'ANNA ASTI, Zivert, JONY, Artik & Asti, Люся Чеботина, Мари Краймбрери',
    queries: [
      'ANNA ASTI',
      'Zivert',
      'JONY',
      'Artik & Asti',
      'Люся Чеботина',
      'Мари Краймбрери',
      'Клава Кока',
      'The Limba',
      'Mary Gu',
      'Егор Крид',
    ],
    gradient: 'from-pink-600 to-rose-800',
  },
  {
    id: 'electronic',
    name: 'Электроника & Бас',
    description: 'IzzaMuzzic, KVPV, karmv, Rompasso, Dynoro, ARS, TRITICUM, Alok',
    queries: [
      'IzzaMuzzic',
      'KVPV',
      'karmv',
      'Rompasso',
      'TRITICUM',
      'KVSH',
      'Dynoro',
      'Besomorph',
      'Lucky Luke',
      'Gaullin',
      'Alok',
      'Coopex',
      'Mishashi Sensei',
      'VIZE',
      'ARS remix',
      'Imanbek',
      'twocolors',
    ],
    gradient: 'from-blue-600 to-indigo-900',
  },
  {
    id: 'workout',
    name: 'Тренировки',
    description: 'DMX, mvdnes, Visage Music, Gym Phonk & Beast Mode',
    queries: [
      'DMX',
      'mvdnes',
      'visage music',
      'Roy Jones Jr',
      'gym phonk',
      'Eminem workout',
      'Tevvez',
      'Kordhell gym',
      '50 Cent',
      'gym motivation',
      'MoonDeity',
      'SXMPRA',
      'workout bass',
    ],
    gradient: 'from-red-600 via-rose-800 to-zinc-950',
  },
];

const shuffleArray = <T,>(arr: T[]): T[] => {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export const SearchView: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<Genre | null>(null);
  const [genrePool, setGenrePool] = useState<Track[]>([]);
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Кастомные параметры фильтрации
  const [customFilters, setCustomFilters] = useState<VibeFilterSettings>({
    mood: 'energetic',
    character: 'taste',
    language: 'all',
    era: '2026',
  });

  const { haptic, showBackButton, hideBackButton } = useTelegram();
  const { playTrack, isDisliked, favoriteTracks } = usePlayerStore();
  const hasPushedHistoryRef = useRef<boolean>(false);

  // Возврат назад (к списку жанров)
  const handleBack = useCallback(() => {
    haptic.selection();
    if (isFilterPanelOpen) {
      setIsFilterPanelOpen(false);
      return;
    }
    setSelectedGenre(null);
    setQuery('');
    setResults([]);
    hideBackButton();

    if (hasPushedHistoryRef.current) {
      hasPushedHistoryRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
  }, [isFilterPanelOpen, haptic, hideBackButton]);

  // Синхронизация кнопки "Назад" Telegram и аппаратной кнопки Android (popstate)
  useEffect(() => {
    const isSubViewActive = Boolean(selectedGenre || query.trim() || isFilterPanelOpen);

    if (isSubViewActive) {
      showBackButton(handleBack);

      if (!hasPushedHistoryRef.current) {
        hasPushedHistoryRef.current = true;
        try {
          window.history.pushState({ muzone_subview: 'search_details' }, '');
        } catch {}
      }

      const handlePopState = () => {
        hasPushedHistoryRef.current = false;
        if (isFilterPanelOpen) {
          setIsFilterPanelOpen(false);
        } else {
          setSelectedGenre(null);
          setQuery('');
          setResults([]);
        }
        hideBackButton();
      };

      window.addEventListener('popstate', handlePopState);
      return () => {
        window.removeEventListener('popstate', handlePopState);
      };
    } else {
      hideBackButton(handleBack);
      hasPushedHistoryRef.current = false;
    }
  }, [selectedGenre, query, isFilterPanelOpen, handleBack, showBackButton, hideBackButton]);

  // Загрузка треков выбранного жанра
  const fetchGenreTracks = async (genre: Genre) => {
    setLoading(true);
    try {
      // Backend api.searchByGenre уже агрегирует кластеры сидов, чистит клоны и отдает до 120 треков в один быстрый запрос
      let tracks = await api.searchByGenre(genre.name).catch(() => []);
      if (!tracks || tracks.length === 0) {
        tracks = await api.search(genre.name).catch(() => []);
      }
      const valid = tracks.filter((t) => t && t.audioUrl && !isDisliked(t.id));
      setGenrePool(valid);
      setResults(valid);
    } catch (e) {
      console.warn('Failed to fetch genre tracks:', e);
      setGenrePool([]);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  // Запуск персонального конструктора "Собрать под себя"
  const handleApplyCustomFilters = async () => {
    haptic.medium();
    setIsFilterPanelOpen(false);
    setSelectedGenre(null);
    setQuery('');
    setLoading(true);

    try {
      const customTracks = await generateSmartRecommendations({
        favoriteTracks,
        settings: customFilters,
        isDisliked,
        limit: 35,
      });
      setResults(customTracks);
      if (customTracks.length > 0) {
        playTrack(customTracks[0], customTracks);
      }
    } catch (e) {
      console.warn('Custom filter search error:', e);
    } finally {
      setLoading(false);
    }
  };

  // Поиск по текстовому запросу с дебаунсом (с поддержкой мгновенного поиска внутри выбранного жанра)
  useEffect(() => {
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ) {
      if (selectedGenre) {
        setResults(genrePool.filter((t) => !isDisliked(t.id)));
      } else {
        setResults([]);
      }
      return;
    }

    // Если пользователь находится внутри жанра — сначала фильтруем треки жанра мгновенно
    if (selectedGenre && genrePool.length > 0) {
      const localMatches = genrePool.filter(
        (t) =>
          !isDisliked(t.id) &&
          (`${t.artist || ''} ${t.title || ''}`.toLowerCase().includes(cleanQ))
      );
      if (localMatches.length > 0) {
        setResults(localMatches);
        return;
      }
    }

    const timer = setTimeout(() => {
      setLoading(true);
      telemetry.trackSearch(query);
      const searchQ = selectedGenre ? `${selectedGenre.name} ${query}` : query;
      api.search(searchQ).then((tracks) => {
        const filtered = tracks.filter((t) => !isDisliked(t.id));
        setResults(filtered);
        setLoading(false);
      });
    }, 550);

    return () => clearTimeout(timer);
  }, [query, selectedGenre, genrePool]);

  const handlePlayAll = (shuffle: boolean = false) => {
    if (results.length > 0) {
      haptic.medium();
      const targetQueue = shuffle ? shuffleArray(results) : results;
      playTrack(targetQueue[0] || results[0], targetQueue);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Search Input & Custom Filter Toggle */}
      <div className="space-y-2.5">
        <div className="relative flex items-center gap-2">
          <div className="relative flex-1 group">
            <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 group-focus-within:text-cyan-400 transition-colors" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                selectedGenre
                  ? `Поиск внутри ${selectedGenre.name}...`
                  : 'Поиск треков, артистов и альбомов'
              }
              className="w-full bg-white/[0.04] hover:bg-white/[0.06] focus:bg-white/[0.07] text-white placeholder-white/40 text-sm rounded-2xl pl-10 pr-9 py-3 outline-none border border-white/[0.08] focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-500/20 backdrop-blur-2xl transition-all shadow-sm"
            />
            {(query || selectedGenre) && (
              <button
                onClick={handleBack}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1 rounded-full transition-colors"
                title="Очистить и вернуться к жанрам"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            onClick={() => {
              haptic.light();
              setIsFilterPanelOpen(!isFilterPanelOpen);
            }}
            className={`p-3 rounded-2xl border flex items-center justify-center transition-all active:scale-95 flex-shrink-0 ${
              isFilterPanelOpen
                ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-black border-transparent shadow-lg shadow-cyan-500/25'
                : 'bg-white/[0.04] text-white/60 hover:text-white border-white/[0.08] hover:bg-white/[0.08]'
            }`}
            title="Настроить подборку под себя"
          >
            <Sliders className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expandable Custom Filter Mixer ("Собрать музыку под себя") */}
      {isFilterPanelOpen && (
        <div className="bg-[#0b0c10]/95 border border-white/[0.09] rounded-3xl p-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-150 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h4 className="text-sm font-bold text-white tracking-tight">Конструктор музыки под себя</h4>
            </div>
            <button
              onClick={() => setIsFilterPanelOpen(false)}
              className="text-white/40 hover:text-white text-xs font-medium"
            >
              Свернуть
            </button>
          </div>

          {/* 1. Настроение */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
              Настроение:
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'energetic', label: '⚡ Бодрое' },
                { id: 'chill', label: '🌙 Чилл' },
                { id: 'drive', label: '🔥 Бас / Авто' },
                { id: 'lyric', label: '💔 Лирика' },
                { id: 'focus', label: '🎯 Фокус' },
                { id: 'party', label: '🥳 Клуб' },
              ].map((m) => {
                const isSel = customFilters.mood === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      haptic.selection();
                      setCustomFilters({ ...customFilters, mood: m.id });
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold border text-center transition-all ${
                      isSel
                        ? 'bg-[#00e5ff]/20 text-[#00e5ff] border-[#00e5ff]'
                        : 'bg-[#24252a] text-[#8e9096] border-transparent'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Характер подборки */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
              Характер (по вкусу):
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'taste', label: '🧠 Мой вкус (Микс)' },
                { id: 'favorites', label: '❤️ Только любимое' },
                { id: 'discover', label: '🚀 Свежие открытия' },
                { id: 'popular', label: '🔥 Топ чарты' },
              ].map((c) => {
                const isSel = customFilters.character === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      haptic.selection();
                      setCustomFilters({ ...customFilters, character: c.id });
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold border text-center transition-all ${
                      isSel
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500'
                        : 'bg-[#24252a] text-[#8e9096] border-transparent'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Язык и Эпоха */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
                Язык:
              </span>
              <div className="flex flex-col gap-1">
                {[
                  { id: 'all', label: '🔀 Все языки' },
                  { id: 'ru', label: '🇷🇺 Русские' },
                  { id: 'en', label: '🌍 Зарубежные' },
                ].map((l) => {
                  const isSel = customFilters.language === l.id;
                  return (
                    <button
                      key={l.id}
                      onClick={() => {
                        haptic.selection();
                        setCustomFilters({ ...customFilters, language: l.id });
                      }}
                      className={`py-1 px-2 rounded-md text-[11px] font-semibold text-left border ${
                        isSel
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500'
                          : 'bg-[#24252a] text-[#8e9096] border-transparent'
                      }`}
                    >
                      {l.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
                Эпоха:
              </span>
              <div className="flex flex-col gap-1">
                {[
                  { id: '2026', label: 'Хиты 2026' },
                  { id: '2020s', label: '2020-е годы' },
                  { id: '2010s', label: '2010-е годы' },
                  { id: 'retro', label: 'Ретро 90-х' },
                ].map((e) => {
                  const isSel = customFilters.era === e.id;
                  return (
                    <button
                      key={e.id}
                      onClick={() => {
                        haptic.selection();
                        setCustomFilters({ ...customFilters, era: e.id });
                      }}
                      className={`py-1 px-2 rounded-md text-[11px] font-semibold text-left border ${
                        isSel
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500'
                          : 'bg-[#24252a] text-[#8e9096] border-transparent'
                      }`}
                    >
                      {e.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            onClick={handleApplyCustomFilters}
            className="w-full py-2.5 bg-gradient-to-r from-[#00e5ff] to-blue-600 text-black font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-lg active:scale-98 flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-black" />
            Собрать подборку и слушать
          </button>
        </div>
      )}

      {/* Main Results View */}
      {selectedGenre || query || results.length > 0 ? (
        <div className="space-y-3.5">
          {/* Sticky Quick-Back Navigation Bar */}
          <div className="sticky top-0 z-20 -mx-4 px-4 py-2.5 bg-[#09090b]/95 backdrop-blur-2xl border-b border-white/[0.08] flex items-center justify-between shadow-lg">
            <button
              onClick={handleBack}
              className="flex items-center gap-2 py-1.5 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] active:bg-cyan-500/20 text-white border border-white/10 active:scale-95 transition-all text-xs font-bold shadow-sm"
              title="Вернуться ко всем жанрам"
            >
              <ArrowLeft className="w-4 h-4 text-cyan-400" />
              <span>{selectedGenre ? 'Все жанры' : 'Назад к стилям'}</span>
            </button>

            <div className="text-right min-w-0 pl-2">
              <span className="text-xs font-black text-white truncate block">
                {selectedGenre ? selectedGenre.name : `Поиск: ${query}`}
              </span>
              <span className="text-[10px] text-white/50 font-medium block">
                {loading ? 'Загрузка...' : `${results.length} треков`}
              </span>
            </div>
          </div>

          {/* Active Context Header with Play/Shuffle controls */}
          <div className="flex items-center justify-between bg-white/[0.035] p-3.5 rounded-2xl border border-white/[0.08] backdrop-blur-2xl shadow-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={handleBack}
                className="p-2 hover:bg-white/[0.08] bg-white/[0.04] border border-white/10 rounded-xl text-cyan-400 hover:text-white transition-colors active:scale-90 flex-shrink-0"
                title="Назад к жанрам"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-white truncate tracking-tight">
                  {selectedGenre ? selectedGenre.name : `Поиск: ${query}`}
                </h3>
                <p className="text-[11px] text-white/40 font-medium truncate">
                  {selectedGenre ? selectedGenre.description : (loading ? 'Ищем студийные аудиопотоки...' : `Найдено: ${results.length} треков`)}
                </p>
              </div>
            </div>

            {results.length > 0 && !loading && (
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  onClick={() => handlePlayAll(true)}
                  className="flex items-center gap-1.5 text-xs text-white/80 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] px-3 py-1.5 rounded-xl border border-white/10 active:scale-95 font-medium transition-all"
                >
                  <Shuffle className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Микс</span>
                </button>
                <button
                  onClick={() => handlePlayAll(false)}
                  className="flex items-center gap-1 text-xs text-black font-extrabold bg-gradient-to-r from-cyan-400 to-blue-500 px-3 py-1.5 rounded-xl shadow-md shadow-cyan-500/25 active:scale-95 transition-transform"
                >
                  <Play className="w-3.5 h-3.5 fill-black" />
                  <span>Все</span>
                </button>
              </div>
            )}
          </div>

          {/* Results List */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-white/40">
              <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
              <span className="text-xs font-medium">Подбираем музыку по вашему вкусу...</span>
            </div>
          ) : results.length > 0 ? (
            <div className="space-y-1 bg-white/[0.015] border border-white/[0.05] rounded-3xl p-1.5 backdrop-blur-xl">
              {results.map((track, i) => (
                <TrackItem key={track.id} track={track} index={i} playlistContext={results} />
              ))}
            </div>
          ) : (
            <div className="text-center py-14 text-xs text-white/40 font-medium bg-white/[0.02] rounded-3xl border border-white/[0.05] p-6">
              По данному запросу ничего не найдено. Попробуйте выбрать другой вайб или жанр.
            </div>
          )}
        </div>
      ) : (
        /* Default View: Genre Cards Grid */
        <div className="space-y-3.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2 tracking-tight">
              <Compass className="w-4 h-4 text-cyan-400" />
              Жанры и музыкальные стили
            </h3>
            <span className="text-xs text-white/40 font-medium">Студийные миксы</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {GENRES.map((genre) => (
              <div
                key={genre.id}
                onClick={() => {
                  haptic.selection();
                  setSelectedGenre(genre);
                  fetchGenreTracks(genre);
                }}
                className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${genre.gradient} p-4 h-32 flex flex-col justify-between cursor-pointer group active:scale-[0.98] transition-all shadow-[0_12px_30px_rgba(0,0,0,0.6)] border border-white/[0.1] hover:border-white/20`}
              >
                <div className="relative z-10">
                  <h4 className="text-base font-black text-white leading-tight tracking-tight">
                    {genre.name}
                  </h4>
                  <p className="text-[10px] text-white/75 line-clamp-2 mt-1 leading-tight font-medium">
                    {genre.description}
                  </p>
                </div>

                <div className="relative z-10 flex items-center justify-between">
                  <span className="text-[10px] text-white/60 font-semibold uppercase tracking-wider">Слушать</span>
                  <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white group-hover:scale-110 active:scale-95 transition-transform shadow-md">
                    <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                  </div>
                </div>

                <div className="absolute -right-4 -bottom-4 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
