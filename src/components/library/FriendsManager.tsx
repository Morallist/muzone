import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Check,
  X,
  Play,
  Trash2,
  Clock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { SharedProfile } from './FriendProfileModal';
import { useTelegram } from '../../hooks/useTelegram';
import { usePlayerStore } from '../../store/usePlayerStore';
import { apiFetch } from '../../services/api';

interface FriendRequestItem {
  fromUserId: string;
  fromUser: {
    id: number | string;
    firstName: string;
    lastName?: string;
    username?: string;
    photoUrl?: string;
  };
  toUserId: string;
  toUser: {
    id: number | string;
    firstName: string;
    lastName?: string;
    username?: string;
    photoUrl?: string;
  };
  createdAt: number;
}

interface FriendsManagerProps {
  currentUser: any;
  savedFriends: SharedProfile[];
  onFriendsUpdated: (updatedFriends: SharedProfile[]) => void;
  onSelectFriendProfile: (profile: SharedProfile) => void;
  showToast: (msg: string) => void;
}

export const FriendsManager: React.FC<FriendsManagerProps> = ({
  currentUser,
  savedFriends,
  onFriendsUpdated,
  onSelectFriendProfile,
  showToast,
}) => {
  const { haptic } = useTelegram();
  const { playTrack } = usePlayerStore();

  const [activeTab, setActiveTab] = useState<'friends' | 'incoming' | 'outgoing'>('friends');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [targetQuery, setTargetQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);

  // Загрузка актуального профиля пользователя (заявки + друзья)
  const syncFriendRequests = async () => {
    const uid = currentUser?.id;
    if (!uid) return;

    setRefreshing(true);
    try {
      const res = await apiFetch(`/api/shared-favs?userId=${uid}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.profile) {
          const profile = data.profile;
          if (Array.isArray(profile.incomingRequests)) {
            setIncomingRequests(profile.incomingRequests);
          }
          if (Array.isArray(profile.outgoingRequests)) {
            setOutgoingRequests(profile.outgoingRequests);
          }
          if (Array.isArray(profile.friends) && profile.friends.length > 0) {
            onFriendsUpdated(profile.friends);
          }
        }
      }
    } catch (e) {
      console.warn('Sync friend requests error:', e);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    syncFriendRequests();
  }, [currentUser?.id]);

  // Отправка заявки в друзья
  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = targetQuery.trim();
    if (!q) return;

    const uid = currentUser?.id;
    if (!uid) {
      setSearchError('Не удалось определить ваш Telegram ID');
      return;
    }

    setSubmitting(true);
    setSearchError(null);
    haptic.medium();

    let cleanQ = q;
    if (q.includes('start=u_')) {
      cleanQ = q.split('start=u_')[1].split('&')[0];
    } else if (q.includes('start=user_')) {
      cleanQ = q.split('start=user_')[1].split('&')[0];
    }

    try {
      const res = await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_friend_request',
          user: currentUser,
          toQuery: cleanQ,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        if (data.status === 'mutual_accepted') {
          showToast(data.message || 'Вы теперь друзья!');
          if (data.friend) {
            onFriendsUpdated([data.friend, ...savedFriends.filter((f) => f.userId !== data.friend.userId)]);
          }
        } else {
          showToast(data.message || 'Заявка отправлена!');
          syncFriendRequests();
        }
        setTargetQuery('');
        setIsAddModalOpen(false);
      } else {
        setSearchError(data.error || 'Пользователь не найден. Проверьте @username или ID.');
      }
    } catch {
      setSearchError('Ошибка соединения с сервером');
    } finally {
      setSubmitting(false);
    }
  };

  // Принятие заявки
  const handleAcceptRequest = async (reqItem: FriendRequestItem) => {
    haptic.success();
    const uid = currentUser?.id;
    if (!uid) return;

    try {
      const res = await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept_friend_request',
          userId: uid,
          fromUserId: reqItem.fromUserId,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        showToast(data.message || 'Заявка принята!');
        setIncomingRequests((prev) => prev.filter((r) => r.fromUserId !== reqItem.fromUserId));
        if (Array.isArray(data.friends)) {
          onFriendsUpdated(data.friends);
        } else if (data.acceptedFriend) {
          onFriendsUpdated([data.acceptedFriend, ...savedFriends]);
        }
      } else {
        showToast(data.error || 'Не удалось принять заявку');
      }
    } catch {
      showToast('Ошибка подтверждения');
    }
  };

  // Отклонение заявки
  const handleRejectRequest = async (fromUserId: string) => {
    haptic.light();
    const uid = currentUser?.id;
    if (!uid) return;

    try {
      await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject_friend_request',
          userId: uid,
          fromUserId,
        }),
      });

      setIncomingRequests((prev) => prev.filter((r) => r.fromUserId !== fromUserId));
      showToast('Заявка отклонена');
    } catch {}
  };

  // Отмена исходящей заявки
  const handleCancelOutgoingRequest = async (toUserId: string) => {
    haptic.light();
    const uid = currentUser?.id;
    if (!uid) return;

    try {
      await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel_friend_request',
          userId: uid,
          toUserId,
        }),
      });

      setOutgoingRequests((prev) => prev.filter((r) => r.toUserId !== toUserId));
      showToast('Заявка отозвана');
    } catch {}
  };

  // Удаление друга
  const handleRemoveFriend = async (friendId: string, friendName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.medium();
    const uid = currentUser?.id;

    const updated = savedFriends.filter((f) => f.userId !== friendId);
    onFriendsUpdated(updated);
    showToast(`${friendName} удален из друзей`);

    if (uid) {
      try {
        await apiFetch('/api/shared-favs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'remove_friend',
            userId: uid,
            friendId,
          }),
        });
      } catch {}
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Action Header: Tabs & Add Button */}
      <div className="flex items-center justify-between gap-2">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 bg-[#1c1c1f] p-1 rounded-xl border border-[#2d2d30]">
          <button
            onClick={() => {
              haptic.selection();
              setActiveTab('friends');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'friends'
                ? 'bg-[#00e5ff] text-black shadow-sm'
                : 'text-[#909499] hover:text-white'
            }`}
          >
            Друзья ({savedFriends.length})
          </button>

          <button
            onClick={() => {
              haptic.selection();
              setActiveTab('incoming');
            }}
            className={`relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'incoming'
                ? 'bg-[#00e5ff] text-black shadow-sm'
                : 'text-[#909499] hover:text-white'
            }`}
          >
            Входящие
            {incomingRequests.length > 0 && (
              <span className="ml-1.5 bg-rose-500 text-white text-[10px] px-1.5 py-0.2 rounded-full font-black animate-pulse">
                {incomingRequests.length}
              </span>
            )}
          </button>

          {outgoingRequests.length > 0 && (
            <button
              onClick={() => {
                haptic.selection();
                setActiveTab('outgoing');
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'outgoing'
                  ? 'bg-[#00e5ff] text-black shadow-sm'
                  : 'text-[#909499] hover:text-white'
              }`}
            >
              Исходящие ({outgoingRequests.length})
            </button>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={syncFriendRequests}
            className="p-2 bg-[#232326] hover:bg-[#2b2b2f] border border-[#333336] rounded-xl text-[#909499] hover:text-white active:scale-95 transition-all"
            title="Обновить список друзей и заявки"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#00e5ff]' : ''}`} />
          </button>

          <button
            onClick={() => {
              haptic.medium();
              setIsAddModalOpen(true);
            }}
            className="flex items-center gap-1.5 bg-[#00e5ff] text-black px-3 py-2 rounded-xl text-xs font-bold shadow-md shadow-cyan-500/20 active:scale-95 transition-all"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Добавить друга</span>
          </button>
        </div>
      </div>

      {/* TAB 1: CONFIRMED FRIENDS */}
      {activeTab === 'friends' && (
        <div className="space-y-3">
          {savedFriends.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5">
              {savedFriends.map((friend) => {
                const tracksCount = friend.tracks?.length || 0;
                return (
                  <div
                    key={friend.userId}
                    onClick={() => {
                      haptic.selection();
                      onSelectFriendProfile(friend);
                    }}
                    className="flex items-center justify-between p-3 bg-[#232326] hover:bg-[#2a2a2e] border border-[#2d2d30] rounded-2xl cursor-pointer active:scale-[0.99] transition-all group shadow-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full overflow-hidden bg-gradient-to-tr from-[#0077ff] to-[#00e5ff] p-0.5 flex-shrink-0 shadow-md">
                        {friend.user.photoUrl ? (
                          <img
                            src={friend.user.photoUrl}
                            alt={friend.user.firstName}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-[#18181a] flex items-center justify-center font-black text-white text-base">
                            {(friend.user.firstName || 'Д').charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-bold text-white truncate">
                            {friend.user.firstName} {friend.user.lastName || ''}
                          </h4>
                          {friend.user.username && (
                            <span className="text-[11px] text-[#00e5ff] font-mono">
                              @{friend.user.username.replace(/^@/, '')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#909499] flex items-center gap-1.5">
                          <span>{tracksCount} аудиозаписей</span>
                          <span>•</span>
                          <span className="text-emerald-400 font-medium flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3 inline" /> Доступ открыт
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {tracksCount > 0 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            haptic.medium();
                            playTrack(friend.tracks[0], friend.tracks);
                          }}
                          className="w-8 h-8 rounded-full bg-[#00e5ff] text-black flex items-center justify-center active:scale-90 shadow-md group-hover:scale-105 transition-transform"
                          title="Слушать всю коллекцию друга"
                        >
                          <Play className="w-4 h-4 fill-black ml-0.5" />
                        </button>
                      )}
                      <button
                        onClick={(e) => handleRemoveFriend(friend.userId, friend.user.firstName, e)}
                        className="p-1.5 text-[#71757a] hover:text-rose-400 active:scale-90 transition-colors"
                        title="Удалить из друзей"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center space-y-3 px-4 bg-[#1f2024] border border-[#2d2e33] rounded-2xl">
              <div className="w-14 h-14 rounded-full bg-[#27282e] border border-[#37383f] flex items-center justify-center mx-auto text-[#00e5ff] shadow-md">
                <Users className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Список друзей пуст</p>
                <p className="text-xs text-[#909499] max-w-xs mx-auto mt-1">
                  Нажмите кнопку <b>«Добавить друга»</b> выше, введите @username или ID, и после подтверждения его музыка будет играть прямо у вас!
                </p>
              </div>
              <button
                onClick={() => setIsAddModalOpen(true)}
                className="bg-[#00e5ff] text-black text-xs font-bold px-4 py-2 rounded-xl shadow-lg active:scale-95 inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Найти и добавить друга
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INCOMING REQUESTS */}
      {activeTab === 'incoming' && (
        <div className="space-y-2.5">
          {incomingRequests.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-[#909499] px-1 font-semibold">
                Эти пользователи хотят добавить вас в друзья и слушать музыку:
              </p>
              {incomingRequests.map((req) => (
                <div
                  key={req.fromUserId}
                  className="flex items-center justify-between p-3.5 bg-[#232326] border border-[#2d2d30] rounded-2xl shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 p-0.5 flex-shrink-0">
                      <div className="w-full h-full rounded-full bg-[#18181a] flex items-center justify-center font-bold text-white text-sm">
                        {(req.fromUser.firstName || 'П').charAt(0).toUpperCase()}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-white truncate">
                          {req.fromUser.firstName} {req.fromUser.lastName || ''}
                        </h4>
                        {req.fromUser.username && (
                          <span className="text-[11px] text-[#00e5ff] font-mono">
                            @{req.fromUser.username.replace(/^@/, '')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#909499]">
                        Заявка в друзья • Ожидает вашего ответа
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => handleAcceptRequest(req)}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-xl active:scale-95 transition-all flex items-center gap-1 shadow-md shadow-emerald-500/20"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Принять</span>
                    </button>
                    <button
                      onClick={() => handleRejectRequest(req.fromUserId)}
                      className="p-1.5 bg-[#2c2c30] hover:bg-[#35353a] text-[#909499] hover:text-white rounded-xl active:scale-95 transition-all"
                      title="Отклонить заявку"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center space-y-2 px-4 bg-[#1f2024] border border-[#2d2e33] rounded-2xl">
              <Check className="w-10 h-10 mx-auto text-emerald-400 opacity-60" />
              <p className="text-sm font-bold text-white">Новых входящих заявок нет</p>
              <p className="text-xs text-[#909499]">
                Когда кто-то отправит вам заявку в друзья, она появится здесь с кнопкой подтверждения.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: OUTGOING REQUESTS */}
      {activeTab === 'outgoing' && (
        <div className="space-y-2.5">
          {outgoingRequests.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-[#909499] px-1 font-semibold">
                Заявки, ожидающие подтверждения от ваших друзей:
              </p>
              {outgoingRequests.map((req) => (
                <div
                  key={req.toUserId}
                  className="flex items-center justify-between p-3.5 bg-[#232326] border border-[#2d2d30] rounded-2xl shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#2a2a2e] border border-[#38383e] flex items-center justify-center font-bold text-white text-sm flex-shrink-0">
                      {(req.toUser.firstName || 'Д').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-white truncate">
                          {req.toUser.firstName} {req.toUser.lastName || ''}
                        </h4>
                        {req.toUser.username && (
                          <span className="text-[11px] text-[#00e5ff] font-mono">
                            @{req.toUser.username.replace(/^@/, '')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-amber-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>Ожидает подтверждения другом</span>
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleCancelOutgoingRequest(req.toUserId)}
                    className="px-2.5 py-1.5 bg-[#2c2c30] hover:bg-[#35353a] text-[#c0c2c6] text-xs font-semibold rounded-xl active:scale-95 transition-all"
                  >
                    Отозвать
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#909499]">
              Нет активных исходящих заявок.
            </div>
          )}
        </div>
      )}

      {/* ADD FRIEND MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-[#1b1c20] border border-[#2f3036] rounded-t-3xl sm:rounded-2xl w-full max-w-sm p-5 relative shadow-2xl space-y-4">
            <button
              onClick={() => {
                setIsAddModalOpen(false);
                setSearchError(null);
                setTargetQuery('');
              }}
              className="absolute top-4 right-4 text-[#909499] hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-[#00e5ff]">
                <UserPlus className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Добавить друга в MuzOne</h3>
                <p className="text-xs text-[#909499]">Поиск по @username или #ID</p>
              </div>
            </div>

            <form onSubmit={handleSendFriendRequest} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
                  Юзернейм или ID друга
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-cyan-400 font-mono text-sm">
                    @
                  </span>
                  <input
                    type="text"
                    autoFocus
                    value={targetQuery}
                    onChange={(e) => {
                      setTargetQuery(e.target.value);
                      if (searchError) setSearchError(null);
                    }}
                    placeholder="ivan_music или 12345678"
                    className="w-full bg-[#141416] border border-[#333338] rounded-xl pl-8 pr-3 py-2.5 text-sm text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff] font-mono"
                  />
                </div>
                {searchError && (
                  <p className="text-xs text-rose-400 font-semibold mt-1 px-1">{searchError}</p>
                )}
              </div>

              <div className="bg-[#141416] p-3 rounded-xl border border-[#2a2a2f] text-xs text-[#909499] space-y-1">
                <p className="text-white font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#00e5ff]" />
                  Как работает добавление:
                </p>
                <p>
                  После отправки заявки другу придет уведомление. Как только он нажмет «Принять», вся его музыка и плейлисты появятся в вашем приложении!
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || !targetQuery.trim()}
                className="w-full py-3 bg-gradient-to-r from-[#00e5ff] to-blue-600 disabled:opacity-50 text-black font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-lg active:scale-98 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Отправить заявку в друзья</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
