import React, { useState } from 'react';
import {
  X,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  Copy,
  Link as LinkIcon,
  FileText,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';
import { api, apiFetch } from '../../services/api';
import { Track } from '../../types/music';

interface VkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VkImportModal: React.FC<VkImportModalProps> = ({ isOpen, onClose }) => {
  const { toggleLike, isFavorite, addFavoriteTracks } = usePlayerStore();
  const { haptic } = useTelegram();

  const [activeTab, setActiveTab] = useState<'link' | 'text'>('link');
  const [profileUrl, setProfileUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [importedTracks, setImportedTracks] = useState<Track[]>([]);
  const [privateError, setPrivateError] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!isOpen) return null;

  // Парсинг строк треков
  const parseLines = (text: string): string[] => {
    return text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 2 && !line.startsWith('#') && !line.startsWith('//'));
  };

  const handlePasteUrl = async () => {
    haptic.light();
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText) {
          setProfileUrl(clipText.trim());
        }
      }
    } catch {}
  };

  const handlePasteText = async () => {
    haptic.light();
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText) {
          setRawText(clipText);
        }
      }
    } catch {}
  };

  // 1. Импорт по ссылке на профиль / плейлист
  const handleImportByUrl = async () => {
    const cleanUrl = profileUrl.trim();
    if (!cleanUrl) return;

    haptic.medium();
    setImporting(true);
    setPrivateError(null);
    setImportedTracks([]);

    try {
      const res = await apiFetch('/api/vk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl }),
      });

      const data = await res.json();

      if (data.ok && data.tracks && data.tracks.length > 0) {
        addFavoriteTracks(data.tracks);
        setImportedTracks(data.tracks);
        setProgress({ current: data.tracks.length, total: data.totalFound || data.tracks.length });
        haptic.success();
      } else if (data.isPrivate) {
        setPrivateError(data.message || data.error);
        haptic.medium();
      } else {
        setPrivateError(data.error || 'Не удалось найти треки по указанной ссылке.');
        haptic.medium();
      }
    } catch (err) {
      setPrivateError('Ошибка соединения с сервером импорта.');
      haptic.medium();
    } finally {
      setImporting(false);
    }
  };

  // 2. Импорт по текстовому списку треков
  const handleImportByText = async () => {
    const lines = parseLines(rawText);
    if (lines.length === 0) return;

    haptic.medium();
    setImporting(true);
    setProgress({ current: 0, total: lines.length });
    setImportedTracks([]);
    setPrivateError(null);

    const foundList: Track[] = [];
    const batchSize = 3;

    for (let i = 0; i < lines.length; i += batchSize) {
      const batch = lines.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map(async (query) => {
          const cleanQuery = query.replace(/^\d+[\.\)\s\-]+/, '').trim();
          const tracks = await api.search(cleanQuery);
          return tracks.length > 0 ? tracks[0] : null;
        })
      );

      for (const res of results) {
        if (res.status === 'fulfilled' && res.value) {
          const track = res.value;
          if (!isFavorite(track.id)) {
            toggleLike(track);
          }
          foundList.push(track);
        }
      }

      setProgress({
        current: Math.min(i + batchSize, lines.length),
        total: lines.length,
      });
    }

    setImportedTracks(foundList);
    setImporting(false);
    haptic.heavy();
  };

  const exportScript = `javascript:(function(){const rows=Array.from(document.querySelectorAll('.audio_row')).map(r=>{const a=r.querySelector('.audio_row__performer')?.innerText||'';const t=r.querySelector('.audio_row__title_inner')?.innerText||'';return a&&t?\`\${a} - \${t}\`:'';}).filter(Boolean);if(!rows.length){alert('Откройте страницу музыки в VK!');return;}const text=rows.join('\\n');navigator.clipboard.writeText(text).then(()=>{alert(\`Скопировано \${rows.length} треков! Вставьте их в MuzOne.\`);});})();`;

  const handleCopyScript = () => {
    haptic.light();
    navigator.clipboard.writeText(exportScript);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#1c1c1e] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-[#333336] shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2d2d2e] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#0077ff] to-[#4da3ff] flex items-center justify-center text-white font-bold text-xs shadow-md">
              VK
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white leading-tight">Импорт музыки из VK</h3>
              <p className="text-xs text-[#909499]">Перенесите аудиозаписи в MuzOne</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#909499] hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status: Results Mode */}
        {importedTracks.length > 0 && !importing ? (
          <div className="space-y-4 py-2">
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-2xl p-4 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h4 className="text-base font-bold text-white">Импорт успешно завершён!</h4>
              <p className="text-xs text-[#909499]">
                Найдено и добавлено в «Мои треки»:{' '}
                <span className="text-emerald-400 font-bold">{importedTracks.length}</span> треков.
              </p>
            </div>

            <button
              onClick={() => {
                onClose();
                setImportedTracks([]);
                setProfileUrl('');
                setRawText('');
              }}
              className="w-full bg-[#00e5ff] hover:bg-[#00cce6] text-black font-extrabold py-3.5 rounded-xl transition-all shadow-lg text-sm"
            >
              Слушать добавленные треки
            </button>
          </div>
        ) : (
          <>
            {/* Tab Switcher */}
            <div className="flex bg-[#242426] p-1 rounded-xl border border-[#333336]">
              <button
                onClick={() => {
                  setActiveTab('link');
                  setPrivateError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'link'
                    ? 'bg-[#00e5ff] text-black shadow-sm font-bold'
                    : 'text-[#909499] hover:text-white'
                }`}
              >
                <LinkIcon className="w-3.5 h-3.5" />
                По ссылке на профиль
              </button>
              <button
                onClick={() => {
                  setActiveTab('text');
                  setPrivateError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'text'
                    ? 'bg-[#00e5ff] text-black shadow-sm font-bold'
                    : 'text-[#909499] hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Списком треков
              </button>
            </div>

            {/* TAB 1: By URL */}
            {activeTab === 'link' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#909499]">
                      Ссылка на профиль или плейлист VK
                    </label>
                    <button
                      onClick={handlePasteUrl}
                      className="text-xs text-[#00e5ff] hover:underline font-medium flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Вставить
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      value={profileUrl}
                      onChange={(e) => setProfileUrl(e.target.value)}
                      disabled={importing}
                      placeholder="vk.com/id715968099 или плейлист"
                      className="w-full bg-[#242426] border border-[#333336] rounded-xl px-3.5 py-3 text-sm text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff] transition-colors"
                    />
                  </div>
                </div>

                {/* Private Account Warning & Guidance */}
                {privateError && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 space-y-2 text-xs text-amber-200">
                    <div className="flex items-start gap-2">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-white text-[13px]">Аудиозаписи скрыты настройками VK</p>
                        <p className="text-[#c4c7cc] mt-1 leading-relaxed">
                          VK не даёт список музыки гостям без авторизации. Чтобы перенести музыку:
                        </p>
                      </div>
                    </div>
                    <div className="bg-black/30 rounded-lg p-2.5 space-y-1.5 text-[11px] text-[#b0b3b8]">
                      <div>
                        <strong className="text-white">Способ 1 (быстрый):</strong> В приложении VK откройте{' '}
                        <span className="text-amber-300">Настройки ➔ Приватность ➔ Кто видит список моих аудиозаписей ➔ Все пользователи</span>, затем нажмите кнопку импорта повторно.
                      </div>
                      <div>
                        <strong className="text-white">Способ 2 (плейлист):</strong> Откройте плейлист в VK ➔ «Поделиться» ➔ скопируйте ссылку и вставьте сюда.
                      </div>
                      <div>
                        <strong className="text-white">Способ 3:</strong> Переключитесь на вкладку{' '}
                        <span
                          onClick={() => setActiveTab('text')}
                          className="text-[#00e5ff] cursor-pointer underline font-semibold"
                        >
                          «Списком треков»
                        </span>{' '}
                        и скопируйте треки скриптом в 1 клик.
                      </div>
                    </div>
                  </div>
                )}

                {/* Import Action */}
                <button
                  onClick={handleImportByUrl}
                  disabled={importing || !profileUrl.trim()}
                  className={`w-full font-bold py-3.5 rounded-xl transition-all shadow-lg text-sm flex items-center justify-center gap-2 ${
                    importing || !profileUrl.trim()
                      ? 'bg-[#333336] text-[#71757a] cursor-not-allowed'
                      : 'bg-[#00e5ff] hover:bg-[#00cce6] text-black active:scale-[0.98]'
                  }`}
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-black" />
                      Получаем аудиозаписи из VK...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Импортировать в MuzOne
                    </>
                  )}
                </button>
              </div>
            )}

            {/* TAB 2: By Text List */}
            {activeTab === 'text' && (
              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#909499] uppercase tracking-wider">
                      Список треков (Артист - Название)
                    </label>
                    <button
                      onClick={handlePasteText}
                      className="text-xs text-[#00e5ff] hover:underline font-medium flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Вставить из буфера
                    </button>
                  </div>

                  <textarea
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    disabled={importing}
                    rows={6}
                    placeholder={`Вставьте названия песен (по одной на строке):\n\nMiyagi & Эндшпиль - Captain\nMACAN - ASPHALT 8\nГио Пика, Кравц - Где прошла ты\nБаста - Сансара`}
                    className="w-full bg-[#242426] border border-[#333336] rounded-xl p-3 text-sm text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff] transition-colors resize-none font-mono text-xs leading-relaxed"
                  />

                  {rawText && (
                    <div className="flex items-center justify-between text-xs text-[#909499] px-1">
                      <span>Обнаружено строк: {parseLines(rawText).length}</span>
                      <button onClick={() => setRawText('')} className="text-red-400 hover:underline">
                        Очистить
                      </button>
                    </div>
                  )}
                </div>

                {/* Progress Bar during Import */}
                {importing && (
                  <div className="space-y-2 bg-[#242426] border border-[#333336] p-4 rounded-xl">
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 text-[#00e5ff] animate-spin" />
                        Ищем и переносим треки в MuzOne...
                      </span>
                      <span className="text-[#00e5ff]">
                        {progress.current} / {progress.total}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-black/40 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#00e5ff] to-[#0099ff] transition-all duration-300"
                        style={{
                          width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Action Button */}
                <button
                  onClick={handleImportByText}
                  disabled={importing || parseLines(rawText).length === 0}
                  className={`w-full font-bold py-3.5 rounded-xl transition-all shadow-lg text-sm flex items-center justify-center gap-2 ${
                    importing || parseLines(rawText).length === 0
                      ? 'bg-[#333336] text-[#71757a] cursor-not-allowed'
                      : 'bg-[#00e5ff] hover:bg-[#00cce6] text-black active:scale-[0.98]'
                  }`}
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-black" />
                      Переносим музыку...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Перенести в MuzOne ({parseLines(rawText).length} треков)
                    </>
                  )}
                </button>

                {/* How to copy 100 tracks in 1 click spoiler */}
                <div className="border-t border-[#2d2d2e] pt-3">
                  <button
                    onClick={() => setShowInstructions(!showInstructions)}
                    className="text-xs text-[#909499] hover:text-white transition-colors flex items-center gap-1.5 font-medium"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[#00e5ff]" />
                    Как скопировать все аудиозаписи VK за 5 секунд?
                    <ArrowRight
                      className={`w-3 h-3 transition-transform ${showInstructions ? 'rotate-90' : ''}`}
                    />
                  </button>

                  {showInstructions && (
                    <div className="mt-3 bg-[#242426] p-3.5 rounded-xl text-xs space-y-2.5 text-[#b0b3b8] border border-[#333336]">
                      <p className="font-semibold text-white">Экспресс-способ через браузер:</p>
                      <ol className="list-decimal list-inside space-y-1 pl-1 text-[11px]">
                        <li>Откройте страницу «Музыка» в VK.</li>
                        <li>Нажмите кнопку ниже, чтобы скопировать скрипт авто-сборщика:</li>
                      </ol>
                      <div className="flex gap-2">
                        <button
                          onClick={handleCopyScript}
                          className="bg-[#00e5ff] text-black px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 active:scale-95 transition-transform"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedCode ? '✓ Скрипт скопирован!' : 'Скопировать 1-клик скрипт'}
                        </button>
                      </div>
                      <ol start={3} className="list-decimal list-inside space-y-1 pl-1 text-[11px]">
                        <li>Вставьте скрипт в адресную строку или консоль браузера (F12) и нажмите Enter.</li>
                        <li>Все названия ваших треков скопируются в буфер обмена!</li>
                        <li>Вернитесь сюда и нажмите «Вставить из буфера».</li>
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
