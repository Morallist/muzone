import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Activity,
  Headphones,
  Search,
  Download,
  Heart,
  RefreshCw,
  Radio,
  Clock,
  Send,
  TrendingUp,
  UserCheck,
  Copy,
  Check,
  Sparkles,
  Play,
} from 'lucide-react';
import { useTelegram } from '../hooks/useTelegram';
import { ADMIN_TELEGRAM_ID } from '../services/telemetry';
import { apiFetch } from '../services/api';

interface AdminUserRecord {
  id: number | string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  firstSeenAt: number;
  lastSeenAt: number;
  playsCount: number;
  searchesCount: number;
  downloadsCount: number;
  favoritesCount: number;
  playlistsCount: number;
  dislikesCount: number;
  isPlaying: boolean;
  currentTrack?: {
    title: string;
    artist: string;
    coverUrl?: string;
  } | null;
}

interface TopTrackItem {
  title: string;
  artist: string;
  coverUrl?: string;
  count: number;
  lastPlayedAt: number;
}

interface TopQueryItem {
  query: string;
  count: number;
  lastSearchedAt: number;
}

interface EventItem {
  id: string;
  type: 'play' | 'search' | 'download' | 'bot';
  userName: string;
  userId: number | string;
  detail: string;
  timestamp: number;
}

interface StatsData {
  serverTime: number;
  summary: {
    totalUsers: number;
    onlineCount: number;
    playingNowCount: number;
    activeTodayCount: number;
    newTodayCount: number;
    totalPlays: number;
    totalSearches: number;
    totalDownloads: number;
    totalFavorites: number;
    totalPlaylists: number;
    totalDislikes: number;
  };
  onlineUsers: AdminUserRecord[];
  allUsers: AdminUserRecord[];
  topTracks: TopTrackItem[];
  topQueries: TopQueryItem[];
  recentEvents: EventItem[];
  rawBackup?: any;
}

const BACKUP_STORAGE_KEY = 'muzone_admin_db_backup_v1';

