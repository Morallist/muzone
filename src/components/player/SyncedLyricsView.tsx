import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Sparkles, FileText, Copy, Check, Music2 } from 'lucide-react';
import { useTelegram } from '../../hooks/useTelegram';

interface SyncedLyricsViewProps {
  syncedLyrics: string | null;
  plainLyrics: string | null;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

interface ParsedLine {
  time: number;
  text: string;
}

export const SyncedLyricsView: React.FC<SyncedLyricsViewProps> = ({
  syncedLyrics,
  plainLyrics,
  currentTime,
  onSeek,
}) => {
  const { haptic } = useTelegram();
  const [copied, setCopied] = useState(false);
  const [forcePlain, setForcePlain] = useState(false);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Разбор формата LRC в массив таймкодов и строк
  const parsedLines = useMemo<ParsedLine[]>(() => {
    if (!syncedLyrics) return [];

    const lines: ParsedLine[] = [];
    const regex = /\[(\d{2}):(\d{2}(?:\.\d{1,3})?)\](.*)/;

    const rawLines = syncedLyrics.split('\n');
    for (const raw of rawLines) {
      const match = raw.match(regex);
      if (match) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseFloat(match[2]);
        const time = minutes * 60 + seconds;
        const text = match[3].trim();
        if (text) {
          lines.push({ time, text });
        }
      }
    }

    return lines.sort((a, b) => a.time - b.time);
  }, [syncedLyrics]);

  const hasSynced = parsedLines.length > 0 && !forcePlain;

  // Определение текущей активной строки
  const activeIndex = useMemo(() => {
    if (!hasSynced) return -1;
    let idx = -1;
    for (let i = 0; i < parsedLines.length; i++) {
      if (currentTime >= parsedLines[i].time - 0.25) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [currentTime, parsedLines, hasSynced]);

  // Плавный скролл активной строки в центр экрана
  useEffect(() => {
    if (activeLineRef.current && containerRef.current && hasSynced) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, hasSynced]);

  const handleCopy = () => {
    const textToCopy = plainLyrics || parsedLines.map((l) => l.text).join('\n');
    if (!textToCopy) return;
    haptic.light();
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLineClick = (lineTime: number) => {
    haptic.medium();
    onSeek(lineTime);
  };

  return (
    <div className="flex flex-col h-full relative select-none">
      {/* Top Bar for Lyrics */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10 px-2 flex-shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
          {hasSynced ? (
            <>
              <Sparkles className="w-3.5 h-3.5 animate-pulse text-cyan-300" />
              <span>Караоке • Синхронный текст</span>
            </>
          ) : (
            <>
              <FileText className="w-3.5 h-3.5 text-white/70" />
              <span>Текст песни</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {parsedLines.length > 0 && (
            <button
              onClick={() => {
                haptic.selection();
                setForcePlain(!forcePlain);
              }}
              className="text-[11px] bg-white/10 hover:bg-white/20 text-white/80 px-2.5 py-1 rounded-lg transition-all"
            >
              {forcePlain ? 'Включить караоке' : 'Обычный текст'}
            </button>
          )}

          <button
            onClick={handleCopy}
            className="flex items-center gap-1 text-[11px] bg-white/10 hover:bg-white/20 text-white/80 px-2 py-1 rounded-lg transition-all"
            title="Скопировать текст"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400 font-semibold">Скопировано</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Копия</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Lyrics Scrollable Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-4 py-8 space-y-5 scrollbar-none text-center"
      >
        {hasSynced ? (
          parsedLines.map((line, i) => {
            const isActive = i === activeIndex;
            const isPast = i < activeIndex;

            return (
              <div
                key={`${line.time}-${i}`}
                ref={isActive ? activeLineRef : null}
                onClick={() => handleLineClick(line.time)}
                className={`cursor-pointer transition-all duration-300 leading-relaxed font-bold rounded-xl px-3 py-2 ${
                  isActive
                    ? 'text-white text-xl md:text-2xl scale-105 bg-cyan-500/15 text-cyan-200 drop-shadow-[0_0_15px_rgba(0,229,255,0.4)]'
                    : isPast
                    ? 'text-white/40 text-base hover:text-white/70'
                    : 'text-white/50 text-base hover:text-white/80'
                }`}
              >
                {line.text}
              </div>
            );
          })
        ) : plainLyrics ? (
          <div className="text-white/80 text-sm md:text-base leading-relaxed whitespace-pre-line font-medium text-left px-2">
            {plainLyrics}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-white/50 space-y-2 py-16">
            <Music2 className="w-8 h-8 opacity-40 text-cyan-400" />
            <p className="text-xs">Загрузка текста песни...</p>
          </div>
        )}
      </div>
    </div>
  );
};
