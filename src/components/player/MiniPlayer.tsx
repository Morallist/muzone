import React from 'react';
import { Play, Pause, SkipForward, Heart } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';

export const MiniPlayer: React.FC = () => {
  const {
    favoriteTracks,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    togglePlay,
    nextTrack,
    toggleLike,
    isFavorite,
    setFullScreenOpen,
    isWaveActive,
  } = usePlayerStore();
  const { haptic } = useTelegram();

  if (!currentTrack) return null;

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const isLiked =
    favoriteTracks.some((t) => t && String(t.id) === String(currentTrack.id)) ||
    isFavorite(currentTrack.id) ||
    !!currentTrack.isLiked;

  const handlePlayPause = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    togglePlay();
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.light();
    nextTrack();
  };

  const handleLike = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.light();
    toggleLike(currentTrack);
  };

  const handleOpenFull = () => {
    haptic.selection();
    setFullScreenOpen(true);
  };

  return (
    <div
      onClick={handleOpenFull}
      className="w-full px-2 pb-0.5 transition-all select-none cursor-pointer"
    >
      <div className="relative overflow-hidden bg-[#121216]/90 border border-white/[0.12] rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-2xl px-3 py-1.5 flex items-center justify-between group active:scale-[0.99] transition-all">
        {/* Subtle Ambient Color Glow inside mini player from track */}
        <div
          className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full blur-2xl opacity-20 pointer-events-none"
          style={{
            backgroundImage: `url(${currentTrack.coverUrl})`,
            backgroundSize: 'cover',
          }}
        />

        {/* Track Info & Cover */}
        <div className="flex items-center gap-2.5 min-w-0 pr-2 relative z-10">
          <div className="relative w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 shadow-md shadow-black/50 border border-white/10 bg-black/40">
            <img
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              className={`w-full h-full object-cover transition-transform duration-500 ${isPlaying ? 'scale-105' : 'scale-100 opacity-80'}`}
            />
            {isPlaying && (
              <div className="absolute inset-0 bg-black/25 flex items-end justify-center pb-1">
                <div className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-1" />
                  <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-2" />
                  <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-3" />
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {isWaveActive && (
                <span className="text-[9px] font-black uppercase tracking-wider text-cyan-300 bg-cyan-500/20 px-1.5 py-0.5 rounded-md border border-cyan-400/40 flex-shrink-0 animate-pulse">
                  Волна
                </span>
              )}
              <span className="text-[13px] font-semibold text-white tracking-tight truncate leading-tight">
                {currentTrack.title}
              </span>
            </div>
            <span className="text-[11px] text-white/50 font-medium truncate mt-0.5">
              {currentTrack.artist}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1 relative z-10">
          <button
            onClick={handleLike}
            className="p-1.5 text-white/40 hover:text-rose-400 active:scale-90 transition-all"
            title="Нравится"
          >
            <Heart
              className={`w-4 h-4 transition-transform ${
                isLiked ? 'text-rose-500 fill-rose-500 scale-110 drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]' : ''
              }`}
            />
          </button>
          <button
            onClick={handlePlayPause}
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shadow-lg shadow-white/20 hover:scale-105 active:scale-90 transition-all flex-shrink-0"
            title={isPlaying ? 'Пауза' : 'Слушать'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-black" />
            ) : (
              <Play className="w-4 h-4 fill-black ml-0.5" />
            )}
          </button>
          <button
            onClick={handleNext}
            className="p-1.5 text-white/40 hover:text-white active:scale-90 transition-all"
            title="Следующий трек"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>
        </div>

        {/* Sleek Neon Progress Bar at bottom */}
        <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/[0.06]">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-500 shadow-[0_0_8px_rgba(34,211,238,0.8)] transition-all duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};