export const AdminView: React.FC = () => {
  const { haptic } = useTelegram();
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'live' | 'users' | 'top' | 'broadcast'>('live');
  const [userSearch, setUserSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Рассылка
  const [broadcastText, setBroadcastText] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState<string | null>(null);

  const fetchStats = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await apiFetch(`/api/stats?adminId=${ADMIN_TELEGRAM_ID}&t=${Date.now()}`);
      if (res.ok) {
        const data: StatsData = await res.json();

        // Проверяем локальный бэкап админа по множеству ID пользователей (без перезаписи чужих контейнеров)
        try {
          const savedBackupRaw = localStorage.getItem(BACKUP_STORAGE_KEY);
          if (savedBackupRaw) {
            const savedBackup = JSON.parse(savedBackupRaw);
            const savedUsers = savedBackup.users || {};
            const serverUsers = data.rawBackup?.users || {};

            const hasMissingOrHigherLocalData = Object.keys(savedUsers).some((uid) => {
              const sU = savedUsers[uid];
              const srvU = serverUsers[uid];
              if (!srvU) return true;
              return (
                (sU.playsCount || 0) > (srvU.playsCount || 0) ||
                (sU.searchesCount || 0) > (srvU.searchesCount || 0) ||
                (sU.downloadsCount || 0) > (srvU.downloadsCount || 0)
              );
            });

            if (hasMissingOrHigherLocalData) {
              // Дополняем базу на сервере недостающими записями из локального бэкапа
              await apiFetch('/api/stats', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'sync_backup',
                  backup: savedBackup,
                }),
              });
              const resAfter = await apiFetch(`/api/stats?adminId=${ADMIN_TELEGRAM_ID}&t=${Date.now()}`);
              if (resAfter.ok) {
                const updatedData: StatsData = await resAfter.json();
                setStats(updatedData);
                if (updatedData.rawBackup) {
                  localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(updatedData.rawBackup));
                }
                return;
              }
            }
          }
          if (data.rawBackup) {
            localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(data.rawBackup));
          }
        } catch {}

        setStats(data);
      }
    } catch (e) {
      console.warn('Failed to fetch admin stats:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(() => {
      fetchStats(true);
    }, 10000); // Автообновление каждые 10 секунд
    return () => clearInterval(interval);
  }, []);

  const formatRelativeTime = (ts: number) => {
    if (!ts) return 'неизвестно';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 15) return 'только что';
    if (diffSec < 60) return `${diffSec} сек. назад`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} мин. назад`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} ч. назад`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} дн. назад`;
  };

  const formatDate = (ts: number) => {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleDateString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const handleCopyId = (id: string | number) => {
    haptic.light();
    navigator.clipboard.writeText(String(id));
    setCopiedId(String(id));
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSendBroadcast = async (onlyTest: boolean) => {
    if (!broadcastText.trim()) return;
    haptic.medium();
    setSendingBroadcast(true);
    setBroadcastResult(null);

    try {
      const res = await apiFetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'broadcast',
          adminId: ADMIN_TELEGRAM_ID,
          broadcastText,
          onlyTest,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        haptic.success();
        setBroadcastResult(
          onlyTest
            ? '✅ Тестовое сообщение успешно отправлено вам в Telegram!'
            : `✅ Рассылка завершена! Доставлено: ${data.sent} из ${data.totalTargets}`
        );
        if (!onlyTest) setBroadcastText('');
      } else {
        setBroadcastResult(`❌ Ошибка: ${data.error || 'Не удалось отправить'}`);
      }
    } catch {
      setBroadcastResult('❌ Сетевая ошибка при отправке');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const isUserOnline = (lastSeenAt: number) => {
    return Date.now() - (lastSeenAt || 0) <= 2.5 * 60 * 1000;
  };

  const filteredUsers = (stats?.allUsers || []).filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      String(u.id).toLowerCase().includes(q) ||
      (u.firstName || '').toLowerCase().includes(q) ||
      (u.lastName || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q)
    );
  });

  if (loading && !stats) {
    return (
      <div className="py-16 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-[#00e5ff] animate-spin mx-auto" />
        <p className="text-sm text-[#909499]">Загрузка панели администратора...</p>
      </div>
    );
  }

  const summary = stats?.summary || {
    totalUsers: 1,
    onlineCount: 1,
    playingNowCount: 0,
    activeTodayCount: 1,
    newTodayCount: 1,
    totalPlays: 0,
    totalSearches: 0,
    totalDownloads: 0,
    totalFavorites: 0,
    totalPlaylists: 0,
    totalDislikes: 0,
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top Admin Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-br from-[#1a1c2e] via-[#1f1932] to-[#19191a] border border-purple-500/30 shadow-xl relative overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00e5ff] to-purple-600 flex items-center justify-center text-black shadow-lg shadow-[#00e5ff]/20">
              <ShieldCheck className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-white">Админ-панель MuzOne</h2>
                <span className="flex items-center gap-1 text-[10px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  LIVE
                </span>
              </div>
              <p className="text-xs text-[#909499]">
                Владелец: ID {ADMIN_TELEGRAM_ID} • Автообновление 10с
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              haptic.selection();
              fetchStats();
            }}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 active:scale-90 transition-all text-white border border-white/10"
            title="Обновить статистику"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#00e5ff]' : ''}`} />
          </button>
        </div>
      </div>

      {/* 6 KPI Cards Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Card 1: Online */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-emerald-500/30 relative overflow-hidden">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">Сейчас онлайн</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          </div>
          <div className="text-2xl font-black text-white">{summary.onlineCount}</div>
          <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1 font-medium">
            <Headphones className="w-3 h-3" />
            <span>Слушают музыку: {summary.playingNowCount}</span>
          </div>
        </div>

        {/* Card 2: Total Users */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-[#2d2d2e]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">Всего юзеров</span>
            <Users className="w-4 h-4 text-[#00e5ff]" />
          </div>
          <div className="text-2xl font-black text-white">{summary.totalUsers}</div>
          <div className="text-[11px] text-[#909499] mt-1">
            За 24ч: <b className="text-white">{summary.activeTodayCount}</b> • Новых:{' '}
            <b className="text-[#00e5ff]">+{summary.newTodayCount}</b>
          </div>
        </div>

        {/* Card 3: Plays */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-[#2d2d2e]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">Прослушиваний</span>
            <Play className="w-4 h-4 text-purple-400 fill-purple-400" />
          </div>
          <div className="text-2xl font-black text-white">{summary.totalPlays}</div>
          <div className="text-[11px] text-[#909499] mt-1">Запущено полных треков</div>
        </div>

        {/* Card 4: Searches */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-[#2d2d2e]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">Поисков музыки</span>
            <Search className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-white">{summary.totalSearches}</div>
          <div className="text-[11px] text-[#909499] mt-1">Поисковых и жанровых запросов</div>
        </div>

        {/* Card 5: Downloads to TG */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-[#2d2d2e]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">Скачано в ТГ</span>
            <Download className="w-4 h-4 text-[#2688eb]" />
          </div>
          <div className="text-2xl font-black text-white">{summary.totalDownloads}</div>
          <div className="text-[11px] text-[#909499] mt-1">MP3 отправлено через бота</div>
        </div>

        {/* Card 6: Favorites & Playlists */}
        <div className="p-3.5 rounded-2xl bg-[#232324] border border-[#2d2d2e]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[#909499] font-medium">В коллекциях</span>
            <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
          </div>
          <div className="text-2xl font-black text-white">{summary.totalFavorites}</div>
          <div className="text-[11px] text-[#909499] mt-1">
            Плейлистов: <b className="text-white">{summary.totalPlaylists}</b> • Скрыто:{' '}
            <b>{summary.totalDislikes}</b>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => {
            haptic.selection();
            setActiveSubTab('live');
          }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold flex-shrink-0 transition-all ${
            activeSubTab === 'live'
              ? 'bg-[#00e5ff] text-black shadow-md'
              : 'bg-[#232324] text-[#909499] hover:text-white'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Онлайн ({summary.onlineCount})
        </button>

        <button
          onClick={() => {
            haptic.selection();
            setActiveSubTab('users');
          }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold flex-shrink-0 transition-all ${
            activeSubTab === 'users'
              ? 'bg-[#00e5ff] text-black shadow-md'
              : 'bg-[#232324] text-[#909499] hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Юзеры ({summary.totalUsers})
        </button>

        <button
          onClick={() => {
            haptic.selection();
            setActiveSubTab('top');
          }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold flex-shrink-0 transition-all ${
            activeSubTab === 'top'
              ? 'bg-[#00e5ff] text-black shadow-md'
              : 'bg-[#232324] text-[#909499] hover:text-white'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Топ треков и поиска
        </button>

        <button
          onClick={() => {
            haptic.selection();
            setActiveSubTab('broadcast');
          }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold flex-shrink-0 transition-all ${
            activeSubTab === 'broadcast'
              ? 'bg-[#00e5ff] text-black shadow-md'
              : 'bg-[#232324] text-[#909499] hover:text-white'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          Рассылка
        </button>
      </div>

      {/* TAB 1: LIVE ONLINE & ACTIVITY FEED */}
      {activeSubTab === 'live' && (
        <div className="space-y-4">
          {/* Who is online right now */}
          <div className="bg-[#232324] rounded-2xl p-3.5 border border-[#2d2d2e] space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Сейчас в приложении ({stats?.onlineUsers?.length || 0})
              </h3>
              <span className="text-[11px] text-[#71757a]">Активность за 2.5 мин</span>
            </div>

            {stats?.onlineUsers && stats.onlineUsers.length > 0 ? (
              <div className="space-y-2">
                {stats.onlineUsers.map((u) => (
                  <div
                    key={u.id}
                    className="p-2.5 rounded-xl bg-[#19191a] border border-[#2d2d2e] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-9 h-9 rounded-full bg-gradient-to-tr from-[#2688eb] to-purple-600 flex items-center justify-center text-white font-bold text-xs flex-shrink-0">
                        {(u.firstName || 'С')[0]}
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#19191a]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {u.firstName} {u.lastName || ''}
                          </span>
                          {u.username && (
                            <a
                              href={`https://t.me/${u.username}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#00e5ff] hover:underline truncate"
                            >
                              @{u.username}
                            </a>
                          )}
                        </div>

                        {u.isPlaying && u.currentTrack ? (
                          <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium truncate mt-0.5">
                            <Radio className="w-3 h-3 animate-pulse flex-shrink-0" />
                            <span className="truncate">
                              Слушает: {u.currentTrack.artist} — {u.currentTrack.title}
                            </span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#71757a] mt-0.5">
                            Открыто приложение • {formatRelativeTime(u.lastSeenAt)}
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="text-[10px] bg-[#242426] text-[#909499] px-2 py-0.5 rounded font-mono flex-shrink-0">
                      ID: {u.id}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#71757a] py-4 text-center">
                В данный момент активных сессий кроме вашей нет
              </p>
            )}
          </div>

          {/* Live Event Stream */}
          <div className="bg-[#232324] rounded-2xl p-3.5 border border-[#2d2d2e] space-y-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#00e5ff]" />
              Живая лента событий
            </h3>

            {stats?.recentEvents && stats.recentEvents.length > 0 ? (
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {stats.recentEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2 rounded-lg bg-[#19191a] border border-[#2d2d2e]/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-white">{ev.userName}</span>{' '}
                      <span className="text-[#909499]">
                        {ev.type === 'play' && '🎧 включил(а) '}
                        {ev.type === 'search' && '🔍 искал(а) '}
                        {ev.type === 'download' && '📥 скачал(а) в ТГ '}
                        {ev.type === 'bot' && '🤖 '}
                      </span>
                      <span className="text-[#00e5ff] font-medium">{ev.detail}</span>
                    </div>
                    <span className="text-[10px] text-[#71757a] flex-shrink-0">
                      {formatRelativeTime(ev.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#71757a] py-4 text-center">
                События появятся по мере активности слушателей
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ALL USERS DATABASE */}
      {activeSubTab === 'users' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#909499] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Поиск по имени, @username или Telegram ID..."
              className="w-full bg-[#232324] border border-[#2d2d2e] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff]"
            />
          </div>

          <div className="space-y-2">
            {filteredUsers.map((u) => {
              const online = isUserOnline(u.lastSeenAt);
              return (
                <div
                  key={u.id}
                  className="p-3 rounded-2xl bg-[#232324] border border-[#2d2d2e] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-9 h-9 rounded-full bg-[#19191a] border border-[#333336] flex items-center justify-center font-bold text-xs text-white flex-shrink-0">
                        {(u.firstName || 'U')[0]}
                        {online && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#232324]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-white truncate">
                            {u.firstName} {u.lastName || ''}
                          </span>
                          {Number(u.id) === ADMIN_TELEGRAM_ID && (
                            <span className="text-[9px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.2 rounded font-bold">
                              АДМИН
                            </span>
                          )}
                          {u.username && (
                            <a
                              href={`https://t.me/${u.username}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-[#00e5ff] hover:underline"
                            >
                              @{u.username}
                            </a>
                          )}
                        </div>
                        <div className="text-[11px] text-[#71757a]">
                          Был(а): {online ? '🟢 Сейчас онлайн' : formatRelativeTime(u.lastSeenAt)} • Первый вход:{' '}
                          {formatDate(u.firstSeenAt)}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleCopyId(u.id)}
                      className="flex items-center gap-1 text-[10px] bg-[#19191a] hover:bg-[#2d2d2e] text-[#909499] px-2 py-1 rounded-lg border border-[#333336] flex-shrink-0"
                      title="Скопировать ID"
                    >
                      {copiedId === String(u.id) ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span className="font-mono">{u.id}</span>
                    </button>
                  </div>

                  {/* User Stats Pills */}
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    <div className="bg-[#19191a] rounded-lg p-1.5 text-center">
                      <div className="text-[10px] text-[#71757a]">Треков</div>
                      <div className="text-xs font-bold text-white">{u.playsCount || 0}</div>
                    </div>
                    <div className="bg-[#19191a] rounded-lg p-1.5 text-center">
                      <div className="text-[10px] text-[#71757a]">Лайков</div>
                      <div className="text-xs font-bold text-rose-400">{u.favoritesCount || 0}</div>
                    </div>
                    <div className="bg-[#19191a] rounded-lg p-1.5 text-center">
                      <div className="text-[10px] text-[#71757a]">Поисков</div>
                      <div className="text-xs font-bold text-amber-400">{u.searchesCount || 0}</div>
                    </div>
                    <div className="bg-[#19191a] rounded-lg p-1.5 text-center">
                      <div className="text-[10px] text-[#71757a]">Скачано</div>
                      <div className="text-xs font-bold text-[#00e5ff]">{u.downloadsCount || 0}</div>
                    </div>
                  </div>

                  {u.currentTrack && (
                    <div className="text-[11px] bg-[#19191a] px-2.5 py-1.5 rounded-lg text-[#909499] flex items-center justify-between">
                      <span className="truncate">
                        {u.isPlaying ? '▶️ Сейчас играет: ' : '⏮ Последний трек: '}
                        <b className="text-white">
                          {u.currentTrack.artist} — {u.currentTrack.title}
                        </b>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TOP TRACKS & SEARCH QUERIES */}
      {activeSubTab === 'top' && (
        <div className="space-y-4">
          {/* Top Played Tracks */}
          <div className="bg-[#232324] rounded-2xl p-3.5 border border-[#2d2d2e] space-y-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              Самые включаемые треки
            </h3>

            {stats?.topTracks && stats.topTracks.length > 0 ? (
              <div className="space-y-2">
                {stats.topTracks.map((t, i) => (
                  <div
                    key={`${t.artist}_${t.title}_${i}`}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#19191a] border border-[#2d2d2e]/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-black text-[#71757a] w-4 text-center">
                        {i + 1}
                      </span>
                      {t.coverUrl ? (
                        <img
                          src={t.coverUrl}
                          alt={t.title}
                          className="w-8 h-8 rounded-lg object-cover flex-shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-[#242426] flex-shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{t.title}</div>
                        <div className="text-[11px] text-[#909499] truncate">{t.artist}</div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#00e5ff] bg-[#00e5ff]/10 px-2 py-0.5 rounded-lg flex-shrink-0">
                      {t.count} раз
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#71757a] py-4 text-center">
                Статистика популярных треков накапливается
              </p>
            )}
          </div>

          {/* Top Search Queries */}
          <div className="bg-[#232324] rounded-2xl p-3.5 border border-[#2d2d2e] space-y-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-amber-400" />
              Что чаще всего ищут
            </h3>

            {stats?.topQueries && stats.topQueries.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {stats.topQueries.map((q) => (
                  <div
                    key={q.query}
                    className="px-2.5 py-1.5 rounded-xl bg-[#19191a] border border-[#333336] text-xs flex items-center gap-1.5"
                  >
                    <span className="text-white font-medium">{q.query}</span>
                    <span className="text-[10px] bg-[#00e5ff]/20 text-[#00e5ff] px-1.5 py-0.2 rounded font-bold">
                      {q.count}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#71757a] py-4 text-center">
                Поисковые запросы появятся здесь
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BROADCAST MESSAGE */}
      {activeSubTab === 'broadcast' && (
        <div className="bg-[#232324] rounded-2xl p-4 border border-[#2d2d2e] space-y-3">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#00e5ff]" />
            <h3 className="text-sm font-bold text-white">Рассылка от имени @Vk_muza_bot</h3>
          </div>
          <p className="text-xs text-[#909499]">
            Отправьте уведомление о новых фичах или свежих плейлистах всем пользователям бота. К сообщению автоматически прикрепится кнопка <b>«⚡ Открыть MuzOne»</b>.
          </p>

          <textarea
            value={broadcastText}
            onChange={(e) => setBroadcastText(e.target.value)}
            rows={4}
            placeholder="Например: 🔥 В MuzOne обновлен раздел Электроника и добавлены свежие треки 2026 без цензуры! Заходи слушать 👇"
            className="w-full bg-[#19191a] border border-[#333336] rounded-xl p-3 text-xs text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff]"
          />

          {broadcastResult && (
            <div className="p-2.5 rounded-xl bg-[#19191a] border border-[#333336] text-xs text-white">
              {broadcastResult}
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={() => handleSendBroadcast(true)}
              disabled={sendingBroadcast || !broadcastText.trim()}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[#19191a] hover:bg-[#2d2d2e] text-white font-semibold text-xs border border-[#333336] disabled:opacity-50 active:scale-95 transition-all"
            >
              🧪 Тест мне
            </button>
            <button
              onClick={() => handleSendBroadcast(false)}
              disabled={sendingBroadcast || !broadcastText.trim()}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[#00e5ff] text-black font-bold text-xs shadow-lg shadow-[#00e5ff]/20 disabled:opacity-50 active:scale-95 transition-all flex items-center justify-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" />
              Отправить всем ({summary.totalUsers})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
