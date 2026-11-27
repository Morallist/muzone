import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  Heart,
  Shuffle,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Repeat,
  Repeat1,
  Share2,
  ListMusic,
  ThumbsDown,
  Download,
  Moon,
  FolderPlus,
  FileText,
  Loader2,
  Check,
  Radio,
  Sliders,
  Users,
  Send,
} from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram, resolveTelegramUser } from '../../hooks/useTelegram';
import { TrackItem } from './TrackItem';
import { SleepTimerModal } from './SleepTimerModal';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { SyncedLyricsView } from './SyncedLyricsView';
import { telemetry } from '../../services/telemetry';
import { apiFetch } from '../../services/api';

interface FullScreenPlayerProps {
  onSeek: (seconds: number) => void;
}

export const FullScreenPlayer: React.FC<FullScreenPlayerProps> = ({ onSeek }) => {
  const {
    favoriteTracks,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    isShuffle,
    repeatMode,
    isFullScreenOpen,
    queue,
    sleepTimerMinutes,
    sleepTimerEndTime,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    toggleRepeat,
    toggleLike,
    isFavorite,
    isDisliked,
    dislikeTrack,
    undislikeTrack,
    startRadioByTrack,
    setFullScreenOpen,
    // Offline
    isOfflineSaved,
    saveTrackOffline,
    removeTrackOffline,
    // Artist Profile
    openArtistProfile,
    // Equalizer
    setEqualizerOpen,
    // Jam
    setJamOpen,
    jamRoomId,
    // My Wave
    isWaveActive,
    // Speed / Slowed
    playbackRate,
    cyclePlaybackRate,
  } = usePlayerStore();
  const { haptic, showBackButton, hideBackButton } = useTelegram();

  const [activeCenterView, setActiveCenterView] = useState<'cover' | 'lyrics' | 'queue'>('cover');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSendingToTg, setIsSendingToTg] = useState(false);
  const [isSavingOffline, setIsSavingOffline] = useState(false);
  const [loadingRadio, setLoadingRadio] = useState(false);
  const [isSleepModalOpen, setIsSleepModalOpen] = useState(false);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);

  // Swipe & Drag Gestures State
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [dragY, setDragY] = useState(0);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Telegram BackButton & Android System Back Button integration
  const hasPushedPlayerHistoryRef = useRef<boolean>(false);

  useEffect(() => {
    if (isFullScreenOpen) {
      if (!hasPushedPlayerHistoryRef.current) {
        hasPushedPlayerHistoryRef.current = true;
        try {
          window.history.pushState({ muzone_modal: 'player' }, '');
        } catch {}
      }

      const handleBack = () => {
        setFullScreenOpen(false);
        if (hasPushedPlayerHistoryRef.current) {
          hasPushedPlayerHistoryRef.current = false;
          try {
            window.history.back();
          } catch {}
        }
      };

      const handlePopState = () => {
        hasPushedPlayerHistoryRef.current = false;
        setFullScreenOpen(false);
      };

      showBackButton(handleBack);
      window.addEventListener('popstate', handlePopState);

      return () => {
        hideBackButton(handleBack);
        window.removeEventListener('popstate', handlePopState);
      };
    } else {
      hideBackButton();
      hasPushedPlayerHistoryRef.current = false;
    }
  }, [isFullScreenOpen, showBackButton, hideBackButton, setFullScreenOpen]);

  // Synced and Plain Lyrics state
  const [plainLyrics, setPlainLyrics] = useState<string | null>(null);
  const [syncedLyrics, setSyncedLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);

  useEffect(() => {
    setPlainLyrics(null);
    setSyncedLyrics(null);
    if (activeCenterView === 'lyrics' && currentTrack) {
      loadLyrics();
    }
  }, [currentTrack?.id]);

  if (!isFullScreenOpen || !currentTrack) return null;

  const isLiked =
    favoriteTracks.some((t) => t && String(t.id) === String(currentTrack.id)) ||
    isFavorite(currentTrack.id) ||
    !!currentTrack.isLiked;
  const isCurrentDisliked = isDisliked(currentTrack);
  const isSavedOffline = isOfflineSaved(currentTrack.id);
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleDislike = () => {
    haptic.medium();
    if (isCurrentDisliked) {
      undislikeTrack(currentTrack.id);
      showToast('Блокировка снята');
    } else {
      dislikeTrack(currentTrack);
      showToast('Трек скрыт и больше не попадётся');
    }
  };

  // 1. Радио по треку
  const handleStartRadio = async () => {
    haptic.medium();
    setLoadingRadio(true);
    try {
      const count = await startRadioByTrack(currentTrack);
      showToast(`📻 Запущено радио (${count} треков)`);
    } catch {
      showToast('Не удалось загрузить радио');
    } finally {
      setLoadingRadio(false);
    }
  };

  // 2. Скачать трек в Telegram
  const handleDownloadToTelegram = async () => {
    haptic.medium();
    const tgUser = resolveTelegramUser();
    const chatId = tgUser?.id;

    if (!chatId) {
      showToast('Войдите в профиль или запустите @Vk_muza_bot');
      return;
    }

    setIsSendingToTg(true);
    try {
      const res = await apiFetch('/api/send-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track: currentTrack,
          chatId: chatId,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        telemetry.trackDownload(currentTrack);
        showToast('✓ Трек отправлен вам в чат с ботом!');
        haptic.selection();
      } else {
        showToast(data.error || 'Не удалось отправить файл');
      }
    } catch {
      showToast('Ошибка отправки в Telegram');
    } finally {
      setIsSendingToTg(false);
    }
  };

  // 3. Загрузка текста песни
  const loadLyrics = async () => {
    if (!currentTrack) return;
    setLoadingLyrics(true);
    try {
      const res = await fetch(
        `/api/lyrics?artist=${encodeURIComponent(currentTrack.artist)}&title=${encodeURIComponent(
          currentTrack.title
        )}`
      );
      const data = await res.json();
      if (data.ok) {
        setPlainLyrics(data.plainLyrics || data.lyrics || null);
        setSyncedLyrics(data.syncedLyrics || null);
      } else {
        setPlainLyrics(data.error || 'Текст для этого трека пока не найден.');
        setSyncedLyrics(null);
      }
    } catch {
      setPlainLyrics('Не удалось загрузить текст песни.');
      setSyncedLyrics(null);
    } finally {
      setLoadingLyrics(false);
    }
  };

  const toggleLyricsView = () => {
    haptic.light();
    if (activeCenterView === 'lyrics') {
      setActiveCenterView('cover');
    } else {
      setActiveCenterView('lyrics');
      if (!plainLyrics && !syncedLyrics) {
        loadLyrics();
      }
    }
  };

  // 4. Офлайн кэширование трека в память устройства
  const handleToggleOffline = async () => {
    haptic.medium();
    setIsSavingOffline(true);
    try {
      if (isSavedOffline) {
        const ok = await removeTrackOffline(currentTrack.id);
        if (ok) {
          showToast('Удалено из памяти устройства');
        } else {
          showToast('Ошибка при удалении');
        }
      } else {
        showToast('⏳ Скачиваем трек на устройство...');
        const ok = await saveTrackOffline(currentTrack);
        if (ok) {
          showToast('✓ Трек сохранён для прослушивания офлайн!');
          haptic.selection();
        } else {
          showToast('Не удалось загрузить аудиофайл офлайн');
        }
      }
    } catch {
      showToast('Ошибка офлайн-кэширования');
    } finally {
      setIsSavingOffline(false);
    }
  };

  // 5. Нативные жесты: плавный drag-to-dismiss на шторке и свайп треков на обложке
  // Свайп вниз на шторке/шапке плеера
  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
    setTouchStartY(e.touches[0].clientY);
    setIsDragging(true);
  };

  const handleHeaderTouchMove = (e: React.TouchEvent) => {
    if (touchStartY === null) return;
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - touchStartY;
    if (deltaY > 0) {
      // Плавное физическое сопротивление (iOS spring)
      const resisted = Math.pow(deltaY, 0.86) * 1.35;
      setDragY(resisted);
    }
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    setIsDragging(false);
    if (touchStartY === null) {
      setDragY(0);
      return;
    }
    const endY = e.changedTouches[0].clientY;
    const deltaY = endY - touchStartY;

    if (deltaY > 90) {
      haptic.light();
      setFullScreenOpen(false);
    }
    setDragY(0);
    setTouchStartX(null);
    setTouchStartY(null);
  };

  // Жесты на обложке трека: свайп влево/вправо (смена трека) и свайп вниз (закрытие)
  const handleCoverTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
    setTouchStartY(e.touches[0].clientY);
    setIsDragging(true);
  };

  const handleCoverTouchMove = (e: React.TouchEvent) => {
    if (touchStartX === null || touchStartY === null) return;
    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartX;
    const deltaY = currentY - touchStartY;

    if (deltaY > 25 && deltaY > Math.abs(deltaX)) {
      // Свайп вниз по обложке
      const resisted = Math.pow(deltaY, 0.86) * 1.35;
      setDragY(resisted);
      setSwipeOffset(0);
    } else if (Math.abs(deltaX) > Math.abs(deltaY)) {
      // Свайп влево/вправо по обложке
      setSwipeOffset(deltaX * 0.45);
      setDragY(0);
    }
  };

  const handleCoverTouchEnd = (e: React.TouchEvent) => {
    setIsDragging(false);
    if (touchStartX === null || touchStartY === null) {
      setDragY(0);
      setSwipeOffset(0);
      return;
    }
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const deltaX = endX - touchStartX;
    const deltaY = endY - touchStartY;

    if (deltaY > 90 && deltaY > Math.abs(deltaX)) {
      haptic.light();
      setFullScreenOpen(false);
    } else if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) {
        haptic.medium();
        nextTrack();
      } else {
        haptic.medium();
        prevTrack();
      }
    }

    setTouchStartX(null);
    setTouchStartY(null);
    setDragY(0);
    setSwipeOffset(0);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs)) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    const targetSeconds = (val / 100) * duration;
    onSeek(targetSeconds);
  };

  // 6. Поделиться deeplink с другом в Telegram
  const handleShare = () => {
    haptic.light();
    const queryStr = `${currentTrack.artist} ${currentTrack.title}`.trim();
    const encodedQuery = encodeURIComponent(queryStr);
    const botStartDeepLink = `https://t.me/Vk_muza_bot?start=q_${encodedQuery}`;
    const shareText = `🔥 Слушай «${currentTrack.artist} — ${currentTrack.title}» в MuzOne:\n${botStartDeepLink}`;
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(botStartDeepLink)}&text=${encodeURIComponent(`🔥 Слушай «${currentTrack.artist} — ${currentTrack.title}» в MuzOne:`)}`;

    try {
      if ((window as any).Telegram?.WebApp?.openTelegramLink) {
        (window as any).Telegram.WebApp.openTelegramLink(tgShareUrl);
      } else if (navigator.share) {
        navigator.share({
          title: currentTrack.title,
          text: shareText,
          url: botStartDeepLink,
        }).catch(() => {});
      } else {
        window.open(tgShareUrl, '_blank');
      }
    } catch {}

    try {
      navigator.clipboard.writeText(botStartDeepLink);
      showToast('Ссылка скопирована и готова к отправке!');
    } catch {
      showToast('Ссылка для друга сформирована!');
    }
  };

  const getRemainingTimerBadge = () => {
    if (sleepTimerMinutes === -1) return 'Конец трека';
    if (!sleepTimerEndTime) return null;
    const diff = Math.max(0, Math.ceil((sleepTimerEndTime - Date.now()) / 60000));
    return `${diff}м`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#09090b] flex flex-col justify-between px-6 select-none overflow-hidden overscroll-none"
      style={{
        height: 'var(--app-viewport-height, 100%)',
        transform: dragY > 0 ? `translateY(${Math.min(dragY, 260)}px)` : 'none',
        opacity: dragY > 0 ? Math.max(0.4, 1 - dragY / 320) : 1,
        transition: isDragging ? 'none' : 'transform 0.32s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.32s ease-out',
        paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 16px) + 2px)',
        paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 20px) + 12px)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 24px)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 24px)',
      }}
    >
      {/* Dynamic Ambient Blur Canvas from album art (Apple Music style) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div
          className="absolute -inset-16 bg-cover bg-center blur-[90px] opacity-35 scale-125 transition-all duration-1000"
          style={{
            backgroundImage: `url(${currentTrack.coverUrl})`,
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#09090b]/70 via-[#09090b]/85 to-[#09090b]" />
      </div>

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-[#121216]/95 border border-white/10 text-white px-4 py-2 rounded-full text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-150 z-50 whitespace-nowrap">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Handle Bar for Native Swipe Down (iOS Drawer Pill) */}
      <div
        onTouchStart={handleHeaderTouchStart}
        onTouchMove={handleHeaderTouchMove}
        onTouchEnd={handleHeaderTouchEnd}
        className="w-full flex items-center justify-center pt-1.5 pb-2 cursor-grab active:cursor-grabbing touch-none select-none z-10"
      >
        <div className="w-11 h-1.5 bg-white/25 hover:bg-white/40 active:bg-white/60 rounded-full transition-colors shadow-sm" />
      </div>

      {/* Top Header */}
      <div
        onTouchStart={handleHeaderTouchStart}
        onTouchMove={handleHeaderTouchMove}
        onTouchEnd={handleHeaderTouchEnd}
        className="flex items-center justify-between select-none relative z-10"
      >
        <button
          onClick={() => {
            haptic.light();
            setFullScreenOpen(false);
          }}
          className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white/70 hover:text-white active:scale-90 transition-all shadow-sm"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {/* Center Title or Timer Badge */}
        <div className="flex items-center gap-1.5">
          {sleepTimerMinutes !== null && (
            <button
              onClick={() => setIsSleepModalOpen(true)}
              className="bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-sm animate-pulse"
            >
              <Moon className="w-3 h-3" />
              {getRemainingTimerBadge()}
            </button>
          )}
          {isWaveActive ? (
            <span className="text-[11px] font-extrabold text-cyan-300 tracking-wide uppercase px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 flex items-center gap-1.5 shadow-[0_0_12px_rgba(34,211,238,0.25)]">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,1)] animate-ping" />
              <span>Моя Волна</span>
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-white/50 tracking-widest uppercase px-3 py-1 rounded-full bg-white/[0.04] border border-white/5">
              {activeCenterView === 'queue'
                ? 'Очередь'
                : activeCenterView === 'lyrics'
                ? 'Караоке'
                : 'Сейчас играет'}
            </span>
          )}
        </div>

        {/* Action icons on right */}
        <div className="flex items-center gap-1.5">
          {/* Equalizer Modal button */}
          <button
            onClick={() => {
              haptic.light();
              setEqualizerOpen(true);
            }}
            title="Эквалайзер"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white/60 hover:text-cyan-400 active:scale-90 transition-all"
          >
            <Sliders className="w-4 h-4" />
          </button>

          {/* Telegram Jam */}
          <button
            onClick={() => {
              haptic.light();
              setJamOpen(true);
            }}
            title="Слушать вместе"
            className={`w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center active:scale-90 transition-all ${
              jamRoomId ? 'text-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.5)]' : 'text-white/60 hover:text-purple-400'
            }`}
          >
            <Users className="w-4 h-4" />
          </button>

          {/* Sleep timer */}
          <button
            onClick={() => {
              haptic.light();
              setIsSleepModalOpen(true);
            }}
            title="Таймер сна"
            className={`w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center active:scale-90 transition-all ${
              sleepTimerMinutes !== null ? 'text-indigo-400 border-indigo-500/40' : 'text-white/60 hover:text-white'
            }`}
          >
            <Moon className="w-4 h-4" />
          </button>

          {/* Lyrics toggle button */}
          <button
            onClick={toggleLyricsView}
            title="Текст песни"
            className={`w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center active:scale-90 transition-all ${
              activeCenterView === 'lyrics' ? 'text-cyan-400 border-cyan-400/40 bg-cyan-500/10' : 'text-white/60 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
          </button>

          {/* Queue toggle */}
          <button
            onClick={() => {
              haptic.light();
              setActiveCenterView(activeCenterView === 'queue' ? 'cover' : 'queue');
            }}
            title="Очередь"
            className={`w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center active:scale-90 transition-all ${
              activeCenterView === 'queue' ? 'text-cyan-400 border-cyan-400/40 bg-cyan-500/10' : 'text-white/60 hover:text-white'
            }`}
          >
            <ListMusic className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* CENTER VIEW: Cover / Synced Karaoke Lyrics / Queue */}
      {activeCenterView === 'queue' ? (
        /* Queue View with native kinetic scrolling */
        <div className="flex-1 my-4 overflow-y-auto space-y-1 native-scroll overscroll-contain select-none z-10">
          {queue.map((track) => (
            <TrackItem key={track.id} track={track} />
          ))}
        </div>
      ) : activeCenterView === 'lyrics' ? (
        /* Synced Karaoke Lyrics View */
        <div className="flex-1 my-3 min-h-0 flex flex-col justify-between overscroll-contain select-none z-10">
          {loadingLyrics ? (
            <div className="flex-1 flex flex-col items-center justify-center text-white/50 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
              <span className="text-sm font-medium">Загружаем слова песни...</span>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col">
              <SyncedLyricsView
                syncedLyrics={syncedLyrics}
                plainLyrics={plainLyrics}
                currentTime={currentTime}
                onSeek={onSeek}
              />
            </div>
          )}
          <button
            onClick={() => setActiveCenterView('cover')}
            className="w-full text-center text-xs text-white/40 hover:text-white pt-2.5 font-medium transition-colors"
          >
            ← Вернуться к обложке
          </button>
        </div>
      ) : (
        /* Main Album Cover View with Dynamic Neon Visualizer & Swipe */
        <div className="flex-1 flex flex-col items-center justify-center my-4 relative z-10">
          {/* Animated Neon Ambient Pulse Glow */}
          <div
            className={`absolute w-72 h-72 sm:w-84 sm:h-84 rounded-full pointer-events-none transition-all duration-700 ${
              isPlaying
                ? 'opacity-70 scale-110 bg-gradient-to-tr from-cyan-500/30 via-indigo-500/25 to-pink-500/25 blur-3xl animate-pulse'
                : 'opacity-0 scale-95'
            }`}
          />

          {/* Cover Card with Touch Swipe Effect & Pull Down */}
          <div
            onClick={toggleLyricsView}
            onTouchStart={handleCoverTouchStart}
            onTouchMove={handleCoverTouchMove}
            onTouchEnd={handleCoverTouchEnd}
            style={{
              transform: swipeOffset !== 0 ? `translateX(${swipeOffset}px)` : 'none',
              transition: isDragging ? 'none' : 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)',
            }}
            className={`w-64 h-64 sm:w-80 sm:h-80 rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.8)] overflow-hidden bg-[#16161a] cursor-pointer group relative z-10 touch-none select-none transition-all duration-500 ${
              isPlaying
                ? 'scale-[1.02] border border-white/15'
                : 'scale-95 opacity-85 border border-white/5'
            }`}
          >
            <img
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-xs text-white font-semibold backdrop-blur-[2px] p-4 text-center">
              <span>💬 Нажмите для караоке / слов песни</span>
              <span className="text-[10px] text-cyan-300 mt-1 font-normal">Свайп влево/вправо — сменить трек</span>
            </div>
          </div>

          {/* Dancing Audio Spectrum Equalizer Bars underneath */}
          <div className="flex items-end justify-center gap-1.5 mt-5 h-6 z-10">
            {[40, 75, 55, 90, 30, 70, 95, 45, 80, 40, 85, 60, 95, 65, 50, 80].map((h, i) => (
              <span
                key={i}
                className={`w-1 rounded-full transition-all duration-150 ${
                  isPlaying
                    ? 'bg-gradient-to-t from-cyan-500 to-blue-400 shadow-[0_0_8px_rgba(34,211,238,0.6)]'
                    : 'bg-white/10 h-1 opacity-40'
                }`}
                style={{
                  height: isPlaying
                    ? `${Math.max(20, (h * (((Math.floor(currentTime * 4) + i * 2) % 10) + 1)) / 10)}%`
                    : '4px',
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Track Info & Actions: Clean 2-tier layout so title is never squished */}
      <div className="relative z-10">
        {/* Tier 1: Full-width Track Title, Artist & Primary Like/Dislike */}
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex flex-col min-w-0 flex-1">
            <h2 className="text-xl font-bold text-white tracking-tight truncate">{currentTrack.title}</h2>
            <button
              onClick={() => {
                haptic.selection();
                openArtistProfile(currentTrack.artist);
              }}
              className="text-sm text-white/55 hover:text-cyan-400 transition-colors truncate text-left flex items-center gap-1 group active:scale-95 mt-0.5"
              title="Открыть профиль артиста"
            >
              <span className="group-hover:underline font-medium truncate">{currentTrack.artist}</span>
              <span className="text-[11px] text-cyan-400/60 group-hover:text-cyan-400 flex-shrink-0">→</span>
            </button>
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Dislike */}
            <button
              onClick={handleDislike}
              className={`p-2.5 rounded-full bg-white/[0.05] border border-white/[0.08] transition-all active:scale-90 ${
                isCurrentDisliked ? 'text-rose-500 fill-rose-500 border-rose-500/30 bg-rose-500/10' : 'text-white/45 hover:text-rose-400'
              }`}
              title="Не нравится"
            >
              <ThumbsDown className="w-5 h-5" />
            </button>

            {/* Like */}
            <button
              onClick={() => {
                haptic.light();
                toggleLike(currentTrack);
              }}
              className={`p-2.5 rounded-full bg-white/[0.05] border border-white/[0.08] transition-all active:scale-90 ${
                isLiked ? 'border-rose-500/30 bg-rose-500/10' : ''
              }`}
              title="Нравится"
            >
              <Heart
                className={`w-5 h-5 transition-transform ${
                  isLiked ? 'text-rose-500 fill-rose-500 drop-shadow-[0_0_8px_rgba(244,63,94,0.7)]' : 'text-white/50 hover:text-white'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Tier 2: Quick Action Pill Bar (Offline, Telegram, Radio, Playlist, Share) */}
        <div className="flex items-center justify-between gap-1.5 mb-3.5 bg-white/[0.03] border border-white/[0.06] rounded-2xl px-2.5 py-1.5">
          {/* 100% Offline Save/Remove */}
          <button
            onClick={handleToggleOffline}
            disabled={isSavingOffline}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all active:scale-90 ${
              isSavedOffline ? 'text-emerald-400 bg-emerald-500/15' : 'text-white/55 hover:text-white hover:bg-white/[0.05]'
            }`}
            title={isSavedOffline ? 'Сохранено офлайн' : 'Сохранить офлайн'}
          >
            {isSavingOffline ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            ) : isSavedOffline ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>Офлайн</span>
          </button>

          {/* Download to Telegram Chat */}
          <button
            onClick={handleDownloadToTelegram}
            disabled={isSendingToTg}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold text-white/55 hover:text-cyan-400 hover:bg-white/[0.05] transition-all active:scale-90"
            title="Отправить MP3 в Telegram"
          >
            {isSendingToTg ? (
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>В TG</span>
          </button>

          {/* Radio Station */}
          <button
            onClick={handleStartRadio}
            disabled={loadingRadio}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold text-white/55 hover:text-purple-400 hover:bg-white/[0.05] transition-all active:scale-90"
            title="Включить радио по треку"
          >
            {loadingRadio ? (
              <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
            ) : (
              <Radio className="w-4 h-4" />
            )}
            <span>Радио</span>
          </button>

          {/* Slowed / Speed Up Toggle (Works natively on iOS & Android in background) */}
          <button
            onClick={() => {
              haptic.medium();
              const nextRate = cyclePlaybackRate();
              if (nextRate === 0.85) showToast('🌙 Режим Slowed (0.85x)');
              else if (nextRate === 1.15) showToast('⚡ Режим Speed Up (1.15x)');
              else showToast('🎵 Обычная скорость (1.0x)');
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all active:scale-90 ${
              playbackRate === 0.85
                ? 'text-purple-300 bg-purple-500/20 border border-purple-400/40 shadow-[0_0_10px_rgba(168,85,247,0.3)]'
                : playbackRate === 1.15
                ? 'text-amber-300 bg-amber-500/20 border border-amber-400/40 shadow-[0_0_10px_rgba(251,191,36,0.3)]'
                : 'text-white/55 hover:text-white hover:bg-white/[0.05]'
            }`}
            title="Переключить режим Slowed (0.85x) / 1x / Speed Up (1.15x)"
          >
            <span>{playbackRate === 0.85 ? 'Slowed' : playbackRate === 1.15 ? 'Speed+' : '1.0x'}</span>
          </button>

          {/* Add to Playlist */}
          <button
            onClick={() => {
              haptic.light();
              setIsPlaylistModalOpen(true);
            }}
            className="p-1.5 rounded-xl text-white/55 hover:text-white hover:bg-white/[0.05] transition-all active:scale-90"
            title="Добавить в плейлист"
          >
            <FolderPlus className="w-4 h-4" />
          </button>

          {/* Share Deeplink */}
          <button
            onClick={handleShare}
            className="p-1.5 rounded-xl text-white/55 hover:text-cyan-400 hover:bg-white/[0.05] transition-all active:scale-90"
            title="Поделиться в Telegram"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar / Scrubber */}
        <div className="space-y-1 mb-5">
          <input
            type="range"
            min="0"
            max="100"
            value={isNaN(progress) ? 0 : progress}
            onChange={handleSeek}
            className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-cyan-400"
          />
          <div className="flex justify-between text-[11px] text-white/40 font-mono font-medium">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Control Buttons */}
        <div className="flex items-center justify-between px-3">
          {/* Shuffle */}
          <button
            onClick={() => {
              haptic.light();
              toggleShuffle();
            }}
            className={`p-2.5 rounded-full transition-colors active:scale-90 ${
              isShuffle ? 'text-cyan-400 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)]' : 'text-white/30 hover:text-white/70'
            }`}
          >
            <Shuffle className="w-5 h-5" />
          </button>

          {/* Prev */}
          <button
            onClick={() => {
              haptic.medium();
              prevTrack();
            }}
            className="p-2 text-white/80 hover:text-white active:scale-90 transition-transform"
          >
            <SkipBack className="w-7 h-7 fill-current" />
          </button>

          {/* Play/Pause */}
          <button
            onClick={() => {
              haptic.heavy();
              togglePlay();
            }}
            className="w-16 h-16 rounded-full bg-white flex items-center justify-center text-black active:scale-90 hover:scale-105 shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-all"
          >
            {isPlaying ? (
              <Pause className="w-7 h-7 fill-black" />
            ) : (
              <Play className="w-7 h-7 fill-black ml-1" />
            )}
          </button>

          {/* Next */}
          <button
            onClick={() => {
              haptic.medium();
              nextTrack();
            }}
            className="p-2 text-white/80 hover:text-white active:scale-90 transition-transform"
          >
            <SkipForward className="w-7 h-7 fill-current" />
          </button>

          {/* Repeat */}
          <button
            onClick={() => {
              haptic.light();
              toggleRepeat();
            }}
            className={`p-2.5 rounded-full transition-colors active:scale-90 ${
              repeatMode !== 'off' ? 'text-cyan-400 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)]' : 'text-white/30 hover:text-white/70'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-5 h-5" />
            ) : (
              <Repeat className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Modals */}
      <SleepTimerModal isOpen={isSleepModalOpen} onClose={() => setIsSleepModalOpen(false)} />
      <AddToPlaylistModal
        isOpen={isPlaylistModalOpen}
        track={currentTrack}
        onClose={() => setIsPlaylistModalOpen(false)}
      />
    </div>
  );
};
