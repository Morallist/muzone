import React, { useState } from 'react';
import { X, FolderPlus, Plus, Check, Music } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';
import { Track } from '../../types/music';

interface AddToPlaylistModalProps {
  isOpen: boolean;
  track: Track | null;
  onClose: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({ isOpen, track, onClose }) => {
  const { customPlaylists, createPlaylist, addTrackToPlaylist, removeTrackFromPlaylist } = usePlayerStore();
  const { haptic } = useTelegram();

  const [newTitle, setNewTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  if (!isOpen || !track) return null;

  const handleToggleInPlaylist = (playlistId: string) => {
    haptic.selection();
    const pl = customPlaylists.find((p) => p.id === playlistId);
    if (!pl) return;

    const inPlaylist = pl.tracks.some((t) => t.id === track.id);
    if (inPlaylist) {
      removeTrackFromPlaylist(playlistId, track.id);
    } else {
      addTrackToPlaylist(playlistId, track);
      haptic.success();
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    haptic.medium();
    createPlaylist(newTitle.trim());
    setNewTitle('');
    setIsCreating(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[#1c1c1e] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-[#333336] shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2d2d2e] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#00e5ff] to-[#0077ff] flex items-center justify-center text-black font-bold shadow-md">
              <FolderPlus className="w-4 h-4 text-black" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">В плейлист</h3>
              <p className="text-xs text-[#909499] truncate">
                {track.artist} - {track.title}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#909499] hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Create New Playlist Box */}
        {isCreating ? (
          <form onSubmit={handleCreate} className="space-y-2 bg-[#242426] p-3 rounded-xl border border-[#333336]">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название плейлиста..."
              className="w-full bg-[#1c1c1e] border border-[#333336] rounded-lg px-3 py-2 text-sm text-white placeholder-[#71757a] outline-none focus:border-[#00e5ff]"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="flex-1 bg-[#00e5ff] disabled:opacity-50 text-black font-bold py-2 rounded-lg text-xs"
              >
                Создать
              </button>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 bg-[#333336] text-[#909499] hover:text-white py-2 rounded-lg text-xs"
              >
                Отмена
              </button>
            </div>
          </form>
        ) : (
          <button
            onClick={() => setIsCreating(true)}
            className="w-full py-2.5 px-3 rounded-xl bg-[#242426] hover:bg-[#2c2c30] border border-dashed border-[#444] text-xs font-semibold text-[#00e5ff] flex items-center justify-center gap-1.5 active:scale-98"
          >
            <Plus className="w-4 h-4" />
            Создать новый плейлист
          </button>
        )}

        {/* Existing Playlists */}
        <div className="space-y-1.5">
          {customPlaylists.length > 0 ? (
            customPlaylists.map((pl) => {
              const inPlaylist = pl.tracks.some((t) => t.id === track.id);
              return (
                <button
                  key={pl.id}
                  onClick={() => handleToggleInPlaylist(pl.id)}
                  className={`w-full flex items-center justify-between p-3 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] ${
                    inPlaylist
                      ? 'bg-blue-600/20 border border-blue-500/40 text-white'
                      : 'bg-[#242426] text-white hover:bg-[#2c2c30] border border-[#333336]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#333336] flex items-center justify-center flex-shrink-0 text-[#909499]">
                      <Music className="w-4 h-4" />
                    </div>
                    <div className="text-left min-w-0">
                      <p className="truncate text-sm font-medium">{pl.title}</p>
                      <p className="text-[11px] text-[#909499]">{pl.tracks.length} треков</p>
                    </div>
                  </div>
                  {inPlaylist ? (
                    <div className="w-6 h-6 rounded-full bg-[#00e5ff] flex items-center justify-center text-black">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </div>
                  ) : (
                    <div className="w-6 h-6 rounded-full border border-[#444] flex items-center justify-center text-[#777]">
                      <Plus className="w-3.5 h-3.5" />
                    </div>
                  )}
                </button>
              );
            })
          ) : (
            !isCreating && (
              <p className="text-center py-4 text-xs text-[#909499]">
                У вас пока нет своих плейлистов. Нажмите «Создать новый плейлист» выше.
              </p>
            )
          )}
        </div>
      </div>
    </div>
  );
};
