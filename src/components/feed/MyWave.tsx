import React, { useState } from 'react';
import {
  Sparkles,
  Play,
  Pause,
  X,
  Flame,
  Moon,
  Zap,
  CloudRain,
  Sliders,
  Radio,
} from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram, resolveTelegramUser } from '../../hooks/useTelegram';
import {
  VibeFilterSettings,
  extractUserTopArtists,
} from '../../services/recommendations';

const DEFAULT_SETTINGS: VibeFilterSettings = {
  mood: 'energetic',
  character: 'taste',
  language: 'all',
  era: '2026',
};

const QUICK_MOODS = [
  { id: 'taste', label: 'Мой вкус', icon: Sparkles, desc: 'Умный персональный микс', gradient: 'from-cyan-400 via-blue-500 to-indigo-600', glow: 'rgba(34,211,238,0.5)' },
  { id: 'energetic', label: 'Бодрое', icon: Zap, desc: 'Драйв, энергия и спорт', gradient: 'from-amber-400 to-orange-500', glow: 'rgba(251,191,36,0.5)' },
  { id: 'drive', label: 'В тачку', icon: Flame, desc: 'Плотный бас и 808', gradient: 'from-rose-500 via-red-500 to-purple-600', glow: 'rgba(244,63,94,0.5)' },
  { id: 'chill', label: 'Чилл', icon: Moon, desc: 'Релакс, лаунж и уют', gradient: 'from-blue-400 via-indigo-500 to-cyan-400', glow: 'rgba(99,102,241,0.5)' },
  { id: 'lyric', label: 'Лирика', icon: CloudRain, desc: 'Душевная романтика', gradient: 'from-purple-400 to-pink-600', glow: 'rgba(192,132,252,0.5)' },
  { id: 'party', label: 'Тусовка', icon: Sparkles, desc: 'Клубный кач и бэнгеры', gradient: 'from-fuchsia-500 to-rose-500', glow: 'rgba(217,70,239,0.5)' },
];

const LANGUAGES = [
  { id: 'all', label: '🔀 Все языки' },
  { id: 'ru', label: '🇷🇺 Только русские треки' },
  { id: 'en', label: '🌍 Мировые хиты' },
];

const ERAS = [
  { id: '2026', label: 'Хиты 2026' },
  { id: '2020s', label: '2020-е' },
  { id: '2010s', label: '2010-е' },
  { id: '2000s', label: '2000-е' },
  { id: 'retro', label: 'Ретро / 90-е' },
];

