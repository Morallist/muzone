import React, { useState, useEffect } from 'react';
import { Sliders, X, Flame, RotateCcw } from 'lucide-react';
import { audioEngine, EQUALIZER_PRESETS, isMobileDevice } from '../../services/audioEngine';
import { useTelegram } from '../../hooks/useTelegram';

interface EqualizerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EqualizerModal: React.FC<EqualizerModalProps> = ({ isOpen, onClose }) => {
  const { haptic, showBackButton, hideBackButton } = useTelegram();

  const [activePreset, setActivePreset] = useState<string>(audioEngine.currentPresetId);
  const [bass, setBass] = useState<number>(audioEngine.customBass);
  const [mid, setMid] = useState<number>(audioEngine.customMid);
  const [treble, setTreble] = useState<number>(audioEngine.customTreble);

  useEffect(() => {
    if (isOpen) {
      setActivePreset(audioEngine.currentPresetId);
      setBass(audioEngine.customBass);
      setMid(audioEngine.customMid);
      setTreble(audioEngine.customTreble);

      try {
        window.history.pushState({ muzone_modal: 'equalizer' }, '');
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

  const handleSelectPreset = (presetId: string) => {
    haptic.selection();
    setActivePreset(presetId);
    audioEngine.setPreset(presetId);
    const preset = EQUALIZER_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setBass(preset.bass);
      setMid(preset.mid);
      setTreble(preset.treble);
    }
  };

  const handleBassChange = (val: number) => {
    setBass(val);
    setActivePreset('custom');
    audioEngine.setBands(val, mid, treble);
  };

  const handleMidChange = (val: number) => {
    setMid(val);
    setActivePreset('custom');
    audioEngine.setBands(bass, val, treble);
  };

  const handleTrebleChange = (val: number) => {
    setTreble(val);
    setActivePreset('custom');
    audioEngine.setBands(bass, mid, val);
  };

  const handleReset = () => {
    haptic.medium();
    handleSelectPreset('flat');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-[#18191d] border border-[#2d2d32] rounded-t-3xl sm:rounded-2xl w-full max-w-md p-5 relative shadow-2xl text-white space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2d2d32] pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-[#00e5ff] flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">Эквалайзер & Bass Booster</h3>
              <p className="text-[11px] text-[#909499]">Настройка звука и баса под акустику</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full text-[#909499] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isMobileDevice() && (
          <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-xl p-3 text-[12px] text-cyan-300 leading-snug">
            ✨ <b>Режим мобильных устройств:</b> аудио воспроизводится в чистом студийном качестве напрямую для непрерывной работы в фоне и на заблокированном экране.
          </div>
        )}

        {/* Presets Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#909499] uppercase tracking-wider">
              Готовые пресеты:
            </span>
            <button
              onClick={handleReset}
              className="text-[11px] text-[#00e5ff] hover:underline flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Сброс
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {EQUALIZER_PRESETS.map((p) => {
              const isSelected = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => handleSelectPreset(p.id)}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all active:scale-98 ${
                    isSelected
                      ? 'bg-cyan-500/20 border-cyan-500 text-white font-bold shadow-md shadow-cyan-500/10'
                      : 'bg-[#212226] border-transparent text-white/80 hover:bg-[#28292e]'
                  }`}
                >
                  <span className="text-lg leading-none">{p.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs truncate font-semibold">{p.name}</p>
                    <p className="text-[10px] text-[#909499] leading-tight line-clamp-1 mt-0.5">
                      {p.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Sliders */}
        <div className="bg-[#202126] border border-[#2c2d33] rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              Ручная настройка полос:
            </span>
            <span className="text-[11px] text-cyan-400 font-mono">
              {activePreset === 'custom' ? 'Пользовательский' : 'Пресет'}
            </span>
          </div>

          {/* Bass Band */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-white flex items-center gap-1">
                <span className="text-amber-400 font-bold">Низ / Саб-бас (80-120 Гц)</span>
              </span>
              <span className={`font-mono ${bass > 0 ? 'text-amber-400 font-bold' : 'text-[#909499]'}`}>
                {bass > 0 ? `+${bass} dB` : `${bass} dB`}
              </span>
            </div>
            <input
              type="range"
              min="-10"
              max="12"
              step="1"
              value={bass}
              onChange={(e) => handleBassChange(parseInt(e.target.value, 10))}
              className="w-full accent-[#00e5ff] cursor-pointer"
            />
          </div>

          {/* Mid Band */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-white">Середина / Голос (1.5 кГц)</span>
              <span className={`font-mono ${mid > 0 ? 'text-cyan-400 font-bold' : 'text-[#909499]'}`}>
                {mid > 0 ? `+${mid} dB` : `${mid} dB`}
              </span>
            </div>
            <input
              type="range"
              min="-10"
              max="10"
              step="1"
              value={mid}
              onChange={(e) => handleMidChange(parseInt(e.target.value, 10))}
              className="w-full accent-[#00e5ff] cursor-pointer"
            />
          </div>

          {/* Treble Band */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-white">Высокие / Тарелки (6 кГц)</span>
              <span className={`font-mono ${treble > 0 ? 'text-purple-400 font-bold' : 'text-[#909499]'}`}>
                {treble > 0 ? `+${treble} dB` : `${treble} dB`}
              </span>
            </div>
            <input
              type="range"
              min="-10"
              max="10"
              step="1"
              value={treble}
              onChange={(e) => handleTrebleChange(parseInt(e.target.value, 10))}
              className="w-full accent-[#00e5ff] cursor-pointer"
            />
          </div>
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="w-full py-3 bg-[#00e5ff] hover:bg-[#33ebff] text-black font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-lg active:scale-98 transition-all"
        >
          Применить настройки
        </button>
      </div>
    </div>
  );
};
