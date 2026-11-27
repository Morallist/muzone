import React, { useEffect, useState } from 'react';
import { TrackItem } from '../components/player/TrackItem';
import {
  Flame,
  Play,
  Loader2,
  Shuffle,
  RotateCcw,
} from 'lucide-react';
import { api } from '../services/api';
import { Track } from '../types/music';
import { MyWave } from '../components/feed/MyWave';
import { usePlayerStore } from '../store/usePlayerStore';
import { useTelegram } from '../hooks/useTelegram';

const shuffleArray = <T,>(arr: T[]): T[] => {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const CHART_LOCAL_CACHE_KEY = 'muzone_chart_cache_v2';

export const FeedView: React.FC = () => {
  const { playTrack, isDisliked } = usePlayerStore();
  const { haptic } = useTelegram();

  const [tracks, setTracks] = useState<Track[]>(() => {
    try {
      const cached = localStorage.getItem(CHART_LOCAL_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [loading, setLoading] = useState<boolean>(() => tracks.length === 0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Загрузка официального чарта MuzOne (Stale-While-Revalidate: мгновенный старт из кэша + тихое обновление)
  const loadPopularTracks = async (forceRefresh: boolean = false) => {
    if (tracks.length === 0) {
      setLoading(true);
    } else if (forceRefresh) {
      setIsRefreshing(true);
    }
    try {
      const chartTracks = await api.getChart(forceRefresh);
      const valid = (chartTracks || []).filter(
        (t) => t && t.id && t.audioUrl && typeof t.audioUrl === 'string' && t.audioUrl.trim() && !isDisliked(t.id)
      );
      if (valid.length > 0) {
        const sliced = valid.slice(0, 50);
        setTracks(sliced);
        try {
          localStorage.setItem(CHART_LOCAL_CACHE_KEY, JSON.stringify(sliced));
        } catch {}
      } else if (tracks.length === 0) {
        const fallback = await api.search('Хиты').catch(() => []);
        const validFallback = fallback.filter((t) => t && t.audioUrl && !isDisliked(t.id)).slice(0, 30);
        setTracks(validFallback);
      }
    } catch (e) {
      console.warn('Failed to load popular tracks:', e);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadPopularTracks(false);
  }, []);

  const handlePlayAllChart = (shuffle: boolean = false) => {
    if (tracks.length > 0) {
      haptic.medium();
      const targetQueue = shuffle ? shuffleArray(tracks) : tracks;
      playTrack(targetQueue[0] || tracks[0], targetQueue);
    }
  };

  return (
    <div className="space-y-6 pb-6">
      {/* 1. Моя Волна (Умный поток) */}
      <MyWave />

      {/* 2. Популярное в MuzOne (Чарт топ прослушиваний) */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-400 fill-amber-400/25" />
            <h3 className="text-base font-black text-white tracking-tight">
              Чарт MuzOne
            </h3>
            <span className="text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold">
              Топ треков
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                haptic.selection();
                loadPopularTracks(true);
              }}
              className="p-1.5 text-white/40 hover:text-white active:scale-90 transition-transform bg-white/[0.04] hover:bg-white/[0.08] rounded-xl border border-white/10"
              title="Обновить ротацию чарта"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loading || isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            </button>
            <button
              onClick={() => handlePlayAllChart(true)}
              className="flex items-center gap-1.5 text-xs text-white/80 hover:text-white active:scale-95 transition-all px-3 py-1 bg-white/[0.04] hover:bg-white/[0.08] rounded-xl border border-white/10 font-medium"
            >
              <Shuffle className="w-3 h-3 text-cyan-400" /> Микс
            </button>
            <button
              onClick={() => handlePlayAllChart(false)}
              className="flex items-center gap-1.5 text-xs text-black font-extrabold active:opacity-85 px-3 py-1 bg-gradient-to-r from-cyan-400 to-blue-500 rounded-xl shadow-md shadow-cyan-500/20 transition-transform active:scale-95"
            >
              <Play className="w-3 h-3 fill-black" /> Все
            </button>
          </div>
        </div>
        <div className="space-y-1 bg-white/[0.015] border border-white/[0.05] rounded-3xl p-1.5 backdrop-blur-xl">
          {loading ? (
            <div className="py-12 text-center text-sm text-white/35 font-medium flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span>Загрузка чарта MuzOne...</span>
            </div>
          ) : (
            tracks.map((track, i) => (
              <TrackItem key={track.id} track={track} index={i} playlistContext={tracks} />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
