// Web Audio API Engine: Equalizer, Bass Booster, and Live Audio Visualizer

export interface EqualizerPreset {
  id: string;
  name: string;
  icon: string;
  description: string;
  bass: number; // dB (-12 to +12)
  mid: number; // dB (-12 to +12)
  treble: number; // dB (-12 to +12)
}

export const EQUALIZER_PRESETS: EqualizerPreset[] = [
  {
    id: 'flat',
    name: 'Чистый звук',
    icon: '✨',
    description: 'Оригинальное студийное звучание без окраски',
    bass: 0,
    mid: 0,
    treble: 0,
  },
  {
    id: 'bass_boost',
    name: 'Плотный Бас (Авто / Фонк)',
    icon: '🔥',
    description: 'Максимальный саб-бас и 808 для тачки и акустики',
    bass: 8,
    mid: -1,
    treble: 2,
  },
  {
    id: 'club',
    name: 'Клубный Движ',
    icon: '💃',
    description: 'Качающая бочка и яркие тарелки для танцев',
    bass: 6,
    mid: 1,
    treble: 5,
  },
  {
    id: 'vocal',
    name: 'Вокал и Лирика',
    icon: '🎤',
    description: 'Четкий разборчивый голос, выделение слов исполнителя',
    bass: -2,
    mid: 6,
    treble: 3,
  },
  {
    id: 'rock',
    name: 'Рок и Альтернатива',
    icon: '🎸',
    description: 'Плотные гитарные риффы и живой напор барабанов',
    bass: 4,
    mid: 4,
    treble: 3,
  },
  {
    id: 'chill',
    name: 'Мягкий Чилл',
    icon: '🌙',
    description: 'Теплый винтажный звук для отдыха и вечернего фона',
    bass: 3,
    mid: -2,
    treble: -2,
  },
];

export const isIOSDevice = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || '';
  const isAppleUA = /iPad|iPhone|iPod|iOS/i.test(ua);
  const isApplePlatform = /iPhone|iPad|iPod/i.test(platform);
  const isMacTouch = (platform === 'MacIntel' || /Macintosh|Mac OS X/i.test(ua)) && (navigator.maxTouchPoints || 0) > 1;
  const isAppleVendor = /Apple/i.test(navigator.vendor || '') && (navigator.maxTouchPoints || 0) > 0;
  const isTelegramIOS = /Telegram-iOS|TelegramiOS/i.test(ua);
  return isAppleUA || isApplePlatform || isMacTouch || isAppleVendor || isTelegramIOS;
};

export const isMobileDevice = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (isIOSDevice()) return true;
  const ua = navigator.userAgent || '';
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || '';
  const isAndroid = /Android/i.test(ua) || /Android/i.test(platform);
  const isMobileUA = /Mobi|Mobile|Tablet|mini/i.test(ua);
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  const isTelegram = /Telegram/i.test(ua);
  return isAndroid || (isMobileUA && hasTouch) || (isTelegram && hasTouch);
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private connectedElement: HTMLAudioElement | null = null;
  private isInitialized = false;

  public currentPresetId = 'flat';
  public customBass = 0;
  public customMid = 0;
  public customTreble = 0;

  // Инициализация при первом взаимодействии пользователя (требование браузера)
  public init(audioElement: HTMLAudioElement) {
    // ВНИМАНИЕ: На мобильных устройствах (Android и iOS / Telegram Mini App) подключение к Web Audio API
    // через createMediaElementSource приводит к тому, что при блокировке экрана или сворачивании
    // ОС приостанавливает (suspend) AudioContext и намертво глушит звук!
    // Для непрерывного воспроизведения в фоне и на заблокированном экране аудио должно
    // играть напрямую через нативный HTML5 Audio pipeline без Web Audio графа.
    if (isMobileDevice()) {
      return;
    }

    if (this.isInitialized && this.connectedElement === audioElement) return;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.connectedElement = audioElement;

      // Источник аудио
      this.sourceNode = this.ctx.createMediaElementSource(audioElement);

      // 1. Фильтр низких частот (Низ / Бас: 100 Гц)
      this.bassFilter = this.ctx.createBiquadFilter();
      this.bassFilter.type = 'lowshelf';
      this.bassFilter.frequency.value = 120;
      this.bassFilter.gain.value = 0;

      // 2. Фильтр средних частот (Середина / Голос: 1500 Гц)
      this.midFilter = this.ctx.createBiquadFilter();
      this.midFilter.type = 'peaking';
      this.midFilter.frequency.value = 1500;
      this.midFilter.Q.value = 1.0;
      this.midFilter.gain.value = 0;

      // 3. Фильтр высоких частот (Верха: 6000 Гц)
      this.trebleFilter = this.ctx.createBiquadFilter();
      this.trebleFilter.type = 'highshelf';
      this.trebleFilter.frequency.value = 6000;
      this.trebleFilter.gain.value = 0;

      // 4. Анализатор для живого визуализатора звука
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.8;

      // Соединение цепочки: Source -> Bass -> Mid -> Treble -> Analyser -> Destination
      this.sourceNode.connect(this.bassFilter);
      this.bassFilter.connect(this.midFilter);
      this.midFilter.connect(this.trebleFilter);
      this.trebleFilter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.isInitialized = true;
      this.loadSavedSettings();
    } catch (e) {
      console.warn('Web Audio API init warning (falls back to native audio):', e);
    }
  }

  public resume() {
    if (isMobileDevice()) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  // Применить пресет эквалайзера
  public setPreset(presetId: string) {
    const preset = EQUALIZER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    this.currentPresetId = presetId;
    this.setBands(preset.bass, preset.mid, preset.treble);

    try {
      localStorage.setItem('muzone_eq_preset', presetId);
    } catch {}
  }

  // Ручная регулировка полос
  public setBands(bass: number, mid: number, treble: number) {
    this.resume();
    this.customBass = bass;
    this.customMid = mid;
    this.customTreble = treble;

    if (this.bassFilter) this.bassFilter.gain.value = bass;
    if (this.midFilter) this.midFilter.gain.value = mid;
    if (this.trebleFilter) this.trebleFilter.gain.value = treble;

    try {
      localStorage.setItem(
        'muzone_eq_custom',
        JSON.stringify({ bass, mid, treble })
      );
    } catch {}
  }

  // Снять данные частот для визуализатора (0..255)
  public getVisualizerData(dataArray: any): void {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(dataArray);
    }
  }

  private loadSavedSettings() {
    try {
      const savedPreset = localStorage.getItem('muzone_eq_preset');
      if (savedPreset) {
        this.setPreset(savedPreset);
      } else {
        const custom = localStorage.getItem('muzone_eq_custom');
        if (custom) {
          const parsed = JSON.parse(custom);
          this.setBands(parsed.bass || 0, parsed.mid || 0, parsed.treble || 0);
        }
      }
    } catch {}
  }
}

export const audioEngine = new AudioEngine();
