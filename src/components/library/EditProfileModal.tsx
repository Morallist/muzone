import React, { useState } from 'react';
import { X, User, Copy, Check, Save, Loader2, AlertCircle } from 'lucide-react';
import { useTelegram, TelegramUser } from '../../hooks/useTelegram';
import { apiFetch } from '../../services/api';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated: (updatedUser: TelegramUser) => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen,
  onClose,
  onProfileUpdated,
}) => {
  const { user, haptic } = useTelegram();

  const [firstName, setFirstName] = useState(user?.first_name || 'Слушатель');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [username, setUsername] = useState((user?.username || '').replace(/^@/, ''));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const userId = user?.id || '';
  const shareLink = `https://t.me/Vk_muza_bot?start=user_${userId}`;

  const handleCopyId = (e: React.MouseEvent) => {
    e.preventDefault();
    haptic.light();
    navigator.clipboard.writeText(String(userId));
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCopyLink = (e: React.MouseEvent) => {
    e.preventDefault();
    haptic.light();
    navigator.clipboard.writeText(shareLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanFirstName = firstName.trim();
    if (!cleanFirstName) {
      setError('Имя не может быть пустым');
      return;
    }

    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase();
    if (cleanUsername) {
      if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
        setError('Юзернейм: от 3 до 30 символов, только латинские буквы, цифры и «_» (как в Telegram/Instagram)');
        return;
      }
    }

    setLoading(true);
    haptic.medium();

    try {
      const res = await apiFetch('/api/shared-favs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          userId,
          firstName: cleanFirstName,
          lastName: lastName.trim(),
          username: cleanUsername,
        }),
      });

      const data = await res.json();
      if (!data.ok) {
        setError(data.error || 'Не удалось обновить профиль');
        setLoading(false);
        return;
      }

      // Обновляем локальное состояние пользователя
      const updatedUser: TelegramUser = {
        ...(user || { id: Number(userId) }),
        id: Number(userId),
        first_name: cleanFirstName,
        last_name: lastName.trim() || undefined,
        username: cleanUsername || undefined,
      };

      localStorage.setItem('muzone_tg_user_cache_v1', JSON.stringify(updatedUser));
      haptic.success();
      onProfileUpdated(updatedUser);
      onClose();
    } catch {
      setError('Ошибка сети. Проверьте подключение.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      style={{
        paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 16px) + 16px)',
        paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 16px) + 16px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#1e1e20] border border-[#2d2d30] rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 border-b border-[#2d2d30] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#0077ff] to-[#00e5ff] flex items-center justify-center text-black font-bold">
              <User className="w-4 h-4 text-black" />
            </div>
            <div>
              <h3 className="font-bold text-white text-sm">Редактировать профиль</h3>
              <p className="text-[10px] text-[#909499]">Уникальный ID и юзернейм</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#909499] hover:text-white rounded-lg active:scale-90"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-400">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* User ID (Immutable) */}
          <div className="bg-[#242426] border border-[#2f2f32] rounded-2xl p-3 flex items-center justify-between">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-[#909499] tracking-wider block">
                Ваш уникальный ID
              </span>
              <span className="text-sm font-mono font-bold text-[#00e5ff] truncate block">
                #{userId}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyId}
              className="flex items-center gap-1 text-xs bg-[#2e2e32] hover:bg-[#38383c] text-white px-2.5 py-1.5 rounded-xl active:scale-95 transition-all"
            >
              {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#909499]" />}
              <span>{copiedId ? 'Скопирован' : 'Копия'}</span>
            </button>
          </div>

          {/* First Name & Last Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#909499] block">
              Имя
            </label>
            <div className="relative">
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ваше имя"
                maxLength={40}
                className="w-full bg-[#242426] border border-[#333336] focus:border-[#00e5ff] rounded-xl px-3 py-2 text-sm text-white placeholder-[#606064] outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#909499] block">
              Фамилия (необязательно)
            </label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Фамилия"
              maxLength={40}
              className="w-full bg-[#242426] border border-[#333336] focus:border-[#00e5ff] rounded-xl px-3 py-2 text-sm text-white placeholder-[#606064] outline-none transition-all"
            />
          </div>

          {/* Username (Handle) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#909499] block">
                Уникальный юзернейм
              </label>
              <span className="text-[10px] text-[#00e5ff]">как в Telegram и Instagram</span>
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[#909499] font-bold text-sm">@</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                placeholder="username"
                maxLength={30}
                className="w-full bg-[#242426] border border-[#333336] focus:border-[#00e5ff] rounded-xl pl-7 pr-3 py-2 text-sm text-white placeholder-[#606064] outline-none font-mono transition-all"
              />
            </div>
            <p className="text-[10px] text-[#909499]">
              Друзья смогут находить вашу музыку по этому юзернейму в поиске.
            </p>
          </div>

          {/* Personal Share Link */}
          <div className="bg-[#242426] border border-[#2f2f32] rounded-2xl p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] text-[#909499] block">Ссылка на профиль:</span>
              <span className="text-xs text-white font-mono truncate block">
                {shareLink}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="p-1.5 bg-[#2e2e32] hover:bg-[#38383c] text-white rounded-lg active:scale-95 flex-shrink-0"
              title="Скопировать ссылку"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-[#909499]" />}
            </button>
          </div>

          {/* Save Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-[#0077ff] to-[#00e5ff] hover:opacity-90 active:scale-[0.98] text-black font-bold text-sm rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 mt-2"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-black" />
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Сохранить профиль</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
