import React, { useState, useEffect } from 'react';
import {
  Play,
  Shuffle,
  ArrowLeft,
  CheckCircle2,
  Users,
  Music,
  Loader2,
} from 'lucide-react';
import { Track } from '../../types/music';
import { TrackItem } from '../player/TrackItem';
import { api } from '../../services/api';
import { useTelegram } from '../../hooks/useTelegram';
import { usePlayerStore } from '../../store/usePlayerStore';
import { findSimilarArtists } from '../../services/recommendations';

interface ArtistProfileModalProps {
  artistName: string | null;
  onClose: () => void;
}

export const ArtistProfileModal: React.FC<ArtistProfileModalProps> = ({ artistName, onClose }) => {
  const { haptic, showBackButton, hideBackButton } = useTelegram();
  const { playTrack, isDisliked } = usePlayerStore();

  const [currentArtist, setCurrentArtist] = useState<string | null>(artistName);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [similarArtists, setSimilarArtists] = useState<string[]>([]);

  useEffect(() => {
    setCurrentArtist(artistName);
  }, [artistName]);

  useEffect(() => {
    if (currentArtist) {
      try {
        window.history.pushState({ muzone_modal: 'artist' }, '');
      } catch {}

      const handlePop = () => {
        onClose();
      };
      window.addEventListener('popstate', handlePop);

      showBackButton(onClose);
      loadArtistData(currentArtist);
      return () => {
        hideBackButton(onClose);
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [currentArtist]);

  const loadArtistData = async (name: string) => {
    setLoading(true);
    try {
      // Ищем треки артиста
      const searchResults = await api.search(name);
      const filtered = searchResults.filter((t) => !isDisliked(t.id));
      setTracks(filtered);

      // Ищем похожих артистов
      const similar = findSimilarArtists([name]).slice(0, 8);
      setSimilarArtists(similar);
    } catch (e) {
      console.warn('Failed to load artist tracks:', e);
      setTracks([]);
    } finally {
      setLoading(false);
    }
  };

  if (!currentArtist) return null;

  const handlePlayAll = (shuffle: boolean = false) => {
    if (tracks.length > 0) {
      haptic.medium();
      const target = shuffle ? [...tracks].sort(() => Math.random() - 0.5) : tracks;
      playTrack(target[0], target);
    }
  };

  const firstCover = tracks[0]?.coverUrl || `${(import.meta as any).env?.BASE_URL || './'}logo.png`;

  return (
    <div className="fixed inset-0 z-50 bg-[#121316] flex flex-col p-4 pb-32 animate-in fade-in slide-in-from-bottom-6 duration-200 overflow-y-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between pb-3 border-b border-[#2d2d30] flex-shrink-0">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-xs text-[#00e5ff] font-semibold hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Назад</span>
        </button>
      </div>

      {/* Artist Hero Banner */}
      <div className="my-5 flex flex-col items-center text-center space-y-3">
        <div className="relative">
          <div className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-tr from-[#0077ff] to-[#00e5ff] p-0.5 shadow-2xl shadow-cyan-500/25">
            <img
              src={firstCover}
              alt={currentArtist}
              className="w-full h-full rounded-full object-cover"
            />
          </div>
          <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#00e5ff] text-black flex items-center justify-center shadow-md">
            <CheckCircle2 className="w-4 h-4 fill-black text-white" />
          </span>
        </div>

        <div>
          <div className="flex items-center justify-center gap-1.5">
            <h2 className="text-2xl font-black text-white tracking-tight">{currentArtist}</h2>
          </div>
          <p className="text-xs text-[#909499] mt-0.5">
            {loading ? 'Загрузка репертуара...' : `${tracks.length} треков доступно`}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={() => handlePlayAll(false)}
            disabled={tracks.length === 0}
            className="flex items-center gap-2 bg-[#00e5ff] hover:bg-[#33ebff] disabled:opacity-50 text-black px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-lg shadow-cyan-500/20 active:scale-95 transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-black" />
            <span>Слушать всё</span>
          </button>

          <button
            onClick={() => handlePlayAll(true)}
            disabled={tracks.length === 0}
            className="flex items-center gap-2 bg-[#232328] hover:bg-[#2b2b32] text-white border border-[#35363e] px-4 py-2.5 rounded-xl text-xs font-bold active:scale-95 transition-all"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>Микс</span>
          </button>
        </div>
      </div>

      {/* Similar Artists Carousel */}
      {similarArtists.length > 0 && (
        <div className="mb-5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#909499] uppercase tracking-wider px-1">
            <Users className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>Похожие исполнители:</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-4 px-4">
            {similarArtists.map((simName) => (
              <button
                key={simName}
                onClick={() => {
                  haptic.selection();
                  setCurrentArtist(simName);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#202126] hover:bg-[#282930] text-xs font-semibold text-white/90 border border-[#2d2e36] whitespace-nowrap active:scale-95 transition-all flex items-center gap-1"
              >
                <span>{simName}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tracks List */}
      <div className="space-y-2 flex-1">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-bold text-[#909499] uppercase tracking-wider flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-white" />
            Популярные треки {currentArtist}
          </h3>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-2 text-[#909499]">
            <Loader2 className="w-6 h-6 animate-spin text-[#00e5ff]" />
            <span className="text-xs">Загружаем дискографию...</span>
          </div>
        ) : tracks.length > 0 ? (
          <div className="space-y-1">
            {tracks.map((track, idx) => (
              <TrackItem
                key={track.id}
                track={track}
                index={idx}
                playlistContext={tracks}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12 text-xs text-[#909499]">
            Треки для этого исполнителя временно недоступны.
          </div>
        )}
      </div>
    </div>
  );
};
