import React, { useState, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useTelegram } from './hooks/useTelegram';
import { useAudio } from './hooks/useAudio';
import { BottomNav, TabType } from './components/layout/BottomNav';
import { MiniPlayer } from './components/player/MiniPlayer';
import { FullScreenPlayer } from './components/player/FullScreenPlayer';
import { FeedView } from './views/FeedView';
import { SearchView } from './views/SearchView';
import { LibraryView } from './views/LibraryView';
import { AdminView } from './views/AdminView';
import { usePlayerStore, syncFavoritesWithCloud } from './store/usePlayerStore';
import { api, apiFetch } from './services/api';
import { telemetry, ADMIN_TELEGRAM_ID } from './services/telemetry';
import { FriendProfileModal, SharedProfile } from './components/library/FriendProfileModal';
import { PinLoginModal } from './components/auth/PinLoginModal';
import { ArtistProfileModal } from './components/artist/ArtistProfileModal';
import { EqualizerModal } from './components/player/EqualizerModal';
import { JamModal } from './components/jam/JamModal';

export const App: React.FC = () => {
  const { user, haptic } = useTelegram();
  const { seekTo } = useAudio();
  const [currentTab, setCurrentTab] = useState<TabType>('feed');
  const [friendModalProfile, setFriendModalProfile] = useState<SharedProfile | null>(null);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const isAdmin = Number(user?.id) === ADMIN_TELEGRAM_ID || telemetry.isAdmin();

  const {
    selectedArtistName,
    closeArtistProfile,
    isEqualizerOpen,
    setEqualizerOpen,
    isJamOpen,
    setJamOpen,
    jamRoomId,
    isJamHost,
    jamParticipants,
    currentTrack,
    startJamSession,
    leaveJamSession,
    loadOfflineTracks,
  } = usePlayerStore();

  // Отправка онлайн-пульса (heartbeat) каждые 25 секунд и загрузка офлайн треков
  useEffect(() => {
    loadOfflineTracks();
    telemetry.sendHeartbeat();
    const interval = setInterval(() => {
      telemetry.sendHeartbeat();
    }, 25000);
    return () => clearInterval(interval);
  }, []);

  // Инициализация локальной коллекции и обработка параметров запуска
  useEffect(() => {
    try {
      usePlayerStore.getState().reloadUserCollection();

      // Автоматически синхронизируем избранное с облаком Yandex Cloud при запуске
      setTimeout(() => {
        syncFavoritesWithCloud();
      }, 250);

      const urlParams = new URLSearchParams(window.location.search);

      // Проверяем, передан ли PIN-код синхронизации в URL
      const codeParam = urlParams.get('code');
      if (codeParam && codeParam.length === 4) {
        apiFetch(`/api/auth-code?code=${encodeURIComponent(codeParam)}`)
          .then((r) => r.json())
          .then((data) => {
            if (data.ok && data.user) {
              localStorage.setItem('muzone_tg_user_cache_v1', JSON.stringify(data.user));
              localStorage.setItem(`muzone_favs_${data.user.id}`, JSON.stringify(data.tracks || []));
              localStorage.setItem(`muzone_playlists_${data.user.id}`, JSON.stringify(data.playlists || []));
              localStorage.setItem(`muzone_dislikes_${data.user.id}`, JSON.stringify(data.dislikedTracks || []));
              localStorage.setItem('vk_favorites', JSON.stringify(data.tracks || []));
              if (data.friends && Array.isArray(data.friends) && data.friends.length > 0) {
                localStorage.setItem('muzone_saved_friends_v1', JSON.stringify(data.friends));
              }
              usePlayerStore.getState().reloadUserCollection();
              try {
                window.history.replaceState({}, '', window.location.pathname);
              } catch {}
            }
          })
          .catch(() => {});
      }

      const startParam = urlParams.get('startapp') || urlParams.get('start') || urlParams.get('track');

      if (startParam === 'admin') {
        setCurrentTab('admin');
        return;
      }

      if (startParam === 'transfer' || startParam === 'code') {
        setCurrentTab('library');
        return;
      }

      if (startParam) {
        if (startParam.startsWith('jam_')) {
          const roomId = startParam.slice(4);
          const currentUser = user || {
            id: Date.now(),
            first_name: 'Слушатель',
          };
          usePlayerStore.getState().joinJamSession(roomId, currentUser);
          usePlayerStore.getState().setJamOpen(true);
          return;
        }

        if (startParam.startsWith('user_') || startParam.startsWith('u_')) {
          const friendKey = startParam.startsWith('user_') ? startParam.slice(5) : startParam.slice(2);
          apiFetch(`/api/shared-favs?q=${encodeURIComponent(friendKey)}`)
            .then((r) => r.json())
            .then((data) => {
              if (data.ok && data.profile) {
                // Сохраняем в список сохраненных друзей
                try {
                  const saved = JSON.parse(localStorage.getItem('muzone_saved_friends_v1') || '[]');
                  const filtered = saved.filter((f: any) => f.userId !== data.profile.userId);
                  localStorage.setItem(
                    'muzone_saved_friends_v1',
                    JSON.stringify([data.profile, ...filtered])
                  );
                } catch {}
                setFriendModalProfile(data.profile);
              }
            })
            .catch(() => {});
          return;
        }

        let query = startParam;
        if (query.startsWith('q_')) {
          query = decodeURIComponent(query.slice(2));
        }
        api.search(query).then((tracks) => {
          if (tracks.length > 0) {
            usePlayerStore.getState().playTrack(tracks[0], tracks);
            usePlayerStore.getState().setFullScreenOpen(true);
          }
        });
      }
    } catch (e) {
      console.warn('Deeplink error:', e);
    }
  }, []);

  // Автоматическая синхронизация при переключении разделов
  useEffect(() => {
    syncFavoritesWithCloud();
  }, [currentTab]);

  // Автоматическая фоновая синхронизация избранного при возврате в приложение и периодически
  useEffect(() => {
    const handleSyncOnFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncFavoritesWithCloud();
      }
    };
    window.addEventListener('focus', handleSyncOnFocus);
    document.addEventListener('visibilitychange', handleSyncOnFocus);
    // Проверка каждые 10 секунд
    const syncInterval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncFavoritesWithCloud();
      }
    }, 10000);
    return () => {
      window.removeEventListener('focus', handleSyncOnFocus);
      document.removeEventListener('visibilitychange', handleSyncOnFocus);
      clearInterval(syncInterval);
    };
  }, []);

  return (
    <div
      className="w-full h-full bg-[#09090b] text-white flex flex-col font-sans select-none overflow-hidden overscroll-none relative"
      style={{ height: 'var(--app-viewport-height, 100%)' }}
    >
      {/* Dynamic Ambient Glow from current playing track */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
        {currentTrack?.coverUrl ? (
          <div
            className="absolute -top-24 -left-24 w-[380px] h-[380px] rounded-full blur-[110px] opacity-25 transition-all duration-1000 scale-125"
            style={{
              backgroundImage: `url(${currentTrack.coverUrl})`,
              backgroundSize: 'cover',
            }}
          />
        ) : (
          <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-cyan-500/15 blur-[120px]" />
        )}
        <div className="absolute top-1/3 -right-24 w-72 h-72 rounded-full bg-indigo-600/15 blur-[130px] pointer-events-none" />
        <div className="absolute bottom-16 left-1/4 w-72 h-72 rounded-full bg-cyan-600/10 blur-[130px] pointer-events-none" />
      </div>

      {/* Top App Header with iPhone Notch & Dynamic Island Safe Area */}
      <header
        className="flex-shrink-0 z-20 bg-[#09090b]/75 backdrop-blur-2xl px-4 pb-3 border-b border-white/[0.06] flex items-center justify-between select-none shadow-sm"
        style={{
          paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 16px) + 8px)',
          paddingLeft: 'max(env(safe-area-inset-left, 0px), 16px)',
          paddingRight: 'max(env(safe-area-inset-right, 0px), 16px)',
        }}
      >
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9 rounded-full overflow-hidden flex items-center justify-center shadow-[0_0_16px_rgba(0,229,255,0.28)] bg-[#050711] flex-shrink-0">
            <img src={`${(import.meta as any).env?.BASE_URL || './'}logo-header.png`} alt="MuzOne" className="w-full h-full object-cover rounded-full" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black text-[17px] tracking-tight bg-gradient-to-r from-white via-white to-white/70 bg-clip-text text-transparent block leading-none">
                MuzOne
              </span>
              <span className="text-[9px] bg-white/[0.08] text-cyan-300 border border-cyan-400/30 px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest leading-none shadow-sm">
                Hi-Fi
              </span>
            </div>
            <span className="text-[10px] text-white/40 font-medium tracking-wide">
              {user?.first_name && user.first_name.trim() && user.first_name !== 'ᅠ' && user.first_name !== 'Слушатель'
                ? `С возвращением, ${user.first_name}`
                : user?.id
                ? `Аккаунт синхронизирован`
                : 'Студийный стриминг'}
            </span>
          </div>
        </div>

        {/* Telegram User Indicator & Admin Quick Button */}
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={() => {
                haptic.selection();
                setCurrentTab(currentTab === 'admin' ? 'feed' : 'admin');
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 ${
                currentTab === 'admin'
                  ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-black shadow-lg shadow-cyan-500/25'
                  : 'bg-white/[0.06] text-purple-300 border border-purple-500/30 hover:bg-white/[0.1]'
              }`}
              title="Панель администратора"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Админ</span>
            </button>
          )}

          <button
            onClick={() => {
              haptic.selection();
              setIsPinModalOpen(true);
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 active:scale-95 transition-all cursor-pointer shadow-sm backdrop-blur-xl"
            title="Профиль и синхронизация устройств"
          >
            <span className={`w-2 h-2 rounded-full ${user?.id ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]'} animate-pulse`} />
            <span className="text-xs text-white/80 font-semibold tracking-tight">
              {user?.id
                ? (user.first_name && user.first_name.trim() && user.first_name !== 'ᅠ' && user.first_name !== 'Слушатель'
                    ? user.first_name
                    : user.username
                    ? `@${user.username}`
                    : 'Профиль')
                : 'Войти'}
            </span>
          </button>
        </div>
      </header>

      {/* Main View Area with native kinetic touch scrolling & overscroll containment */}
      <main
        className="flex-1 min-h-0 px-4 pt-3 pb-3 overflow-y-auto overscroll-contain select-none native-scroll"
        style={{
          WebkitOverflowScrolling: 'touch',
          overscrollBehaviorY: 'contain',
          paddingLeft: 'max(env(safe-area-inset-left, 0px), 16px)',
          paddingRight: 'max(env(safe-area-inset-right, 0px), 16px)',
        }}
      >
        {currentTab === 'feed' && <FeedView />}
        {currentTab === 'search' && <SearchView />}
        {currentTab === 'library' && <LibraryView />}
        {currentTab === 'admin' && isAdmin && <AdminView />}
      </main>

      {/* Bottom Docked Bar: MiniPlayer + BottomNav stacked cleanly at the bottom */}
      <footer className="flex-shrink-0 z-30 w-full bg-[#09090b]/95 backdrop-blur-3xl border-t border-white/[0.08] shadow-[0_-10px_30px_rgba(0,0,0,0.5)]">
        <MiniPlayer />
        <BottomNav currentTab={currentTab} onTabChange={setCurrentTab} />
      </footer>

      {/* Fullscreen Player Modal */}
      <FullScreenPlayer onSeek={seekTo} />

      {/* Artist Profile Modal */}
      <ArtistProfileModal
        artistName={selectedArtistName}
        onClose={closeArtistProfile}
      />

      {/* Web Audio Equalizer & Bass Boost */}
      <EqualizerModal
        isOpen={isEqualizerOpen}
        onClose={() => setEqualizerOpen(false)}
      />

      {/* Telegram Jam (Listen Together) */}
      <JamModal
        isOpen={isJamOpen}
        onClose={() => setJamOpen(false)}
        roomId={jamRoomId}
        isHost={isJamHost}
        participants={jamParticipants}
        currentTrack={currentTrack}
        onStartJam={() => startJamSession(user)}
        onLeaveJam={leaveJamSession}
      />

      {/* Friend Profile Modal from deeplink */}
      <FriendProfileModal
        profile={friendModalProfile}
        onClose={() => setFriendModalProfile(null)}
      />

      {/* Pin Login Modal */}
      <PinLoginModal
        isOpen={isPinModalOpen}
        onClose={() => setIsPinModalOpen(false)}
        onSuccess={() => setIsPinModalOpen(false)}
      />
    </div>
  );
};

export default App;

