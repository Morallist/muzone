import React, { useState } from 'react';
import { Play, MoreVertical, Heart, Download, FolderPlus, ThumbsDown, Loader2, Radio, Trash2 } from 'lucide-react';
import { Track } from '../../types/music';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram, resolveTelegramUser } from '../../hooks/useTelegram';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { telemetry } from '../../services/telemetry';
import { apiFetch } from '../../services/api';

interface TrackItemProps {
  track: Track;
  index?: number;
  playlistContext?: Track[];
  onRemoveFromPlaylist?: () => void;
}

export const TrackItem: React.FC<TrackItemProps> = ({
  track,
  index,
  playlistContext,
  onRemoveFromPlaylist,
}) => {
  const {
    favoriteTracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    toggleLike,
    isFavorite,
    dislikeTrack,
    startRadioByTrack,
    isOfflineSaved,
  } = usePlayerStore();
  const { haptic } = useTelegram();

  const [menuOpen, setMenuOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [sendingToTg, setSendingToTg] = useState(false);

  const isCurrent = currentTrack && String(currentTrack.id) === String(track.id);
  const isLiked = favoriteTracks.some((t) => t && String(t.id) === String(track.id)) || isFavorite(track.id) || !!track.isLiked;
  const isSavedOffline = isOfflineSaved(track.id);

  const handleTrackClick = () => {
    haptic.selection();
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, playlistContext);
    }
  };

  const handleLikeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.light();
    toggleLike(track);
  };

  const handleSendToTg = async (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    const tgUser = resolveTelegramUser();
    const chatId = tgUser?.id;

    if (!chatId) {
      alert('Войдите в свой аккаунт или запустите бота @Vk_muza_bot в Telegram для получения файлов.');
      setMenuOpen(false);
      return;
    }

    setSendingToTg(true);
    try {
      const res = await apiFetch('/api/send-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track, chatId }),
      });
      const data = await res.json();
      if (data.ok) {
        telemetry.trackDownload(track);
        haptic.selection();
      }
    } catch {}
    setSendingToTg(false);
    setMenuOpen(false);
  };

  const handleDislike = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    dislikeTrack(track);
    setMenuOpen(false);
  };

  const handleRadio = async (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    setMenuOpen(false);
    await startRadioByTrack(track);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="relative">
      <div
        onClick={handleTrackClick}
        className={`group flex items-center justify-between p-2 rounded-2xl transition-all duration-200 cursor-pointer active:scale-[0.98] select-none ${
          isCurrent
            ? 'bg-gradient-to-r from-cyan-500/15 via-white/[0.04] to-transparent border border-cyan-500/25 shadow-sm'
            : 'hover:bg-white/[0.04] border border-transparent'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {index !== undefined && (
            <div className="w-5 flex items-center justify-center flex-shrink-0">
              {index === 0 ? (
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-amber-400 to-yellow-500 text-black text-[10px] font-black flex items-center justify-center shadow-[0_0_8px_rgba(251,191,36,0.6)]">
                  1
                </span>
              ) : index === 1 ? (
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-slate-200 to-zinc-400 text-black text-[10px] font-black flex items-center justify-center shadow-sm">
                  2
                </span>
              ) : index === 2 ? (
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-amber-600 to-orange-700 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                  3
                </span>
              ) : (
                <span className="text-[12px] font-bold text-white/30 font-mono">
                  {index + 1}
                </span>
              )}
            </div>
          )}

          {/* Cover with animated wave equalizer */}
          <div className="relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 shadow-md shadow-black/40 border border-white/10 bg-[#16161a]">
            <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
            {isCurrent && (
              <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px] flex items-center justify-center">
                {isPlaying ? (
                  <div className="flex items-end gap-0.5 h-3.5">
                    <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-1 shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
                    <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-2 shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
                    <span className="w-0.5 bg-cyan-400 rounded-full animate-eq-3 shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
                  </div>
                ) : (
                  <Play className="w-4 h-4 text-cyan-400 fill-cyan-400 ml-0.5" />
                )}
              </div>
            )}
          </div>

          {/* Title and Artist */}
          <div className="flex flex-col min-w-0">
            <span
              className={`text-[15px] font-semibold truncate leading-tight transition-colors ${
                isCurrent ? 'text-cyan-300 font-bold' : 'text-white/95 group-hover:text-white'
              }`}
            >
              {track.title}
            </span>
            <span className="text-[12px] text-white/45 truncate mt-0.5 group-hover:text-white/60 flex items-center gap-1.5">
              {isSavedOffline && (
                <span
                  className="inline-flex items-center justify-center px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-bold leading-none flex-shrink-0"
                  title="Сохранено в памяти устройства (офлайн)"
                >
                  ✓ Офлайн
                </span>
              )}
              <span className="truncate">{track.artist}</span>
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pl-2 flex-shrink-0">
          <button
            onClick={handleLikeClick}
            className="text-white/35 hover:text-rose-400 p-1.5 active:scale-90 transition-all"
            title="В избранное"
          >
            <Heart
              className={`w-4 h-4 transition-transform ${
                isLiked ? 'text-rose-500 fill-rose-500 scale-110 drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]' : ''
              }`}
            />
          </button>
          <span className="text-[12px] text-white/30 hidden sm:inline font-mono">
            {formatTime(track.duration)}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              haptic.light();
              setMenuOpen(!menuOpen);
            }}
            className="text-white/35 hover:text-white p-1.5 active:scale-90 transition-all rounded-full hover:bg-white/[0.06]"
            title="Опции"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Context Menu Dropdown */}
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div className="absolute right-2 top-12 z-50 bg-[#0a0a0d]/95 border border-white/[0.09] rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl p-1.5 w-56 space-y-0.5 animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={handleSendToTg}
              disabled={sendingToTg}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-white/90 hover:text-white hover:bg-white/[0.08] rounded-xl transition-colors"
            >
              {sendingToTg ? (
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              ) : (
                <Download className="w-4 h-4 text-cyan-400" />
              )}
              <span>Скачать в Telegram</span>
            </button>

            <button
              onClick={handleRadio}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-white/90 hover:text-white hover:bg-white/[0.08] rounded-xl transition-colors"
            >
              <Radio className="w-4 h-4 text-purple-400" />
              <span>Радио по треку</span>
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                haptic.light();
                setMenuOpen(false);
                const queryStr = `${track.artist} ${track.title}`.trim();
                const botLink = `https://t.me/Vk_muza_bot?start=q_${encodeURIComponent(queryStr)}`;
                const shareText = `🔥 Слушай «${track.artist} — ${track.title}» в MuzOne:\n${botLink}`;
                const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(botLink)}&text=${encodeURIComponent(`🔥 Слушай «${track.artist} — ${track.title}» в MuzOne:`)}`;
                try {
                  if ((window as any).Telegram?.WebApp?.openTelegramLink) {
                    (window as any).Telegram.WebApp.openTelegramLink(tgShareUrl);
                  } else if (navigator.share) {
                    navigator.share({ title: track.title, text: shareText, url: botLink }).catch(() => {});
                  } else {
                    window.open(tgShareUrl, '_blank');
                  }
                } catch {}
                try {
                  navigator.clipboard.writeText(botLink);
                } catch {}
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-white/90 hover:text-white hover:bg-white/[0.08] rounded-xl transition-colors"
            >
              <span className="text-cyan-400 text-base leading-none">↗</span>
              <span>Поделиться с другом</span>
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                setPlaylistModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-white/90 hover:text-white hover:bg-white/[0.08] rounded-xl transition-colors"
            >
              <FolderPlus className="w-4 h-4 text-blue-400" />
              <span>Добавить в плейлист</span>
            </button>

            <button
              onClick={handleDislike}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors"
            >
              <ThumbsDown className="w-4 h-4 text-rose-400" />
              <span>Не нравится (скрыть)</span>
            </button>

            {onRemoveFromPlaylist && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  haptic.medium();
                  setMenuOpen(false);
                  onRemoveFromPlaylist();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10 rounded-lg transition-colors border-t border-[#333336]/60 mt-1"
              >
                <Trash2 className="w-4 h-4 text-red-400" />
                <span>Удалить из плейлиста</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* Playlist modal */}
      <AddToPlaylistModal
        isOpen={playlistModalOpen}
        track={track}
        onClose={() => setPlaylistModalOpen(false)}
      />
    </div>
  );
};
