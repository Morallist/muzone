import React, { useState } from 'react';
import { Radio, Users, Copy, Check, Share2, X, Sparkles, LogOut } from 'lucide-react';
import { useTelegram } from '../../hooks/useTelegram';
import { Track } from '../../types/music';

interface JamModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string | null;
  isHost: boolean;
  participants: any[];
  currentTrack: Track | null;
  onStartJam: () => void;
  onLeaveJam: () => void;
}

export const JamModal: React.FC<JamModalProps> = ({
  isOpen,
  onClose,
  roomId,
  isHost,
  participants,
  currentTrack,
  onStartJam,
  onLeaveJam,
}) => {
  const { haptic, showBackButton, hideBackButton } = useTelegram();
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      try {
        window.history.pushState({ muzone_modal: 'jam' }, '');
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

  const jamLink = roomId ? `https://t.me/Vk_muza_bot?start=jam_${roomId}` : '';

  const handleCopy = () => {
    if (!jamLink) return;
    haptic.selection();
    navigator.clipboard.writeText(jamLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShare = () => {
    if (!jamLink || !currentTrack) return;
    haptic.medium();
    const trackName = `${currentTrack.artist} — ${currentTrack.title}`;
    const text = `🎧 Присоединяйся к совместному прослушиванию в MuzOne!\nСейчас играет: ${trackName}\n\nСлушать вместе секунда в секунду:`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(jamLink)}&text=${encodeURIComponent(text)}`;

    try {
      if ((window as any).Telegram?.WebApp?.openTelegramLink) {
        (window as any).Telegram.WebApp.openTelegramLink(tgUrl);
      } else {
        window.open(tgUrl, '_blank');
      }
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-[#18191d] border border-[#2d2d32] rounded-t-3xl sm:rounded-2xl w-full max-w-sm p-5 relative shadow-2xl text-white space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2d2d32] pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-black font-black">
              <Radio className="w-5 h-5 text-black animate-pulse" />
            </div>
            <div>
              <h3 className="font-bold text-base flex items-center gap-1.5">
                Telegram Jam
                <span className="text-[10px] bg-cyan-500/20 text-[#00e5ff] px-1.5 py-0.5 rounded font-mono">
                  LIVE
                </span>
              </h3>
              <p className="text-[11px] text-[#909499]">Слушайте трек вместе секунда в секунду</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full text-[#909499] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {roomId ? (
          /* Active Jam Room */
          <div className="space-y-4">
            <div className="bg-[#202126] border border-[#2c2d33] rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-400 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  Сессия активна ({isHost ? 'Вы создатель' : 'Вы участник'})
                </span>
                <span className="text-[10px] text-[#909499] font-mono">#{roomId.slice(0, 8)}</span>
              </div>

              {currentTrack && (
                <div className="flex items-center gap-2.5 bg-[#17181c] p-2 rounded-xl">
                  <img
                    src={currentTrack.coverUrl || `${(import.meta as any).env?.BASE_URL || './'}logo.png`}
                    alt={currentTrack.title}
                    className="w-10 h-10 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">{currentTrack.title}</p>
                    <p className="text-[11px] text-[#909499] truncate">{currentTrack.artist}</p>
                  </div>
                </div>
              )}

              {/* Active Listeners */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] text-[#909499] font-semibold flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#00e5ff]" />
                  Слушают вместе ({participants.length + 1}):
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto py-1">
                  <div className="w-8 h-8 rounded-full bg-cyan-500 text-black font-bold text-xs flex items-center justify-center border-2 border-cyan-400" title="Хост">
                    👑
                  </div>
                  {participants.map((p, i) => (
                    <div
                      key={p.id || i}
                      className="w-8 h-8 rounded-full bg-[#2a2b30] text-white text-xs font-bold flex items-center justify-center border border-[#3a3b42]"
                      title={p.firstName || 'Слушатель'}
                    >
                      {(p.firstName || 'С').charAt(0).toUpperCase()}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Sharing Link Bar */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <button
                  onClick={handleShare}
                  className="flex-1 py-2.5 bg-[#00e5ff] text-black font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Пригласить в Telegram
                </button>
                <button
                  onClick={handleCopy}
                  className="px-3 py-2.5 bg-[#25262c] hover:bg-[#2e2f37] text-white border border-[#35363e] rounded-xl text-xs active:scale-95 transition-all flex items-center justify-center"
                  title="Скопировать ссылку"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <button
                onClick={onLeaveJam}
                className="w-full py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Покинуть Jam сессию
              </button>
            </div>
          </div>
        ) : (
          /* Create New Jam Session */
          <div className="space-y-4 text-center py-2">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-cyan-500/20 to-blue-500/20 border border-cyan-500/30 flex items-center justify-center text-[#00e5ff] mx-auto shadow-xl">
              <Radio className="w-8 h-8" />
            </div>

            <div>
              <h4 className="text-sm font-bold text-white">Включите один трек с друзьями</h4>
              <p className="text-xs text-[#909499] max-w-xs mx-auto mt-1 leading-relaxed">
                Отправьте ссылку другу или в чат. Музыка будет играть синхронно у всех участников секунда в секунду!
              </p>
            </div>

            <button
              onClick={() => {
                haptic.medium();
                onStartJam();
              }}
              className="w-full py-3 bg-gradient-to-r from-[#00e5ff] to-blue-600 text-black font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-lg active:scale-98 flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 fill-black" />
              Создать комнату Jam
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
