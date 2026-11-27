import React from 'react';
import { X, Clock, Moon, Check, BellOff } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';

interface SleepTimerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({ isOpen, onClose }) => {
  const { sleepTimerMinutes, sleepTimerEndTime, setSleepTimer } = usePlayerStore();
  const { haptic } = useTelegram();

  if (!isOpen) return null;

  const TIMER_OPTIONS = [
    { label: '5 минут', value: 5 },
    { label: '15 минут', value: 15 },
    { label: '30 минут', value: 30 },
    { label: '45 минут', value: 45 },
    { label: '60 минут (1 час)', value: 60 },
    { label: 'В конце этого трека', value: -1 },
  ];

  const handleSelect = (val: number) => {
    haptic.medium();
    setSleepTimer(val);
    onClose();
  };

  const handleDisable = () => {
    haptic.light();
    setSleepTimer(null);
    onClose();
  };

  const getRemainingMinutes = () => {
    if (sleepTimerMinutes === -1) return 'В конце трека';
    if (!sleepTimerEndTime) return null;
    const diff = Math.max(0, Math.ceil((sleepTimerEndTime - Date.now()) / 60000));
    return `${diff} мин`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[#1c1c1e] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-[#333336] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2d2d2e] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#6366f1] to-[#a855f7] flex items-center justify-center text-white shadow-md">
              <Moon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Таймер сна</h3>
              <p className="text-xs text-[#909499]">Музыка плавно остановится</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#909499] hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Status if Active */}
        {sleepTimerMinutes !== null && (
          <div className="bg-indigo-500/15 border border-indigo-500/30 rounded-xl p-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-indigo-300 font-semibold">
              <Clock className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Осталось: {getRemainingMinutes()}</span>
            </div>
            <button
              onClick={handleDisable}
              className="text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1 active:scale-95"
            >
              <BellOff className="w-3.5 h-3.5" />
              Выключить
            </button>
          </div>
        )}

        {/* Options List */}
        <div className="space-y-1.5">
          {TIMER_OPTIONS.map((opt) => {
            const isSelected = sleepTimerMinutes === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => handleSelect(opt.value)}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[#00e5ff] text-black shadow-lg shadow-[#00e5ff]/20'
                    : 'bg-[#242426] text-white hover:bg-[#2c2c30] border border-[#333336]'
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="w-4 h-4 text-black stroke-[3]" />}
              </button>
            );
          })}
        </div>

        {sleepTimerMinutes !== null && (
          <button
            onClick={handleDisable}
            className="w-full py-2.5 text-center text-xs text-rose-400 hover:text-rose-300 font-semibold"
          >
            Сбросить таймер
          </button>
        )}
      </div>
    </div>
  );
};
