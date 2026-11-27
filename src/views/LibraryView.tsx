import React, { useState, useEffect } from 'react';
import { TrackItem } from '../components/player/TrackItem';
import {
  Heart,
  FolderHeart,
  Music,
  ThumbsDown,
  RotateCcw,
  Plus,
  Play,
  Trash2,
  ArrowLeft,
  Share2,
  Users,
  KeyRound,
  X,
  Edit3,
  Download,
  HardDrive,
  RefreshCw,
  Search,
  History,
  Shuffle,
  Check,
  Loader2,
} from 'lucide-react';
import { useTelegram } from '../hooks/useTelegram';
import { usePlayerStore, CustomPlaylist, syncFavoritesWithCloud } from '../store/usePlayerStore';
import { extractUserTopArtists } from '../services/recommendations';
import { audioCache } from '../services/audioCache';
import { apiFetch } from '../services/api';
import { FriendProfileModal, SharedProfile } from '../components/library/FriendProfileModal';
import { PinLoginModal } from '../components/auth/PinLoginModal';
import { EditProfileModal } from '../components/library/EditProfileModal';
import { FriendsManager } from '../components/library/FriendsManager';

const SAVED_FRIENDS_KEY = 'muzone_saved_friends_v1';

export const LibraryView: React.FC = () => {
  const [subTab, setSubTab] = useState<'tracks' | 'offline' | 'history' | 'friends' | 'playlists' | 'hidden'>('tracks');
  const [favSearchQuery, setFavSearchQuery] = useState('');
  const [selectedFavArtist, setSelectedFavArtist] = useState<string | null>(null);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [activePlaylist, setActivePlaylist] = useState<CustomPlaylist | null>(null);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [showCreateInput, setShowCreateInput] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [isEditProfileModalOpen, setIsEditProfileModalOpen] = useState(false);
  const [transferModalCode, setTransferModalCode] = useState<string | null>(null);
  const [isSyncingToIphone, setIsSyncingToIphone] = useState(false);
  const [isRefreshingCloud, setIsRefreshingCloud] = useState(false);
  const [offlineSizeMB, setOfflineSizeMB] = useState(0);
  const isInsideTelegram = !!((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id);

  const { user, haptic, showBackButton, hideBackButton } = useTelegram();
  const [currentUser, setCurrentUser] = useState(user);

  useEffect(() => {
    setCurrentUser(user);
  }, [user]);

  useEffect(() => {
    syncFavoritesWithCloud();
  }, [subTab]);

  const {
    favoriteTracks,
    offlineTracks,
    loadOfflineTracks,
    saveTrackOffline,
    isOfflineSaved,
    historyTracks,
    clearHistory,
    dislikedTracks,
    undislikeTrack,
    customPlaylists,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    playTrack,
  } = usePlayerStore();

  // Топ артистов из Избранного для быстрых чипсов-фильтров
  const topFavArtists = React.useMemo(() => {
    return extractUserTopArtists(favoriteTracks).slice(0, 10);
  }, [favoriteTracks]);

  // Отфильтрованные треки Избранного по поиску и выбранному артисту
  const filteredFavorites = React.useMemo(() => {
    return favoriteTracks.filter((t) => {
      if (!t) return false;
      if (selectedFavArtist) {
        const hay = `${t.artist || ''} ${t.title || ''}`.toLowerCase();
        if (!hay.includes(selectedFavArtist.toLowerCase())) return false;
      }
      if (favSearchQuery.trim()) {
        const q = favSearchQuery.trim().toLowerCase();
        const hay = `${t.artist || ''} ${t.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [favoriteTracks, selectedFavArtist, favSearchQuery]);

  // Пакетное скачивание всего Избранного в офлайн память устройства
  const handleDownloadAllFavoritesOffline = async () => {
    if (isBatchDownloading || favoriteTracks.length === 0) return;
    haptic.medium();
    const toDownload = favoriteTracks.filter((t) => t && t.id && t.audioUrl && !isOfflineSaved(t.id));
    if (toDownload.length === 0) {
      showToast('✓ Все ваши треки уже сохранены офлайн!');
      return;
    }
    setIsBatchDownloading(true);
    setBatchProgress({ done: 0, total: toDownload.length });
    let savedCount = 0;
    for (let i = 0; i < toDownload.length; i++) {
      const ok = await saveTrackOffline(toDownload[i]);
      if (ok) savedCount++;
      setBatchProgress({ done: i + 1, total: toDownload.length });
    }
    setIsBatchDownloading(false);
    const size = await audioCache.getTotalSizeMB();
    setOfflineSizeMB(size);
    showToast(`✓ Сохранено офлайн: ${savedCount} треков!`);
  };

  useEffect(() => {
    loadOfflineTracks();
    audioCache.getTotalSizeMB().then((size) => setOfflineSizeMB(size));
  }, [offlineTracks.length]);

  const [savedFriends, setSavedFriends] = useState<SharedProfile[]>(() => {
    try {
      const data = localStorage.getItem(SAVED_FRIENDS_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  });
  const [selectedFriendProfile, setSelectedFriendProfile] = useState<SharedProfile | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleSyncToIphone = async () => {
    haptic.medium();
    const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user || currentUser || user;
    if (!tgUser?.id) {
      setIsPinModalOpen(true);
      return;
    }
    setIsSyncingToIphone(true);
    try {
      showToast('Выгрузка треков и друзей в облако...');
      await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: tgUser,
          tracks: favoriteTracks,
          playlists: customPlaylists,
          friends: savedFriends,
        }),
      });

      const res = await apiFetch('/api/auth-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: tgUser,
          tracks: favoriteTracks,
          playlists: customPlaylists,
          friends: savedFriends,
        }),
      });
      const data = await res.json();
      if (data.ok && data.code) {
        setTransferModalCode(data.code);
      } else {
        showToast('Код можно запросить в боте: /code');
      }
    } catch {
      showToast('Ошибка связи с сервером');
    } finally {
      setIsSyncingToIphone(false);
    }
  };

  const handleShareFavorites = () => {
    haptic.medium();
    const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user || currentUser || user;
    const uid = tgUser?.id;
    if (!uid) {
      showToast('Не удалось определить ваш Telegram ID');
      return;
    }

    // Синхронизируем текущее состояние на сервер (треки + друзья)
    apiFetch('/api/shared-favs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: tgUser,
        tracks: favoriteTracks.slice(0, 100),
        playlists: customPlaylists,
        friends: savedFriends,
      }),
    }).catch(() => {});

    const botLink = tgUser.username
      ? `https://t.me/Vk_muza_bot?start=u_${tgUser.username.replace(/^@/, '')}`
      : `https://t.me/Vk_muza_bot?start=user_${uid}`;
    const name = tgUser.first_name || 'моя';
    const shareText = `🔥 Слушай любимую музыку [${name}] в MuzOne (музыка без цензуры)!\nЗапусти в 1 клик:\n${botLink}`;
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(botLink)}&text=${encodeURIComponent(`🔥 Слушай мою коллекцию любимой музыки в MuzOne:`)}`;

    try {
      if ((window as any).Telegram?.WebApp?.openTelegramLink) {
        (window as any).Telegram.WebApp.openTelegramLink(tgShareUrl);
      } else if (navigator.share) {
        navigator.share({ title: `Музыка ${name}`, text: shareText, url: botLink }).catch(() => {});
      } else {
        window.open(tgShareUrl, '_blank');
      }
    } catch {}

    try {
      navigator.clipboard.writeText(botLink);
      showToast('Ссылка на вашу музыку скопирована!');
    } catch {
      showToast('Ссылка сформирована!');
    }
  };

  React.useEffect(() => {
    if (activePlaylist) {
      try {
        window.history.pushState({ muzone_library: 'playlist' }, '');
      } catch {}

      const handleBack = () => setActivePlaylist(null);
      const handlePop = () => setActivePlaylist(null);

      showBackButton(handleBack);
      window.addEventListener('popstate', handlePop);

      return () => {
        hideBackButton(handleBack);
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [activePlaylist]);

  const getTrackWord = (n: number) => {
    if (n % 10 === 1 && n % 100 !== 11) return 'аудиозапись';
    if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return 'аудиозаписи';
    return 'аудиозаписей';
  };

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim()) return;
    haptic.medium();
    createPlaylist(newPlaylistTitle.trim());
    setNewPlaylistTitle('');
    setShowCreateInput(false);
  };

  const handlePlayPlaylist = (pl: CustomPlaylist) => {
    if (pl.tracks.length > 0) {
      haptic.medium();
      playTrack(pl.tracks[0], pl.tracks);
    }
  };

  const handleDeletePlaylist = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    deletePlaylist(id);
    if (activePlaylist?.id === id) {
      setActivePlaylist(null);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* User Header Profile Card */}
      <div className="relative overflow-hidden p-4 bg-gradient-to-br from-white/[0.05] via-white/[0.02] to-transparent rounded-3xl border border-white/[0.09] backdrop-blur-2xl shadow-[0_16px_36px_rgba(0,0,0,0.6)]">
        {/* Glow backdrop inside profile */}
        <div className="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-cyan-500/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="relative w-12 h-12 rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex-shrink-0 flex items-center justify-center p-0.5 shadow-md"
              style={{ width: '48px', height: '48px', minWidth: '48px', maxWidth: '48px', minHeight: '48px', maxHeight: '48px' }}
            >
              <img
                src={currentUser?.photo_url || user?.photo_url || `${(import.meta as any).env?.BASE_URL || './'}logo.png`}
                alt="Avatar"
                className="w-full h-full object-cover rounded-xl"
                style={{ width: '100%', height: '100%', maxWidth: '46px', maxHeight: '46px' }}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-extrabold text-white text-base leading-tight truncate tracking-tight">
                  {currentUser ? `${currentUser.first_name} ${currentUser.last_name || ''}` : (user ? `${user.first_name} ${user.last_name || ''}` : 'Моя коллекция')}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    setIsEditProfileModalOpen(true);
                  }}
                  className="p-1 text-white/40 hover:text-cyan-400 rounded-lg active:scale-90 transition-all flex-shrink-0"
                  title="Редактировать имя и юзернейм"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <span className="text-[9px] bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 px-1.5 py-0.2 rounded-full font-bold uppercase tracking-wider flex-shrink-0">
                  Hi-Fi
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-white/45 truncate mt-0.5">
                {(currentUser?.username || user?.username) ? (
                  <span className="text-cyan-400 font-semibold font-mono">
                    @{String(currentUser?.username || user?.username).replace(/^@/, '')}
                  </span>
                ) : (
                  <span className="text-white/45 font-mono font-medium">
                    @{currentUser?.id || user?.id ? `id${currentUser?.id || user?.id}` : 'гость'}
                  </span>
                )}
                <span className="text-white/20">•</span>
                <span className="font-mono text-[11px] text-white/35">
                  ID: {currentUser?.id || user?.id || '—'}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-[11px] text-white/40 truncate font-medium">
                  {favoriteTracks.length} {getTrackWord(favoriteTracks.length)} • MuzOne Cloud
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    haptic.light();
                    setIsRefreshingCloud(true);
                    const count = await syncFavoritesWithCloud();
                    setIsRefreshingCloud(false);
                    showToast(`Синхронизировано: ${count || favoriteTracks.length} треков`);
                  }}
                  className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 px-2 py-0.5 rounded-full transition-all active:scale-95"
                  title="Синхронизировать с облаком прямо сейчас"
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${isRefreshingCloud ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingCloud ? 'Синхронизация...' : 'Обновить'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {isInsideTelegram ? (
              <button
                onClick={handleSyncToIphone}
                disabled={isSyncingToIphone}
                className="flex items-center gap-1 bg-white/[0.05] hover:bg-white/[0.1] text-cyan-300 border border-cyan-500/30 px-3 py-1.5 rounded-2xl text-xs font-bold transition-all active:scale-95 shadow-sm"
                title="Перенести мою музыку на iPhone"
              >
                <span>{isSyncingToIphone ? '...' : '📲 На iPhone'}</span>
              </button>
            ) : (
              <button
                onClick={() => setIsPinModalOpen(true)}
                className="flex items-center gap-1 bg-white/[0.05] hover:bg-white/[0.1] text-cyan-300 border border-white/10 px-3 py-1.5 rounded-2xl text-xs font-bold transition-all active:scale-95 shadow-sm"
                title="Войти по коду из Telegram"
              >
                <span>Вход по коду</span>
              </button>
            )}

            {/* Share Favorites with Friend button */}
            <button
              onClick={handleShareFavorites}
              className="flex items-center gap-1.5 bg-white/[0.05] hover:bg-white/[0.1] text-white/80 hover:text-white border border-white/10 px-3 py-1.5 rounded-2xl text-xs font-bold transition-all active:scale-95 shadow-sm"
              title="Скинуть другу мою музыку"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Поделиться</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-4 px-4">
        <button
          onClick={() => {
            setSubTab('tracks');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'tracks'
              ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-black shadow-md shadow-cyan-500/20'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <Heart className="w-3.5 h-3.5" />
          <span>Мои треки</span>
        </button>
        <button
          onClick={() => {
            setSubTab('offline');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'offline'
              ? 'bg-gradient-to-r from-emerald-400 to-teal-500 text-black shadow-md shadow-emerald-500/25'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Офлайн ({offlineTracks.length})</span>
        </button>
        <button
          onClick={() => {
            setSubTab('history');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'history'
              ? 'bg-gradient-to-r from-purple-400 to-indigo-500 text-black shadow-md shadow-purple-500/25'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>История ({historyTracks.length})</span>
        </button>
        <button
          onClick={() => {
            setSubTab('friends');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'friends'
              ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-black shadow-md shadow-cyan-500/20'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Друзья ({savedFriends.length})</span>
        </button>
        <button
          onClick={() => {
            setSubTab('playlists');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'playlists'
              ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-black shadow-md shadow-cyan-500/20'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <FolderHeart className="w-3.5 h-3.5" />
          <span>Плейлисты ({customPlaylists.length})</span>
        </button>
        <button
          onClick={() => {
            setSubTab('hidden');
            setActivePlaylist(null);
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
            subTab === 'hidden'
              ? 'bg-rose-500 text-white shadow-md shadow-rose-500/25'
              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07] hover:bg-white/[0.08]'
          }`}
        >
          <ThumbsDown className="w-3.5 h-3.5" />
          <span>Скрытые ({dislikedTracks.length})</span>
        </button>
      </div>

      {/* Content: 1. Tracks */}
      {subTab === 'tracks' && (
        <div className="space-y-3">
          {favoriteTracks.length > 0 ? (
            <>
              {/* Search & Batch Actions Toolbar inside Favorites */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={favSearchQuery}
                      onChange={(e) => setFavSearchQuery(e.target.value)}
                      placeholder="Поиск по моим лайкам и артистам..."
                      className="w-full bg-white/[0.04] focus:bg-white/[0.07] text-white placeholder-white/35 text-xs rounded-2xl pl-9 pr-8 py-2.5 outline-none border border-white/[0.08] focus:border-cyan-400/50 transition-all"
                    />
                    {(favSearchQuery || selectedFavArtist) && (
                      <button
                        onClick={() => {
                          setFavSearchQuery('');
                          setSelectedFavArtist(null);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                        title="Сбросить фильтр"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Shuffle Filtered Favorites */}
                  <button
                    onClick={() => {
                      if (filteredFavorites.length > 0) {
                        haptic.medium();
                        const shuffled = [...filteredFavorites].sort(() => Math.random() - 0.5);
                        playTrack(shuffled[0], shuffled);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-white/85 active:scale-95 transition-all flex-shrink-0"
                    title="Перемешать"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden sm:inline">Микс</span>
                  </button>

                  {/* 1-Click Batch Offline Download */}
                  <button
                    onClick={handleDownloadAllFavoritesOffline}
                    disabled={isBatchDownloading}
                    className={`flex items-center gap-1.5 px-3 py-2.5 rounded-2xl border text-xs font-bold active:scale-95 transition-all flex-shrink-0 ${
                      favoriteTracks.every((t) => isOfflineSaved(t.id))
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-gradient-to-r from-emerald-500/20 to-teal-500/20 hover:from-emerald-500/30 hover:to-teal-500/30 border-emerald-500/35 text-emerald-300'
                    }`}
                    title="Скачать все лайкнутые треки в память устройства для прослушивания без интернета"
                  >
                    {isBatchDownloading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                        <span>{batchProgress.done}/{batchProgress.total}</span>
                      </>
                    ) : favoriteTracks.every((t) => isOfflineSaved(t.id)) ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Всё офлайн</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Скачать всё</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Progress Bar during Batch Offline Download */}
                {isBatchDownloading && batchProgress.total > 0 && (
                  <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-2xl p-2.5 space-y-1.5">
                    <div className="flex justify-between text-[11px] font-semibold text-emerald-300">
                      <span>Сохранение коллекции в память телефона...</span>
                      <span>{batchProgress.done} из {batchProgress.total}</span>
                    </div>
                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all duration-300"
                        style={{ width: `${Math.round((batchProgress.done / batchProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Quick Artist Filter Chips */}
                {topFavArtists.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
                    <button
                      onClick={() => {
                        haptic.selection();
                        setSelectedFavArtist(null);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
                        selectedFavArtist === null
                          ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/50'
                          : 'bg-white/[0.04] text-white/55 hover:text-white border border-white/[0.07]'
                      }`}
                    >
                      Все ({favoriteTracks.length})
                    </button>
                    {topFavArtists.map((item) => {
                      const isSel = selectedFavArtist === item.artist;
                      return (
                        <button
                          key={item.artist}
                          onClick={() => {
                            haptic.selection();
                            setSelectedFavArtist(isSel ? null : item.artist);
                          }}
                          className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all active:scale-95 flex-shrink-0 ${
                            isSel
                              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/50 shadow-sm'
                              : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.07]'
                          }`}
                        >
                          {item.artist} ({item.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Filtered Tracks List */}
              <div className="space-y-1">
                {filteredFavorites.length > 0 ? (
                  filteredFavorites.map((track) => (
                    <TrackItem key={track.id} track={{ ...track, isLiked: true }} playlistContext={filteredFavorites} />
                  ))
                ) : (
                  <div className="py-10 text-center text-xs text-white/45 space-y-2">
                    <p>По запросу «{favSearchQuery || selectedFavArtist}» ничего не найдено в Избранном.</p>
                    <button
                      onClick={() => {
                        setFavSearchQuery('');
                        setSelectedFavArtist(null);
                      }}
                      className="text-cyan-400 font-semibold hover:underline"
                    >
                      Показать все треки ({favoriteTracks.length})
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-14 text-center space-y-3 px-4">
              <div className="w-16 h-16 rounded-full bg-[#232324] flex items-center justify-center mx-auto text-[#71757a]">
                <Music className="w-8 h-8" />
              </div>
              <p className="text-base font-semibold text-white">В коллекции пока нет треков</p>
              <p className="text-xs text-[#909499] max-w-xs mx-auto">
                Нажимайте на сердечко рядом с любым треком в поиске или на главной, чтобы добавить его в коллекцию.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Content: 1.05 Recently Played History */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {historyTracks.length > 0 ? (
            <>
              <div className="flex items-center justify-between px-1">
                <p className="text-xs text-white/50 font-medium">
                  Последние прослушанные треки (из Моей Волны, поиска и чарта):
                </p>
                <button
                  onClick={() => {
                    haptic.light();
                    clearHistory();
                    showToast('История очищена');
                  }}
                  className="text-xs text-white/40 hover:text-rose-400 font-semibold transition-colors"
                >
                  Очистить
                </button>
              </div>
              <div className="space-y-1 bg-white/[0.015] border border-white/[0.05] rounded-3xl p-1.5 backdrop-blur-xl">
                {historyTracks.map((track) => (
                  <TrackItem key={`hist_${track.id}`} track={track} playlistContext={historyTracks} />
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-14 px-4 bg-white/[0.02] border border-dashed border-white/10 rounded-3xl space-y-2">
              <div className="w-12 h-12 rounded-full bg-purple-500/10 text-purple-400 flex items-center justify-center mx-auto mb-2 border border-purple-500/20">
                <History className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-sm text-white tracking-tight">История прослушиваний пуста</h4>
              <p className="text-xs text-white/40 max-w-xs mx-auto leading-relaxed font-medium">
                Здесь автоматически сохраняются последние 50 треков, которые вы слушали в Моей Волне или поиске, чтобы вы никогда не потеряли понравившуюся песню.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Content: 1.1 100% Offline Tracks Storage */}
      {subTab === 'offline' && (
        <div className="space-y-3">
          {/* Offline Storage Status Bar */}
          <div className="flex items-center justify-between p-4 bg-gradient-to-r from-emerald-950/30 via-white/[0.03] to-transparent border border-emerald-500/25 rounded-3xl backdrop-blur-2xl shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shadow-sm">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Офлайн без интернета</span>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 px-1.5 py-0.2 rounded-full font-mono font-bold">
                    {offlineSizeMB} МБ
                  </span>
                </p>
                <p className="text-[11px] text-white/40 font-medium">
                  {offlineTracks.length} {getTrackWord(offlineTracks.length)} сохранено на этом устройстве
                </p>
              </div>
            </div>
            {offlineTracks.length > 0 && (
              <button
                onClick={() => {
                  haptic.medium();
                  playTrack(offlineTracks[0], offlineTracks);
                }}
                className="flex items-center gap-1.5 bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-105 text-black px-3.5 py-1.5 rounded-2xl text-xs font-black transition-all active:scale-95 shadow-md shadow-emerald-500/25"
              >
                <Play className="w-3.5 h-3.5 fill-black" />
                <span>Все</span>
              </button>
            )}
          </div>

          {/* List of Offline Tracks */}
          {offlineTracks.length > 0 ? (
            <div className="space-y-1 bg-white/[0.015] border border-white/[0.05] rounded-3xl p-1.5 backdrop-blur-xl">
              {offlineTracks.map((track) => (
                <TrackItem
                  key={track.id}
                  track={track}
                  playlistContext={offlineTracks}
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-14 px-4 bg-white/[0.02] border border-dashed border-white/10 rounded-3xl space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto mb-2 border border-emerald-500/20">
                <Download className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-sm text-white tracking-tight">Нет сохранённых офлайн треков</h4>
              <p className="text-xs text-white/40 max-w-xs mx-auto leading-relaxed font-medium">
                Откройте любой трек в плеере и нажмите кнопку скачивания. Музыка сохранится на телефоне и будет играть даже в метро или самолёте без интернета!
              </p>
            </div>
          )}
        </div>
      )}

      {/* Content: 2. Friends Collections & Friend Requests */}
      {subTab === 'friends' && (
        <FriendsManager
          currentUser={currentUser || user || (window as any).Telegram?.WebApp?.initDataUnsafe?.user}
          savedFriends={savedFriends}
          onFriendsUpdated={(updated) => {
            setSavedFriends(updated);
            localStorage.setItem(SAVED_FRIENDS_KEY, JSON.stringify(updated));
          }}
          onSelectFriendProfile={(profile) => setSelectedFriendProfile(profile)}
          showToast={showToast}
        />
      )}

      {/* Content: 3. Custom Playlists */}
      {subTab === 'playlists' && (
        <div className="space-y-3">
          {activePlaylist ? (
            /* Open Playlist Detail View */
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#2d2d2e]">
                <button
                  onClick={() => setActivePlaylist(null)}
                  className="flex items-center gap-1.5 text-xs text-[#00e5ff] font-semibold hover:underline"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Назад ко всем плейлистам
                </button>
                {activePlaylist.tracks.length > 0 && (
                  <button
                    onClick={() => handlePlayPlaylist(activePlaylist)}
                    className="flex items-center gap-1.5 bg-[#00e5ff] text-black px-3 py-1 rounded-lg text-xs font-bold shadow-md active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-black" />
                    Слушать всё
                  </button>
                )}
              </div>

              <div>
                <h3 className="text-lg font-bold text-white">{activePlaylist.title}</h3>
                <p className="text-xs text-[#909499]">{activePlaylist.tracks.length} треков</p>
              </div>

              <div className="space-y-1">
                {activePlaylist.tracks.length > 0 ? (
                  activePlaylist.tracks.map((track) => (
                    <TrackItem
                      key={track.id}
                      track={track}
                      playlistContext={activePlaylist.tracks}
                      onRemoveFromPlaylist={() => {
                        haptic.medium();
                        removeTrackFromPlaylist(activePlaylist.id, track.id);
                        setActivePlaylist((prev) =>
                          prev
                            ? {
                                ...prev,
                                tracks: prev.tracks.filter((t) => t.id !== track.id),
                              }
                            : null
                        );
                      }}
                    />
                  ))
                ) : (
                  <div className="py-10 text-center text-xs text-[#909499] space-y-1">
                    <p>В этом плейлисте пока нет добавленных треков.</p>
                    <p className="text-[#666]">
                      Нажмите меню «...» рядом с любым треком в поиске или плеере, чтобы добавить его сюда.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Playlists List */
            <div className="space-y-3">
              {showCreateInput ? (
                <form
                  onSubmit={handleCreatePlaylist}
                  className="bg-[#242426] p-3 rounded-xl border border-[#333336] space-y-2.5"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newPlaylistTitle}
                    onChange={(e) => setNewPlaylistTitle(e.target.value)}
                    placeholder="Название плейлиста (например: В машину)..."
                    className="w-full bg-[#1c1c1e] border border-[#333336] rounded-lg px-3 py-2 text-sm text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={!newPlaylistTitle.trim()}
                      className="flex-1 bg-[#00e5ff] disabled:opacity-50 text-black font-bold py-2 rounded-lg text-xs"
                    >
                      Создать плейлист
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateInput(false)}
                      className="px-3 bg-[#333336] text-[#909499] py-2 rounded-lg text-xs"
                    >
                      Отмена
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  onClick={() => setShowCreateInput(true)}
                  className="w-full py-3 px-4 rounded-xl bg-[#242426] hover:bg-[#2c2c30] border border-dashed border-[#444] text-xs font-semibold text-[#00e5ff] flex items-center justify-center gap-2 active:scale-98 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  + Создать новый плейлист
                </button>
              )}

              {customPlaylists.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {customPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => setActivePlaylist(pl)}
                      className="flex items-center justify-between p-3 bg-[#242426] hover:bg-[#2a2a2d] border border-[#333336] rounded-xl cursor-pointer group active:scale-[0.99] transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-gradient-to-tr from-[#1a233b] to-[#2688eb] flex items-center justify-center flex-shrink-0 text-white font-bold shadow-md">
                          <FolderHeart className="w-6 h-6 text-[#00e5ff]" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">{pl.title}</h4>
                          <p className="text-xs text-[#909499]">{pl.tracks.length} треков</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {pl.tracks.length > 0 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayPlaylist(pl);
                            }}
                            className="w-8 h-8 rounded-full bg-[#00e5ff] text-black flex items-center justify-center active:scale-90 shadow-md"
                          >
                            <Play className="w-4 h-4 fill-black ml-0.5" />
                          </button>
                        )}
                        <button
                          onClick={(e) => handleDeletePlaylist(pl.id, e)}
                          className="p-1.5 text-[#71757a] hover:text-rose-400 active:scale-90"
                          title="Удалить плейлист"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                !showCreateInput && (
                  <div className="text-center py-12 text-[#909499] space-y-2">
                    <FolderHeart className="w-10 h-10 mx-auto opacity-40 text-[#00e5ff]" />
                    <p className="text-sm font-semibold text-white">У вас пока нет своих плейлистов</p>
                    <p className="text-xs text-[#71757a] max-w-xs mx-auto">
                      Нажмите кнопку выше, чтобы создать плейлист и собирать треки под настроение.
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* Content: 3. Hidden Disliked Tracks */}
      {subTab === 'hidden' && (
        <div className="space-y-2">
          {dislikedTracks.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-[#909499] px-1">
                Эти треки исключены из рекомендаций MuzOne Волна и не будут воспроизводиться:
              </p>
              <div className="space-y-1">
                {dislikedTracks.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-3 bg-[#242426] border border-[#333336] rounded-xl"
                  >
                    <div className="flex flex-col min-w-0 pr-3">
                      <span className="text-sm font-medium text-white truncate line-through opacity-70">
                        {item.title}
                      </span>
                      <span className="text-xs text-[#909499] truncate">{item.artist}</span>
                    </div>
                    <button
                      onClick={() => {
                        haptic.light();
                        undislikeTrack(item.id);
                      }}
                      className="flex items-center gap-1.5 bg-[#333336] hover:bg-[#404044] text-[#00e5ff] hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-95 flex-shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Вернуть
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-12 text-[#909499] space-y-2">
              <ThumbsDown className="w-10 h-10 mx-auto opacity-40" />
              <p className="text-sm font-medium text-white">Список скрытых треков пуст</p>
              <p className="text-xs text-[#71757a] max-w-xs mx-auto">
                Если нажать иконку «дизлайк» в плеере, трек навсегда скроется из рекомендаций и волны.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 bg-black/95 border border-[#333336] text-white px-4 py-2 rounded-full text-xs font-semibold shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-150 z-50 whitespace-nowrap">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Friend Profile Modal */}
      <FriendProfileModal
        profile={selectedFriendProfile}
        onClose={() => setSelectedFriendProfile(null)}
      />

      {/* Pin Login Modal */}
      <PinLoginModal
        isOpen={isPinModalOpen}
        onClose={() => setIsPinModalOpen(false)}
        onSuccess={() => setIsPinModalOpen(false)}
      />

      {/* Edit Profile Modal */}
      {isEditProfileModalOpen && (
        <EditProfileModal
          isOpen={isEditProfileModalOpen}
          onClose={() => setIsEditProfileModalOpen(false)}
          onProfileUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            showToast('Профиль успешно обновлен!');
          }}
        />
      )}

      {/* Transfer Code Modal (when user clicks "На iPhone" in TMA) */}
      {transferModalCode && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-[#1c1c1e] border border-[#2d2d30] rounded-2xl w-full max-w-sm p-6 relative shadow-2xl text-center space-y-4">
            <button
              onClick={() => setTransferModalCode(null)}
              className="absolute top-4 right-4 text-[#909499] hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#0077ff]/20 to-[#00e5ff]/20 border border-[#00e5ff]/30 flex items-center justify-center text-[#00e5ff] mx-auto shadow-lg">
              <KeyRound className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-white">Код для переноса на iPhone</h3>
              <p className="text-xs text-emerald-400 font-semibold mt-1">
                ✅ {favoriteTracks.length} треков выгружено в облако!
              </p>
            </div>

            <div className="py-2">
              <div className="text-3xl font-mono tracking-[0.4em] font-extrabold text-[#00e5ff] bg-[#121213] border border-[#333336] rounded-xl py-3 select-all">
                {transferModalCode}
              </div>
              <p className="text-[11px] text-[#909499] mt-2">
                ⏳ Код действует ровно 30 секунд
              </p>
            </div>

            <div className="text-xs text-[#909499] text-left bg-[#121213] p-3 rounded-xl border border-[#2d2d30] space-y-1">
              <p>1️⃣ Откройте MuzOne на экране «Домой» вашего iPhone</p>
              <p>2️⃣ Нажмите <b>«Войти»</b> вверху экрана</p>
              <p>3️⃣ Введите эти 4 цифры — все треки появятся мгновенно!</p>
            </div>

            <button
              onClick={() => {
                const url = `${window.location.origin}${window.location.pathname}?code=${transferModalCode}`;
                window.open(url, '_blank');
              }}
              className="w-full bg-[#00e5ff] hover:bg-[#33ebff] text-black font-bold py-3 rounded-xl text-sm transition-all shadow-lg active:scale-98 flex items-center justify-center gap-2"
            >
              <span>🌐 Открыть в браузере со всеми треками</span>
            </button>

            <div className="pt-0.5 text-center">
              <a
                href={`${(import.meta as any).env?.BASE_URL || './'}MuzOne.apk`}
                download="MuzOne.apk"
                className="text-xs text-[#00e5ff] hover:underline transition-colors"
              >
                🤖 У вас Android? Скачать MuzOne.apk
              </a>
            </div>

            <button
              onClick={() => setTransferModalCode(null)}
              className="w-full bg-[#28282b] text-[#909499] hover:text-white font-medium py-2 rounded-xl text-xs transition-all"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