export const MyWave: React.FC = () => {
  const {
    isPlaying,
    togglePlay,
    favoriteTracks,
    isWaveActive,
    waveMood,
    isWaveLoading,
    startWave,
    setWaveMood,
  } = usePlayerStore();

  const { haptic } = useTelegram();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const getWaveStorageKey = () => {
    try {
      const tgUser = resolveTelegramUser();
      if (tgUser?.id) return `muzone_wave_${tgUser.id}`;
    } catch {}
    return 'muzone_wave_guest';
  };

  const [settings, setSettings] = useState<VibeFilterSettings>(() => {
    try {
      const key = getWaveStorageKey();
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const saveSettings = (newSettings: VibeFilterSettings) => {
    setSettings(newSettings);
    try {
      const key = getWaveStorageKey();
      localStorage.setItem(key, JSON.stringify(newSettings));
    } catch {}
  };

  // Извлечение топ-артистов пользователя
  const userTopArtists = extractUserTopArtists(favoriteTracks).slice(0, 3);
  const activeMoodObj = QUICK_MOODS.find((m) => m.id === (waveMood || 'taste')) || QUICK_MOODS[0];

  const handlePlayWave = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.medium();

    if (isWaveActive) {
      togglePlay();
    } else {
      startWave(waveMood || 'taste');
    }
  };

  const handleSelectMood = (moodId: string) => {
    haptic.selection();
    setWaveMood(moodId);
    saveSettings({ ...settings, mood: moodId });
  };

  return (
    <>
      {/* Living Audio Wave Hero Card */}
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#070913] via-[#0d1326] to-[#070b18] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-white select-none border border-cyan-500/25 group transition-all duration-300">
        {/* Dynamic Multi-layered Ambient Glows */}
        <div
          className="absolute -right-12 -top-12 w-64 h-64 rounded-full blur-[100px] pointer-events-none transition-all duration-700 opacity-40"
          style={{ background: activeMoodObj.glow }}
        />
        <div className="absolute -left-12 -bottom-12 w-56 h-56 rounded-full bg-blue-600/20 blur-[90px] pointer-events-none" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full bg-cyan-500/10 blur-[80px] pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center">
          {/* Header Row: Status badge & Settings pill */}
          <div className="w-full flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 backdrop-blur-xl shadow-sm">
              <span className="relative flex h-2 w-2">
                {isWaveActive && isPlaying && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                )}
                <span className={`relative inline-flex rounded-full h-2 w-2 ${isWaveActive && isPlaying ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,1)]' : 'bg-white/40'}`}></span>
              </span>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-300 flex items-center gap-1">
                <Radio className="w-3 h-3 text-cyan-400" />
                {isWaveActive && isPlaying ? 'Волна играет онлайн' : 'Моя Волна • Умный поток'}
              </span>
            </div>

            <button
              onClick={() => {
                haptic.light();
                setIsModalOpen(true);
              }}
              className="flex items-center gap-1.5 text-[11px] bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-xl px-2.5 py-1 rounded-full text-white/80 font-semibold transition-all border border-white/10 active:scale-95 shadow-sm"
            >
              <Sliders className="w-3 h-3 text-cyan-300" />
              <span>Тюнинг</span>
            </button>
          </div>

          {/* Central Living Sonic Orb / Pulsing Core */}
          <div className="relative my-2 flex items-center justify-center">
            {/* Ambient Soundwave Rings when Playing */}
            {isWaveActive && isPlaying && (
              <>
                <div className="absolute w-36 h-36 rounded-full border border-cyan-400/20 animate-ping opacity-25 pointer-events-none" />
                <div className="absolute w-44 h-44 rounded-full border border-blue-500/15 animate-pulse opacity-40 pointer-events-none" />
              </>
            )}

            {/* Glowing Orb Background */}
            <div
              className={`relative w-28 h-28 rounded-full p-1.5 flex items-center justify-center shadow-[0_0_40px_rgba(34,211,238,0.35)] transition-all duration-500 ${
                isWaveActive && isPlaying ? 'scale-105' : 'hover:scale-102'
              }`}
              style={{
                background: `linear-gradient(135deg, rgba(34,211,238,0.4), rgba(99,102,241,0.4), rgba(217,70,239,0.3))`,
              }}
            >
              <button
                onClick={handlePlayWave}
                disabled={isWaveLoading}
                aria-label={isWaveActive && isPlaying ? 'Пауза' : 'Включить Мою Волну'}
                className={`w-full h-full rounded-full flex flex-col items-center justify-center transition-all duration-300 shadow-2xl active:scale-90 ${
                  isWaveActive && isPlaying
                    ? 'bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 text-black shadow-emerald-500/40'
                    : `bg-gradient-to-br ${activeMoodObj.gradient} text-white hover:brightness-110 shadow-cyan-500/30`
                }`}
              >
                {isWaveLoading ? (
                  <div className="w-7 h-7 border-3 border-current border-t-transparent rounded-full animate-spin" />
                ) : isWaveActive && isPlaying ? (
                  <>
                    <Pause className="w-7 h-7 fill-current mb-0.5" />
                    <div className="flex items-end gap-0.5 h-2.5">
                      <span className="w-0.5 bg-black rounded-full animate-eq-1" />
                      <span className="w-0.5 bg-black rounded-full animate-eq-2" />
                      <span className="w-0.5 bg-black rounded-full animate-eq-3" />
                      <span className="w-0.5 bg-black rounded-full animate-eq-1" />
                    </div>
                  </>
                ) : (
                  <>
                    <Play className="w-8 h-8 fill-current ml-1 drop-shadow-md" />
                    <span className="text-[10px] font-black uppercase tracking-wider mt-0.5 opacity-90">
                      Старт
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Title & Personalized Subtitle */}
          <h2 className="text-lg font-black text-white tracking-tight mt-1 mb-0.5">
            {activeMoodObj.label} • {activeMoodObj.desc}
          </h2>
          <p className="text-[11px] text-white/55 font-medium max-w-xs truncate">
            {userTopArtists.length > 0
              ? `На основе: ${userTopArtists.map((a) => a.artist).join(', ')}`
              : 'Умный Hi-Fi алгоритм подстраивается под каждую песню'}
          </p>

          {/* Quick Vibe Pill Selectors (Click to switch mood instantly) */}
          <div className="w-full mt-4 pt-3 border-t border-white/[0.08]">
            <div className="flex items-center justify-between text-[11px] font-bold text-white/50 mb-2 px-1">
              <span>Быстрый выбор вайба:</span>
              <span className="text-[10px] text-cyan-400">Бесконечный поток ∞</span>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-2 px-2">
              {QUICK_MOODS.map((m) => {
                const Icon = m.icon;
                const isSelected = (waveMood || 'taste') === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => handleSelectMood(m.id)}
                    className={`flex items-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-bold whitespace-nowrap transition-all duration-200 active:scale-95 shadow-sm flex-shrink-0 ${
                      isSelected
                        ? 'bg-cyan-500/25 border border-cyan-400/60 text-white shadow-[0_0_12px_rgba(34,211,238,0.35)]'
                        : 'bg-white/[0.05] border border-white/[0.08] text-white/60 hover:text-white hover:bg-white/[0.09]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-cyan-300' : 'text-white/40'}`} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Advanced Wave Tuning Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-[#0b0c10]/95 border border-white/[0.1] rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-[0_25px_60px_rgba(0,0,0,0.9)] text-white backdrop-blur-2xl">
            {/* Modal Header */}
            <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-cyan-400" />
                <h3 className="font-bold text-base tracking-tight">Тонкая настройка Моей Волны</h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 overflow-y-auto space-y-5 text-sm native-scroll">
              {/* 1. Language Section */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">
                  Язык треков:
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {LANGUAGES.map((l) => {
                    const isSelected = settings.language === l.id;
                    return (
                      <button
                        key={l.id}
                        onClick={() => {
                          haptic.selection();
                          saveSettings({ ...settings, language: l.id });
                        }}
                        className={`flex items-center justify-between p-2.5 rounded-xl border text-left transition-all active:scale-98 ${
                          isSelected
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-white font-bold shadow-md shadow-cyan-500/15'
                            : 'bg-white/[0.04] border-white/[0.06] text-white/80 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="text-xs">{l.label}</span>
                        {isSelected && <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,1)]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Era Section */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">
                  Эпоха музыки:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ERAS.map((e) => {
                    const isSelected = settings.era === e.id;
                    return (
                      <button
                        key={e.id}
                        onClick={() => {
                          haptic.selection();
                          saveSettings({ ...settings, era: e.id });
                        }}
                        className={`flex items-center justify-between p-2.5 rounded-xl border text-left transition-all active:scale-98 ${
                          isSelected
                            ? 'bg-blue-500/20 border-blue-400/50 text-white font-bold shadow-md shadow-blue-500/15'
                            : 'bg-white/[0.04] border-white/[0.06] text-white/80 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="text-xs">{e.label}</span>
                        {isSelected && <span className="w-2 h-2 rounded-full bg-blue-400 shadow-[0_0_6px_rgba(96,165,250,1)]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action Button */}
              <button
                onClick={() => {
                  haptic.medium();
                  setIsModalOpen(false);
                  startWave(waveMood || 'taste');
                }}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-600 font-bold text-sm shadow-xl shadow-cyan-500/25 active:scale-95 transition-all text-white"
              >
                Применить и перезапустить Волну
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
