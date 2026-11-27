import { useEffect, useRef } from 'react';
import { usePlayerStore } from '../store/usePlayerStore';
import { telemetry } from '../services/telemetry';
import { audioEngine, isMobileDevice } from '../services/audioEngine';
import { audioCache } from '../services/audioCache';
import { api, apiFetch, normalizeDirectAudioUrl, resolveDirectStreamUrl } from '../services/api';

const resolveStreamUrl = (url?: string, _track?: { artist?: string; title?: string } | null): string => {
  return normalizeDirectAudioUrl(url);
};

export const useAudio = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloaderRef = useRef<HTMLAudioElement | null>(null);
  const currentTrackIdRef = useRef<string | null>(null);
  const lastReportedPlayIdRef = useRef<string | null>(null);
  const isChangingTrackRef = useRef<boolean>(false);
  const isExplicitUserPauseRef = useRef<boolean>(false);
  const wasInterruptedByCallRef = useRef<boolean>(false);
  const lastPositionUpdateRef = useRef<number>(0);
  const prewarmedTrackIdRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<number | null>(
    usePlayerStore.getState().currentTime > 0 ? usePlayerStore.getState().currentTime : null
  );
  const errorTimestampsRef = useRef<number[]>([]);

  const {
    currentTrack,
    isPlaying,
    volume,
    playbackRate,
    setCurrentTime,
    setDuration,
    nextTrack,
    prevTrack,
    togglePlay,
    jamRoomId,
    isJamHost,
    updateJamRoom,
    loadOfflineTracks,
  } = usePlayerStore();

  // Загружаем сохраненные офлайн-треки при старте
  useEffect(() => {
    loadOfflineTracks().catch(() => {});
  }, []);

  // Инициализация HTML5 Audio (единый экземпляр HTMLAudioElement для стабильной работы в фоне на iOS Safari)
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';

    // Не устанавливаем crossOrigin = 'anonymous', чтобы браузер воспроизводил прямые MP3-потоки с CDN zaycev.net / hitmoz без CORS-блокировок

    // Критически важные атрибуты для iOS Safari (фоновое воспроизведение и Lock Screen)
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    audio.setAttribute('x-webkit-airplay', 'allow');
    (audio as any).playsInline = true;
    (audio as any).webkitPlaysInline = true;

    // Прикрепляем аудио-элемент к DOM, чтобы WebKit на iOS не выгружал его как detached элемент при блокировке экрана
    audio.style.position = 'fixed';
    audio.style.pointerEvents = 'none';
    audio.style.opacity = '0';
    audio.style.width = '1px';
    audio.style.height = '1px';
    audio.style.bottom = '0';
    audio.style.left = '0';
    audio.setAttribute('aria-hidden', 'true');
    document.body.appendChild(audio);

    audioRef.current = audio;

    // Инициализация предзагрузчика только для Desktop (на мобильных устройствах второй элемент конфликтует за фокус в ОС)
    if (!isMobileDevice()) {
      const preloader = new Audio();
      preloader.preload = 'auto';
      preloaderRef.current = preloader;
    }

    const updatePositionState = (pos: number, dur: number) => {
      if (
        'mediaSession' in navigator &&
        'setPositionState' in navigator.mediaSession &&
        dur > 0 &&
        Number.isFinite(dur) &&
        Number.isFinite(pos)
      ) {
        try {
          const clamped = Math.min(Math.max(pos, 0), dur);
          navigator.mediaSession.setPositionState({
            duration: Math.round(dur),
            playbackRate: 1,
            position: Math.round(clamped),
          });
          lastPositionUpdateRef.current = clamped;
        } catch {}
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);

      // Обновляем системный прогресс Lock Screen на iOS раз в 4 секунды, чтобы не перегружать MediaRemote
      if (Math.abs(audio.currentTime - lastPositionUpdateRef.current) >= 4) {
        updatePositionState(audio.currentTime, audio.duration || 0);
      }

      // Таймер сна
      const { sleepTimerEndTime, setSleepTimer, togglePlay } = usePlayerStore.getState();
      if (sleepTimerEndTime && Date.now() >= sleepTimerEndTime) {
        setSleepTimer(null);
        togglePlay();
        return;
      }

      // Фоновый предзагрузчик следующего трека (заранее разрешает прямую CDN-ссылку zaycev.net для мгновенного бесшовного переключения)
      if (audio.currentTime > 8) {
        const { queue, currentIndex } = usePlayerStore.getState();
        const nextIdx = currentIndex + 1;
        if (nextIdx < queue.length) {
          const nextTrk = queue[nextIdx];
          if (nextTrk && nextTrk.audioUrl && prewarmedTrackIdRef.current !== nextTrk.id) {
            prewarmedTrackIdRef.current = nextTrk.id;
            resolveDirectStreamUrl(nextTrk.audioUrl, nextTrk)
              .then((directUrl) => {
                if (directUrl && directUrl.startsWith('http')) {
                  nextTrk.audioUrl = directUrl;
                  usePlayerStore.getState().updateTrackAudioUrl(nextTrk.id, directUrl);
                  if (!isMobileDevice() && preloaderRef.current && preloaderRef.current.src !== directUrl) {
                    preloaderRef.current.src = directUrl;
                    preloaderRef.current.load();
                  }
                }
              })
              .catch(() => {});
          }
        }
      }
    };

    const syncMediaSessionNow = () => {
      if (!('mediaSession' in navigator)) return;
      const activeTrack = usePlayerStore.getState().currentTrack;
      if (!activeTrack) return;

      const defaultLogoPath = `${(import.meta as any).env?.BASE_URL || './'}logo.png`;
      let artworkSrc = defaultLogoPath;
      if (activeTrack.coverUrl && !activeTrack.coverUrl.startsWith('data:')) {
        try {
          artworkSrc = new URL(activeTrack.coverUrl, window.location.href).href;
        } catch {
          artworkSrc = activeTrack.coverUrl;
        }
      } else {
        try {
          artworkSrc = new URL(defaultLogoPath, window.location.href).href;
        } catch {}
      }

      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: activeTrack.title || 'MuzOne',
          artist: activeTrack.artist || 'Неизвестный исполнитель',
          album: activeTrack.album || 'MuzOne: Без цензуры',
          artwork: [
            { src: artworkSrc, sizes: '96x96', type: 'image/png' },
            { src: artworkSrc, sizes: '128x128', type: 'image/png' },
            { src: artworkSrc, sizes: '192x192', type: 'image/png' },
            { src: artworkSrc, sizes: '256x256', type: 'image/png' },
            { src: artworkSrc, sizes: '512x512', type: 'image/png' },
          ],
        });
      } catch {}
    };

    const handleLoadedMetadata = () => {
      const dur = audio.duration && Number.isFinite(audio.duration) ? audio.duration : usePlayerStore.getState().currentTrack?.duration || 180;
      setDuration(dur);
      syncMediaSessionNow();
      updatePositionState(audio.currentTime, dur);
      if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
        try {
          audio.currentTime = pendingSeekRef.current;
        } catch {}
        pendingSeekRef.current = null;
      }
    };

    const applyPlaybackRate = (el: HTMLAudioElement) => {
      const rate = usePlayerStore.getState().playbackRate || 1.0;
      el.playbackRate = rate;
      (el as any).preservesPitch = rate === 1.0;
      (el as any).mozPreservesPitch = rate === 1.0;
      (el as any).webkitPreservesPitch = rate === 1.0;
    };

    const handleEnded = () => {
      const {
        sleepTimerMinutes,
        setSleepTimer,
        togglePlay,
        nextTrack,
        repeatMode,
        queue,
        currentIndex,
        currentTrack: activeTrk,
        isWaveActive,
        fetchMoreWaveTracks,
        isOfflineSaved,
      } = usePlayerStore.getState();
      if (sleepTimerMinutes === -1) {
        setSleepTimer(null);
        togglePlay();
        return;
      }
      if (repeatMode === 'one') {
        if (audioRef.current) {
          audioRef.current.currentTime = 0;
          applyPlaybackRate(audioRef.current);
          audioRef.current.play().catch((err) => console.log('Replay error:', err));
        }
        return;
      }

      if (queue.length === 0) return;

      const actualIndex = activeTrk
        ? queue.findIndex((t) => t && String(t.id) === String(activeTrk.id))
        : currentIndex;
      const baseIndex = actualIndex !== -1 ? actualIndex : currentIndex;

      // Фоновая подкачка для бесконечной Моей Волны
      if (isWaveActive && baseIndex >= queue.length - 4) {
        fetchMoreWaveTracks().catch(() => {});
      }

      let nextIndex = baseIndex + 1;
      if (nextIndex >= queue.length) {
        if (isWaveActive) {
          // Делегируем nextTrack() подгрузку новой порции Моей Волны
          nextTrack();
          return;
        }
        if (repeatMode === 'all') {
          nextIndex = 0;
        } else {
          usePlayerStore.setState({ isPlaying: false });
          return;
        }
      }

      const nextTrk = queue[nextIndex];
      const audioEl = audioRef.current;
      // Если следующий трек сохранен в офлайн-кэше (IndexedDB), делегируем переключение в useEffect([currentTrack]),
      // чтобы он взял локальный Blob URL вместо сетевого запроса
      if (nextTrk && audioEl && !isOfflineSaved(nextTrk.id)) {
        // КРИТИЧЕСКИ ВАЖНО: синхронно переключаем src и вызываем play() внутри handleEnded,
        // сохраняя привилегию непрерывного воспроизведения в фоне и на заблокированном экране!
        isChangingTrackRef.current = true;
        currentTrackIdRef.current = nextTrk.id;
        audioEl.src = resolveStreamUrl(nextTrk.audioUrl, nextTrk);
        applyPlaybackRate(audioEl);
        audioEl.currentTime = 0;
        const playPromise = audioEl.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => console.log('Continuous play error:', err));
        }
        nextTrack();
        if (lastReportedPlayIdRef.current !== nextTrk.id) {
          lastReportedPlayIdRef.current = nextTrk.id;
          telemetry.trackPlay(nextTrk);
        }
        setTimeout(() => {
          isChangingTrackRef.current = false;
        }, 500);
      } else {
        nextTrack();
      }
    };

    const handleError = (e: Event) => {
      console.warn('Audio tag playback error:', e);
      const now = Date.now();
      // Очищаем старые ошибки старше 3 секунд
      errorTimestampsRef.current = errorTimestampsRef.current.filter((t) => now - t < 3000);
      errorTimestampsRef.current.push(now);

      // Защита от бесконечного/быстрого перелистывания (skip storm):
      // Если произошло более 3 ошибок подряд за 3 секунды — останавливаем плеер, а не крутим бесконечно
      if (errorTimestampsRef.current.length > 3) {
        console.warn('Playback error loop prevented (too many consecutive errors). Pausing.');
        usePlayerStore.setState({ isPlaying: false });
        isChangingTrackRef.current = false;
        return;
      }

      const { queue, isPlaying, nextTrack, currentTrack } = usePlayerStore.getState();
      if (!isPlaying) return;

      // Попытка авто-восстановления текущего трека через свежий поиск (до 3 попыток подряд)
      if (currentTrack && (!currentTrack.audioUrl || errorTimestampsRef.current.length <= 3)) {
        const rawTitle = currentTrack.title || '';
        const rawArtist = currentTrack.artist || '';
        // Если в названии трека уже есть "Артист - Название" (как в старых треках SoundCloud), ищем по очищенному названию
        const baseQuery = rawTitle.includes(' - ') ? rawTitle : `${rawArtist} ${rawTitle}`;
        const cleanAutoHealQuery = baseQuery
          .replace(/[✵⚜️ℳ|❤️🔥⚠️]/g, ' ')
          .replace(/BLATNOY OKRUG|DEMO|\.mp3/gi, ' ')
          .replace(/\[.*?\]|\(.*?\)/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        api.search(cleanAutoHealQuery || `${rawArtist} ${rawTitle}`).then((found) => {
          if (found.length > 0 && found[0].audioUrl && found[0].audioUrl !== currentTrack.audioUrl) {
            console.log('Auto-healed stream for:', currentTrack.title);
            usePlayerStore.getState().updateTrackAudioUrl(currentTrack.id, found[0].audioUrl);
            const audioEl = audioRef.current;
            if (audioEl) {
              isChangingTrackRef.current = true;
              currentTrack.audioUrl = found[0].audioUrl;
              audioEl.src = resolveStreamUrl(found[0].audioUrl, currentTrack);
              applyPlaybackRate(audioEl);
              audioEl.currentTime = 0;
              audioEl.play().catch(() => {});
              setTimeout(() => {
                isChangingTrackRef.current = false;
              }, 400);
            }
            return;
          }
          // Если альтернатива не найдена — переходим к следующему треку с безопасной задержкой
          setTimeout(() => {
            nextTrack();
          }, 350);
        }).catch(() => {
          setTimeout(() => {
            nextTrack();
          }, 350);
        });
        return;
      }

      if (queue.length > 1) {
        setTimeout(() => {
          nextTrack();
        }, 350);
      }
    };

    const handlePlay = () => {
      // При запуске воспроизведения (включая Lock Screen, Apple Watch и наушники)
      isExplicitUserPauseRef.current = false;
      wasInterruptedByCallRef.current = false;
      const { isPlaying, currentTrack: activeTrk } = usePlayerStore.getState();
      if (!isPlaying) {
        usePlayerStore.setState({ isPlaying: true });
      }
      syncMediaSessionNow();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      const dur =
        audio.duration && Number.isFinite(audio.duration) ? audio.duration : activeTrk?.duration || 180;
      updatePositionState(audio.currentTime || 0, dur);
    };

    const handlePause = () => {
      // Игнорируем кратковременную смену трека или окончание трека
      if (isChangingTrackRef.current || audio.ended) return;

      const { isPlaying } = usePlayerStore.getState();

      // Если пауза была вызвана осознанным действием пользователя (в интерфейсе, на Lock Screen, Apple Watch или гарнитуре)
      if (isExplicitUserPauseRef.current) {
        wasInterruptedByCallRef.current = false;
        if (isPlaying) {
          usePlayerStore.setState({ isPlaying: false });
        }
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
        return;
      }

      // КРИТИЧЕСКИ ВАЖНО ДЛЯ iPHONE (Lock Screen & Apple Watch):
      // При сворачивании приложения или блокировке экрана iOS WebKit может кратковременно прислать событие pause.
      // Пробуем мгновенно продолжить воспроизведение в фоне:
      // - Если пользователь просто свернул приложение / заблокировал экран: audio.play() УСПЕШНО продолжится, и панель на заблокированном экране и Apple Watch останется активной!
      // - Если это реальный входящий звонок (GSM / Telegram / FaceTime): iOS заблокирует AVAudioSession, audio.play() вернет отказ (catch), и плеер тихо встанет на паузу на время звонка!
      if (isPlaying) {
        setTimeout(() => {
          if (isExplicitUserPauseRef.current || isChangingTrackRef.current) return;
          const p = audio.play();
          if (p !== undefined) {
            p.then(() => {
              syncMediaSessionNow();
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
              }
            }).catch(() => {
              console.log('[useAudio] Playback interrupted by incoming call or OS audio lock. Pausing until return.');
              wasInterruptedByCallRef.current = true;
              usePlayerStore.setState({ isPlaying: false });
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
              }
            });
          }
        }, 60);
      }
    };

    const handleResumeFromInterruption = () => {
      if (!isMobileDevice()) {
        audioEngine.resume();
      }

      // Если трек играл и был прерван входящим звонком — возобновляем с того же места после завершения звонка
      if (wasInterruptedByCallRef.current) {
        console.log('[useAudio] Resuming playback after phone call interruption');
        wasInterruptedByCallRef.current = false;
        isExplicitUserPauseRef.current = false;
        usePlayerStore.setState({ isPlaying: true });
        if (audio.paused && !audio.ended) {
          const playPromise = audio.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) => console.log('[useAudio] Auto-resume after call error:', err));
          }
        }
        syncMediaSessionNow();
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }
        return;
      }

      // Стандартная синхронизация, если воспроизведение активно и не запаужено вручную
      const { isPlaying } = usePlayerStore.getState();
      if (isPlaying && audio.paused && !audio.ended && !isExplicitUserPauseRef.current) {
        audio.play().catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResumeFromInterruption();
      } else if (document.visibilityState === 'hidden') {
        // При сворачивании приложения на iPhone принудительно обновляем MediaSession для экрана блокировки и Apple Watch
        const { isPlaying, currentTrack: activeTrk } = usePlayerStore.getState();
        if (isPlaying && !isExplicitUserPauseRef.current) {
          syncMediaSessionNow();
          if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
          }
          const dur =
            audio.duration && Number.isFinite(audio.duration) ? audio.duration : activeTrk?.duration || 180;
          updatePositionState(audio.currentTime || 0, dur);
          if (audio.paused && !audio.ended) {
            audio.play().catch(() => {});
          }
        }
      }
    };

    const handleWindowFocus = () => {
      handleResumeFromInterruption();
    };

    const handleUserInteraction = () => {
      if (wasInterruptedByCallRef.current) {
        handleResumeFromInterruption();
      }
    };

    const handleCustomSeek = (e: Event) => {
      const customEvt = e as CustomEvent<{ time?: number }>;
      const targetTime = typeof customEvt.detail?.time === 'number' ? customEvt.detail.time : 0;
      if (audioRef.current) {
        try {
          audioRef.current.currentTime = targetTime;
          updatePositionState(targetTime, audioRef.current.duration || 0);
          if (usePlayerStore.getState().isPlaying && audioRef.current.paused) {
            audioRef.current.play().catch(() => {});
          }
        } catch {}
      }
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('playing', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pageshow', handleResumeFromInterruption);
    window.addEventListener('touchstart', handleUserInteraction, { passive: true });
    window.addEventListener('click', handleUserInteraction, { passive: true });
    window.addEventListener('muzone:seek', handleCustomSeek);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('playing', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pageshow', handleResumeFromInterruption);
      window.removeEventListener('touchstart', handleUserInteraction);
      window.removeEventListener('click', handleUserInteraction);
      window.removeEventListener('muzone:seek', handleCustomSeek);
      audio.pause();
      audio.src = '';
      if (audio.parentNode) {
        audio.parentNode.removeChild(audio);
      }
    };
  }, []);

  // Синхронизация источника трека с поддержкой офлайн-кэша и Web Audio API
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (currentTrackIdRef.current !== currentTrack.id) {
      currentTrackIdRef.current = currentTrack.id;

      const isOffline = usePlayerStore.getState().isOfflineSaved(currentTrack.id);
      const syncStreamUrl = resolveStreamUrl(currentTrack.audioUrl, currentTrack);
      const isDirectlyPlayableSync =
        !isOffline &&
        Boolean(syncStreamUrl) &&
        (syncStreamUrl.startsWith('http://') ||
          syncStreamUrl.startsWith('https://') ||
          syncStreamUrl.startsWith('/api/stream'));

      // КРИТИЧЕСКИ ВАЖНО ДЛЯ iPHONE (Lock Screen & Apple Watch):
      // Если ссылка на аудиопоток уже готова, запускаем audio.src и audio.play() СИНХРОННО в том же тике!
      // Это гарантирует регистрацию аппаратной сессии AVAudioSessionCategoryPlayback в iOS и появление пульта на заблокированном экране и Apple Watch.
      if (isDirectlyPlayableSync) {
        isChangingTrackRef.current = true;
        wasInterruptedByCallRef.current = false;
        isExplicitUserPauseRef.current = false;

        audio.src = syncStreamUrl;
        const currentRate = usePlayerStore.getState().playbackRate || 1.0;
        audio.playbackRate = currentRate;
        (audio as any).preservesPitch = currentRate === 1.0;
        (audio as any).mozPreservesPitch = currentRate === 1.0;
        (audio as any).webkitPreservesPitch = currentRate === 1.0;

        if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
          try {
            audio.currentTime = pendingSeekRef.current;
          } catch {}
          pendingSeekRef.current = null;
        } else {
          try {
            audio.currentTime = 0;
          } catch {}
        }

        if (usePlayerStore.getState().isPlaying) {
          const playPromise = audio.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) => console.log('Autoplay blocked or stream error:', err));
          }
          if (lastReportedPlayIdRef.current !== currentTrack.id) {
            lastReportedPlayIdRef.current = currentTrack.id;
            telemetry.trackPlay(currentTrack);
          }
        }

        setTimeout(() => {
          isChangingTrackRef.current = false;
        }, 500);
        return;
      }

      const prepareAndPlay = async () => {
        isChangingTrackRef.current = true;
        wasInterruptedByCallRef.current = false;
        isExplicitUserPauseRef.current = false;

        // Проверяем, есть ли трек в локальном офлайн-хранилище (IndexedDB)
        let finalStreamUrl = currentTrack.audioUrl;
        const isOffline = usePlayerStore.getState().isOfflineSaved(currentTrack.id);
        if (isOffline) {
          try {
            const offlineBlobUrl = await audioCache.getAudioBlobUrl(currentTrack.id);
            if (offlineBlobUrl) {
              finalStreamUrl = offlineBlobUrl;
            }
          } catch {}
        }

        // Подключаем Web Audio API эквалайзер только для локальных Blob-потоков (чтобы не блокировать прямые CDN-потоки zaycev.net по CORS)
        if (!isMobileDevice() && finalStreamUrl && finalStreamUrl.startsWith('blob:')) {
          audioEngine.init(audio);
        }

        // Разрешаем прямую ссылку на CDN Zaycev.net (https://dl.zaycev.net/...) если трек содержит хэш zaycev://
        if (finalStreamUrl && !finalStreamUrl.startsWith('blob:')) {
          const directCdnUrl = await resolveDirectStreamUrl(finalStreamUrl, currentTrack);
          if (directCdnUrl) {
            finalStreamUrl = directCdnUrl;
            if (directCdnUrl.startsWith('http') && directCdnUrl !== currentTrack.audioUrl) {
              currentTrack.audioUrl = directCdnUrl;
              usePlayerStore.getState().updateTrackAudioUrl(currentTrack.id, directCdnUrl);
            }
          }
        }

        // Авто-восстановление: если ссылка пустая, динамически находим рабочий стрим на лету!
        if (!finalStreamUrl || !finalStreamUrl.trim()) {
          try {
            const cleanQuery = `${currentTrack.artist || ''} ${currentTrack.title || ''}`
              .replace(/[\(–\-\[\{].*?[\)\]\}]/g, '')
              .replace(/[0-9]{4}|remix|slow|bass|speed|edit/gi, '')
              .replace(/\s+/g, ' ')
              .trim();
            const found = await api.search(cleanQuery || `${currentTrack.artist} ${currentTrack.title}`);
            if (found.length > 0 && found[0].audioUrl) {
              const healedDirect = await resolveDirectStreamUrl(found[0].audioUrl, found[0]);
              finalStreamUrl = healedDirect || found[0].audioUrl;
              currentTrack.audioUrl = finalStreamUrl;
              usePlayerStore.getState().updateTrackAudioUrl(currentTrack.id, finalStreamUrl);
            }
          } catch {}
        }

        if (!finalStreamUrl || !finalStreamUrl.trim()) {
          console.warn('Track has no playable audio URL, gracefully skipping:', currentTrack.title);
          isChangingTrackRef.current = false;
          setTimeout(() => {
            usePlayerStore.getState().nextTrack();
          }, 300);
          return;
        }

        audio.src = resolveStreamUrl(finalStreamUrl, currentTrack);
        const currentRate = usePlayerStore.getState().playbackRate || 1.0;
        audio.playbackRate = currentRate;
        (audio as any).preservesPitch = currentRate === 1.0;
        (audio as any).mozPreservesPitch = currentRate === 1.0;
        (audio as any).webkitPreservesPitch = currentRate === 1.0;
        if (!isMobileDevice()) {
          audio.load();
        }

        if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
          try {
            audio.currentTime = pendingSeekRef.current;
          } catch {}
          pendingSeekRef.current = null;
        } else {
          try {
            audio.currentTime = 0;
          } catch {}
        }

        const isCurrentlyPlaying = usePlayerStore.getState().isPlaying;
        if (isCurrentlyPlaying) {
          const playPromise = audio.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) => console.log('Autoplay blocked or stream error:', err));
          }
          if (lastReportedPlayIdRef.current !== currentTrack.id) {
            lastReportedPlayIdRef.current = currentTrack.id;
            telemetry.trackPlay(currentTrack);
          }
        }

        setTimeout(() => {
          isChangingTrackRef.current = false;
        }, 500);
      };

      prepareAndPlay();
    }
  }, [currentTrack]);

  // Синхронизация Play / Pause
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (isPlaying) {
      isExplicitUserPauseRef.current = false;
      wasInterruptedByCallRef.current = false;
      if (!isMobileDevice()) {
        audioEngine.resume();
      }
      if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
        try {
          audio.currentTime = pendingSeekRef.current;
        } catch {}
        pendingSeekRef.current = null;
      }
      if (audio.paused) {
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => console.log('Play error:', err));
        }
      }
      if (lastReportedPlayIdRef.current !== currentTrack.id) {
        lastReportedPlayIdRef.current = currentTrack.id;
        telemetry.trackPlay(currentTrack);
      } else {
        telemetry.sendHeartbeat();
      }
    } else {
      if (!wasInterruptedByCallRef.current) {
        isExplicitUserPauseRef.current = true;
      }
      if (!audio.paused) {
        audio.pause();
      }
      telemetry.sendHeartbeat();
    }
  }, [isPlaying]);

  // Синхронизация громкости
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Синхронизация скорости / тональности (Slowed 0.85x / 1.0x / Speed Up 1.15x)
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      const rate = playbackRate || 1.0;
      audio.playbackRate = rate;
      // При 0.85x и 1.15x отключаем сохранение высоты тона, чтобы получить настоящий виниловый эффект Slowed / Nightcore
      (audio as any).preservesPitch = rate === 1.0;
      (audio as any).mozPreservesPitch = rate === 1.0;
      (audio as any).webkitPreservesPitch = rate === 1.0;
    }
  }, [playbackRate]);

  // MediaSession API с поддержкой экрана блокировки iOS
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;

      // На iOS Safari обязательно нужен абсолютный URL для обложки в MediaMetadata (не data:image/svg+xml)
    const defaultLogoPath = `${(import.meta as any).env?.BASE_URL || './'}logo.png`;
    let artworkSrc = defaultLogoPath;
    if (currentTrack.coverUrl && !currentTrack.coverUrl.startsWith('data:')) {
      try {
        artworkSrc = new URL(currentTrack.coverUrl, window.location.href).href;
      } catch {
        artworkSrc = currentTrack.coverUrl;
      }
    } else {
      try {
        artworkSrc = new URL(defaultLogoPath, window.location.href).href;
      } catch {}
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title || 'MuzOne',
        artist: currentTrack.artist || 'Неизвестный исполнитель',
        album: currentTrack.album || 'MuzOne: Без цензуры',
        artwork: [
          { src: artworkSrc, sizes: '96x96', type: 'image/png' },
          { src: artworkSrc, sizes: '128x128', type: 'image/png' },
          { src: artworkSrc, sizes: '192x192', type: 'image/png' },
          { src: artworkSrc, sizes: '256x256', type: 'image/png' },
          { src: artworkSrc, sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch (e) {
      console.warn('MediaMetadata error:', e);
    }

    const setAction = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    };

    setAction('play', () => {
      wasInterruptedByCallRef.current = false;
      isExplicitUserPauseRef.current = false;
      usePlayerStore.setState({ isPlaying: true });
      audioRef.current?.play().catch(() => {});
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    });

    setAction('pause', () => {
      wasInterruptedByCallRef.current = false;
      isExplicitUserPauseRef.current = true;
      usePlayerStore.setState({ isPlaying: false });
      audioRef.current?.pause();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    });

    // Кнопки переключения треков на экране блокировки iOS / Android и гарнитуре
    setAction('previoustrack', () => {
      const audio = audioRef.current;
      if (audio && audio.currentTime > 3) {
        audio.currentTime = 0;
        setCurrentTime(0);
        if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession && audio.duration) {
          try {
            navigator.mediaSession.setPositionState({
              duration: Math.round(audio.duration),
              playbackRate: 1,
              position: 0,
            });
          } catch {}
        }
        return;
      }

      const { queue, currentIndex, currentTrack: activeTrk, prevTrack, isOfflineSaved, playbackRate: rate } =
        usePlayerStore.getState();
      if (queue.length === 0) return;
      const actualIndex = activeTrk
        ? queue.findIndex((t) => t && String(t.id) === String(activeTrk.id))
        : currentIndex;
      const baseIndex = actualIndex !== -1 ? actualIndex : currentIndex;
      let prevIndex = baseIndex - 1;
      if (prevIndex < 0) {
        prevIndex = queue.length - 1;
      }
      const prevTrk = queue[prevIndex];
      if (prevTrk && audio && !isOfflineSaved(prevTrk.id)) {
        isChangingTrackRef.current = true;
        currentTrackIdRef.current = prevTrk.id;
        audio.src = resolveStreamUrl(prevTrk.audioUrl, prevTrk);
        const r = rate || 1.0;
        audio.playbackRate = r;
        (audio as any).preservesPitch = r === 1.0;
        (audio as any).mozPreservesPitch = r === 1.0;
        (audio as any).webkitPreservesPitch = r === 1.0;
        audio.currentTime = 0;
        const p = audio.play();
        if (p) p.catch(() => {});
        prevTrack();
        if (lastReportedPlayIdRef.current !== prevTrk.id) {
          lastReportedPlayIdRef.current = prevTrk.id;
          telemetry.trackPlay(prevTrk);
        }
        setTimeout(() => {
          isChangingTrackRef.current = false;
        }, 500);
      } else {
        prevTrack();
      }
    });

    setAction('nexttrack', () => {
      const {
        queue,
        currentIndex,
        currentTrack: activeTrk,
        repeatMode,
        isWaveActive,
        nextTrack,
        isOfflineSaved,
        playbackRate: rate,
      } = usePlayerStore.getState();
      if (queue.length === 0) return;
      const actualIndex = activeTrk
        ? queue.findIndex((t) => t && String(t.id) === String(activeTrk.id))
        : currentIndex;
      const baseIndex = actualIndex !== -1 ? actualIndex : currentIndex;
      let nextIndex = baseIndex + 1;
      if (nextIndex >= queue.length) {
        if (isWaveActive) {
          nextTrack();
          return;
        }
        if (repeatMode === 'all') {
          nextIndex = 0;
        } else {
          return;
        }
      }
      const nextTrk = queue[nextIndex];
      const audio = audioRef.current;
      if (nextTrk && audio && !isOfflineSaved(nextTrk.id)) {
        isChangingTrackRef.current = true;
        currentTrackIdRef.current = nextTrk.id;
        audio.src = resolveStreamUrl(nextTrk.audioUrl, nextTrk);
        const r = rate || 1.0;
        audio.playbackRate = r;
        (audio as any).preservesPitch = r === 1.0;
        (audio as any).mozPreservesPitch = r === 1.0;
        (audio as any).webkitPreservesPitch = r === 1.0;
        audio.currentTime = 0;
        const p = audio.play();
        if (p) p.catch(() => {});
        nextTrack();
        if (lastReportedPlayIdRef.current !== nextTrk.id) {
          lastReportedPlayIdRef.current = nextTrk.id;
          telemetry.trackPlay(nextTrk);
        }
        setTimeout(() => {
          isChangingTrackRef.current = false;
        }, 500);
      } else {
        nextTrack();
      }
    });

    // Scrubber перемотки на экране блокировки
    setAction('seekto', (details) => {
      if (details.seekTime !== undefined && audioRef.current) {
        audioRef.current.currentTime = details.seekTime;
        setCurrentTime(details.seekTime);
        if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession && audioRef.current.duration) {
          try {
            navigator.mediaSession.setPositionState({
              duration: Math.round(audioRef.current.duration),
              playbackRate: 1,
              position: Math.round(details.seekTime),
            });
          } catch {}
        }
      }
    });

    // КРИТИЧЕСКИ ВАЖНО ДЛЯ IOS:
    // На iOS Safari/WebKit регистрация 'seekbackward' или 'seekforward' заменяет кнопки переключения треков
    // на экране блокировки (⏮ и ⏭) на кнопки подкастов (перемотка на 15 сек)!
    // Установка их в null возвращает стандартные музыкальные кнопки переключения треков ⏮ и ⏭!
    setAction('seekbackward', null);
    setAction('seekforward', null);
  }, [currentTrack, togglePlay, prevTrack, nextTrack]);

  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }
  }, [isPlaying]);

  // Telegram Jam синхронизация в реальном времени
  useEffect(() => {
    if (!jamRoomId) return;

    const interval = setInterval(async () => {
      const audio = audioRef.current;
      if (!audio) return;

      if (isJamHost) {
        const { currentTrack, isPlaying } = usePlayerStore.getState();
        if (currentTrack) {
          updateJamRoom(currentTrack, isPlaying, audio.currentTime);
        }
      } else {
        try {
          const res = await apiFetch(`/api/shared-favs?action=jam_get&roomId=${encodeURIComponent(jamRoomId)}`);
          if (res.ok) {
            const data = await res.json();
            if (data.ok && data.room) {
              const room = data.room;
              const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayerStore.getState();

              if (room.track && (!currentTrack || room.track.id !== currentTrack.id)) {
                playTrack(room.track);
              }
              if (typeof room.currentTime === 'number' && Math.abs(audio.currentTime - room.currentTime) > 2.5) {
                audio.currentTime = room.currentTime;
              }
              if (typeof room.isPlaying === 'boolean' && room.isPlaying !== isPlaying) {
                togglePlay();
              }
            }
          }
        } catch {}
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [jamRoomId, isJamHost]);

  // Ручная перемотка из UI
  const seekTo = (seconds: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
      setCurrentTime(seconds);
    }
  };

  return {
    seekTo,
  };
};
