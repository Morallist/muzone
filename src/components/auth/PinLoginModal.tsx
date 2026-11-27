import React, { useState, useEffect } from 'react';
import { KeyRound, X, Loader2, CheckCircle2, AlertCircle, User, LogOut, RefreshCw, ShieldCheck, Server, Download, Upload } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';
import { ADMIN_TELEGRAM_ID } from '../../services/telemetry';
import { apiFetch, getYandexProxyUrl, setYandexProxyUrl } from '../../services/api';

interface PinLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const PinLoginModal: React.FC<PinLoginModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successName, setSuccessName] = useState<string | null>(null);
  const [isEnteringCode, setIsEnteringCode] = useState(false);
  const [proxyInput, setProxyInput] = useState(() => localStorage.getItem('muzone_yc_proxy_url') || getYandexProxyUrl());
  const [proxySaved, setProxySaved] = useState(false);

  const { user, haptic, showBackButton, hideBackButton } = useTelegram();
  const { favoriteTracks, customPlaylists, reloadUserCollection } = usePlayerStore();

  useEffect(() => {
    if (isOpen) {
      try {
        window.history.pushState({ muzone_modal: 'pin' }, '');
      } catch {}

      const handlePop = () => {
        onClose();
      };
      window.addEventListener('popstate', handlePop);
      showBackButton(onClose);

      return () => {
        hideBackButton(onClose);
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [isOpen, onClose, showBackButton, hideBackButton]);

  if (!isOpen) return null;

  const isUserLoggedIn = Boolean(
    user && user.id && !String(user.id).startsWith('guest_') && String(user.id) !== localStorage.getItem('muzone_pwa_guest_id')
  );
  const isAdmin = Number(user?.id) === ADMIN_TELEGRAM_ID;

  const applyLogin = (userData: any, tracksData: any[] = [], playlistsData: any[] = [], friendsData: any[] = [], dislikesData: any[] = []) => {
    haptic.success();
    localStorage.setItem('muzone_tg_user_cache_v1', JSON.stringify(userData));
    localStorage.setItem(`muzone_favs_${userData.id}`, JSON.stringify(tracksData));
    localStorage.setItem(`muzone_playlists_${userData.id}`, JSON.stringify(playlistsData));
    localStorage.setItem(`muzone_dislikes_${userData.id}`, JSON.stringify(dislikesData));
    localStorage.setItem('vk_favorites', JSON.stringify(tracksData));

    if (Array.isArray(friendsData) && friendsData.length > 0) {
      localStorage.setItem('muzone_saved_friends_v1', JSON.stringify(friendsData));
    }

    reloadUserCollection();
    const friendsCount = friendsData?.length || 0;
    const displayName = userData.first_name || userData.username || `ID ${userData.id}`;
    setSuccessName(`${displayName}! Треков: ${tracksData?.length || 0}${friendsCount > 0 ? `, друзей: ${friendsCount}` : ''}`);

    setTimeout(() => {
      onSuccess();
      onClose();
      window.location.reload();
    }, 1300);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInput = pin.trim();
    if (cleanInput.length < 4) {
      setError('Введите 4 цифры кода или ваш Telegram ID');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Одноразовый 4-значный код
      if (/^\d{4}$/.test(cleanInput)) {
        const res = await apiFetch(`/api/auth-code?code=${encodeURIComponent(cleanInput)}`);
        const data = await res.json();
        if (data.ok && data.user) {
          applyLogin(data.user, data.tracks || [], data.playlists || [], data.friends || [], data.dislikedTracks || []);
          return;
        } else {
          haptic.medium();
          setError(data.error || 'Неверный или устаревший 4-значный код (срок 30 сек)');
          setLoading(false);
          return;
        }
      }

      // 2. Вход напрямую по Telegram ID (например, 6745727305) или @username
      const queryParam = cleanInput.startsWith('@')
        ? `username=${encodeURIComponent(cleanInput.slice(1))}`
        : /^\d+$/.test(cleanInput)
        ? `userId=${encodeURIComponent(cleanInput)}`
        : `q=${encodeURIComponent(cleanInput)}`;

      const res = await apiFetch(`/api/shared-favs?${queryParam}`);
      const data = await res.json();
      if (data.ok && data.profile) {
        const prof = data.profile;
        const u = {
          id: Number(prof.userId) || Number(prof.user?.id) || Number(cleanInput),
          first_name: prof.user?.firstName || prof.user?.first_name || 'Слушатель',
          last_name: prof.user?.lastName || prof.user?.last_name || '',
          username: prof.user?.username || cleanInput.replace(/^@/, ''),
        };
        applyLogin(u, prof.tracks || [], prof.playlists || [], prof.friends || [], prof.dislikedTracks || []);
        return;
      } else {
        haptic.medium();
        setError('Пользователь с таким ID или ником не найден в MuzOne');
        setLoading(false);
        return;
      }
    } catch {
      setError('Ошибка проверки. Проверьте интернет.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    haptic.medium();
    localStorage.removeItem('muzone_tg_user_cache_v1');
    localStorage.removeItem('vk_favorites');
    window.location.reload();
  };

  const handleOpenBot = (e: React.MouseEvent) => {
    e.preventDefault();
    haptic.light();
    const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
    const tgDeepLink = 'tg://resolve?domain=Vk_muza_bot&text=%2Fcode';
    const tgWebLink = 'https://t.me/Vk_muza_bot?text=%2Fcode';

    if (isIOS) {
      window.location.href = tgDeepLink;
      setTimeout(() => {
        window.open(tgWebLink, '_blank');
      }, 400);
    } else {
      window.open(tgWebLink, '_blank');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      style={{
        paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 16px) + 16px)',
        paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 16px) + 16px)',
      }}
    >
      <div className="bg-[#1c1c1e] border border-[#2d2d30] rounded-2xl w-full max-w-sm p-6 relative shadow-2xl">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[#909499] hover:text-white p-1"
        >
          <X className="w-5 h-5" />
        </button>

        {/* 1. Если пользователь уже вошел и не нажал "Сменить код" — показываем статус аккаунта */}
        {isUserLoggedIn && !isEnteringCode && !successName ? (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#0077ff]/30 to-[#00e5ff]/30 border-2 border-[#00e5ff] flex items-center justify-center text-[#00e5ff] shadow-lg shadow-[#00e5ff]/20 relative">
              <User className="w-8 h-8" />
              <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 border-2 border-[#1c1c1e] rounded-full" />
            </div>

            <div>
              <div className="flex items-center justify-center gap-1.5">
                <h3 className="text-lg font-bold text-white">
                  {user?.first_name} {user?.last_name || ''}
                </h3>
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#00e5ff]/20 text-[#00e5ff] border border-[#00e5ff]/40">
                    <ShieldCheck className="w-3 h-3" />
                    Админ
                  </span>
                )}
              </div>
              <p className="text-xs text-[#909499] mt-0.5">
                {user?.username ? `@${user.username}` : `Telegram ID: ${user?.id}`}
              </p>
            </div>

            <div className="w-full grid grid-cols-2 gap-2 bg-[#141416] p-3 rounded-xl border border-[#2d2d30]">
              <div className="text-center">
                <div className="text-base font-extrabold text-white">{favoriteTracks.length}</div>
                <div className="text-[10px] text-[#909499]">Любимых треков</div>
              </div>
              <div className="text-center">
                <div className="text-base font-extrabold text-white">{customPlaylists.length}</div>
                <div className="text-[10px] text-[#909499]">Плейлистов</div>
              </div>
            </div>

            <div className="w-full text-left bg-[#252528]/50 p-2.5 rounded-lg border border-[#333336] text-[11px] text-[#a0a4a8] leading-tight space-y-2">
              <div className="flex items-center gap-1.5 text-white font-semibold">
                <Server className="w-3.5 h-3.5 text-[#00e5ff]" />
                <span>Yandex Cloud Functions (Прокси / Синхронизация):</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={proxyInput}
                  onChange={(e) => setProxyInput(e.target.value)}
                  placeholder="FUNCTION_ID или https://functions.yandexcloud.net/..."
                  className="flex-1 bg-[#141416] border border-[#333336] rounded-lg px-2 py-1.5 text-[11px] text-white font-mono outline-none focus:border-[#00e5ff]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setYandexProxyUrl(proxyInput);
                    setProxySaved(true);
                    setTimeout(() => setProxySaved(false), 2000);
                  }}
                  className="bg-[#00e5ff]/20 hover:bg-[#00e5ff]/30 text-[#00e5ff] border border-[#00e5ff]/40 px-2.5 py-1 rounded-lg font-bold text-[10px]"
                >
                  {proxySaved ? '✓ ОК' : 'Сохранить'}
                </button>
              </div>
              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const dump = {
                      user,
                      tracks: favoriteTracks,
                      playlists: customPlaylists,
                      dislikedTracks: usePlayerStore.getState().dislikedTracks,
                      exportedAt: Date.now(),
                    };
                    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `muzone_collection_${user?.id || 'backup'}.json`;
                    a.click();
                  }}
                  className="flex-1 flex items-center justify-center gap-1 bg-white/[0.06] hover:bg-white/[0.1] text-white/80 py-1.5 rounded-lg text-[10px] font-semibold"
                >
                  <Download className="w-3 h-3" />
                  <span>Экспорт JSON</span>
                </button>
                <label className="flex-1 flex items-center justify-center gap-1 bg-white/[0.06] hover:bg-white/[0.1] text-white/80 py-1.5 rounded-lg text-[10px] font-semibold cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>Импорт JSON</span>
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        try {
                          const parsed = JSON.parse(String(reader.result));
                          const trks = parsed.tracks || parsed.profile?.tracks || [];
                          if (Array.isArray(trks) && trks.length > 0) {
                            usePlayerStore.getState().addFavoriteTracks(trks);
                          }
                        } catch {}
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="w-full space-y-2 pt-1">
              <button
                onClick={() => {
                  haptic.selection();
                  setIsEnteringCode(true);
                  setError(null);
                  setPin('');
                }}
                className="w-full bg-[#00e5ff] hover:bg-[#33ebff] text-black font-bold py-2.5 rounded-xl text-xs transition-all active:scale-98 flex items-center justify-center gap-2 shadow-lg shadow-[#00e5ff]/20"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Сменить аккаунт (ввести другой PIN)</span>
              </button>

              <button
                onClick={handleLogout}
                className="w-full bg-[#232324] hover:bg-rose-500/20 hover:text-rose-400 hover:border-rose-500/40 border border-[#333336] text-[#909499] font-medium py-2.5 rounded-xl text-xs transition-all active:scale-98 flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Выйти из аккаунта</span>
              </button>
            </div>
          </div>
        ) : (
          /* 2. Окно ввода 4-значного PIN-кода */
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#0077ff]/20 to-[#00e5ff]/20 border border-[#00e5ff]/30 flex items-center justify-center text-[#00e5ff] shadow-lg">
              <KeyRound className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-white">Вход в аккаунт</h3>
              <p className="text-xs text-[#909499] mt-1 max-w-xs">
                Введите 4-значный код из бота{' '}
                <a
                  href="https://t.me/Vk_muza_bot?text=%2Fcode"
                  onClick={handleOpenBot}
                  className="text-[#00e5ff] font-semibold underline"
                >
                  @Vk_muza_bot
                </a>{' '}
                или ваш <span className="text-white font-semibold">Telegram ID</span> (например, 6745727305).
              </p>
            </div>

            {successName ? (
              <div className="flex flex-col items-center gap-2 py-4 text-emerald-400">
                <CheckCircle2 className="w-10 h-10 animate-bounce" />
                <p className="text-sm font-bold">С возвращением, {successName}!</p>
                <p className="text-xs text-[#909499]">Ваши личные треки загружены</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="w-full space-y-4 pt-2">
                <div>
                  <input
                    type="text"
                    inputMode="text"
                    maxLength={32}
                    autoFocus
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Код или Telegram ID"
                    className="w-full text-center text-xl font-mono bg-[#121213] border border-[#333336] rounded-xl py-3 text-white placeholder-[#555] outline-none focus:border-[#00e5ff] transition-all"
                  />
                </div>

                {error && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-400 justify-center">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || pin.trim().length < 4}
                  className="w-full bg-[#00e5ff] disabled:opacity-50 hover:bg-[#33ebff] text-black font-bold py-3 rounded-xl text-sm transition-all active:scale-98 flex items-center justify-center gap-2 shadow-lg shadow-[#00e5ff]/20"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <span>Войти и загрузить треки</span>}
                </button>

                <div className="flex flex-col items-center gap-2 pt-1">
                  <a
                    href="https://t.me/Vk_muza_bot?text=%2Fcode"
                    onClick={handleOpenBot}
                    className="text-xs text-[#00e5ff] hover:underline cursor-pointer"
                  >
                    👉 Открыть бота и получить код (/code)
                  </a>

                  <a
                    href={`${(import.meta as any).env?.BASE_URL || './'}MuzOne.apk`}
                    download="MuzOne.apk"
                    className="text-[11px] text-[#909499] hover:text-[#00e5ff] transition-colors"
                  >
                    🤖 Скачать приложение для Android (.apk)
                  </a>

                  {isUserLoggedIn && (
                    <button
                      type="button"
                      onClick={() => {
                        haptic.selection();
                        setIsEnteringCode(false);
                      }}
                      className="text-xs text-[#909499] hover:text-white transition-colors"
                    >
                      ← Назад к текущему профилю
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
