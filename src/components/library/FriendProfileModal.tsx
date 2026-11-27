import React, { useState } from 'react';
import { Play, Shuffle, Heart, Plus, ArrowLeft, UserCheck } from 'lucide-react';
import { Track } from '../../types/music';
import { TrackItem } from '../player/TrackItem';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useTelegram } from '../../hooks/useTelegram';

export interface SharedProfile {
  userId: string;
  user: {
    id: number | string;
    firstName: string;
    lastName?: string;
    username?: string;
    photoUrl?: string;
  };
  tracks: Track[];
  updatedAt: number;
}

interface FriendProfileModalProps {
  profile: SharedProfile | null;
  onClose: () => void;
}

export const FriendProfileModal: React.FC<FriendProfileModalProps> = ({ profile, onClose }) => {
  const { haptic, showBackButton, hideBackButton } = useTelegram();
  const { playTrack, addFavoriteTracks } = usePlayerStore();
  const [copiedAll, setCopiedAll] = useState(false);

  React.useEffect(() => {
    if (profile) {
      try {
        window.history.pushState({ muzone_modal: 'friend' }, '');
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
  }, [profile, onClose]);

  if (!profile) return null;

  const tracks = profile.tracks || [];
  const friendName = profile.user.firstName || 'Друг';

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      haptic.medium();
      playTrack(tracks[0], tracks);
    }
  };

  const handleShufflePlay = () => {
    if (tracks.length > 0) {
      haptic.medium();
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const handleSaveAll = () => {
    if (tracks.length > 0) {
      haptic.success();
      addFavoriteTracks(tracks);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#121213] flex flex-col p-4 pb-32 animate-in fade-in slide-in-from-bottom-6 duration-200 overflow-y-auto">
      {/* Top bar */}
      <div className="flex items-center justify-between pb-3 border-b border-[#2d2d30]">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-xs text-[#00e5ff] font-semibold hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Назад в Мою коллекцию</span>
        </button>
      </div>

      {/* Header Profile Info */}
      <div className="my-5 flex flex-col items-center text-center space-y-3">
        <div className="relative">
          <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-[#0077ff] to-[#00e5ff] p-0.5 shadow-xl shadow-cyan-500/20">
            {profile.user.photoUrl ? (
              <img
                src={profile.user.photoUrl}
                alt={friendName}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-[#1c1c1e] flex items-center justify-center text-2xl font-black text-white">
                {friendName.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#00e5ff] text-black flex items-center justify-center shadow-md">
            <Heart className="w-3.5 h-3.5 fill-black" />
          </span>
        </div>

        <div>
          <h2 className="text-xl font-black text-white tracking-tight">
            Любимая музыка {friendName}
          </h2>
          {profile.user.username && (
            <p className="text-xs text-[#00e5ff] font-medium">@{profile.user.username}</p>
          )}
          <p className="text-xs text-[#909499] mt-0.5">
            {tracks.length} треков в Избранном
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
          {tracks.length > 0 && (
            <>
              <button
                onClick={handlePlayAll}
                className="flex items-center gap-1.5 bg-[#00e5ff] hover:bg-[#33ebff] text-black px-4 py-2 rounded-xl text-xs font-bold shadow-lg shadow-[#00e5ff]/25 active:scale-95 transition-all"
              >
                <Play className="w-4 h-4 fill-black ml-0.5" />
                <span>Слушать всё</span>
              </button>

              <button
                onClick={handleShufflePlay}
                className="flex items-center gap-1.5 bg-[#242426] hover:bg-[#2e2e32] text-white border border-[#333336] px-3.5 py-2 rounded-xl text-xs font-bold active:scale-95 transition-all"
              >
                <Shuffle className="w-4 h-4 text-[#00e5ff]" />
                <span>Перемешать</span>
              </button>

              <button
                onClick={handleSaveAll}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                  copiedAll
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#242426] hover:bg-[#2e2e32] border-[#333336] text-white'
                }`}
              >
                {copiedAll ? <UserCheck className="w-4 h-4" /> : <Plus className="w-4 h-4 text-[#00e5ff]" />}
                <span>{copiedAll ? 'Добавлено к себе!' : 'Сохранить все треки'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tracks List */}
      <div className="space-y-1">
        {tracks.length > 0 ? (
          tracks.map((track) => (
            <TrackItem key={track.id} track={track} playlistContext={tracks} />
          ))
        ) : (
          <div className="text-center py-12 text-[#909499] text-xs">
            У {friendName} пока нет треков в коллекции.
          </div>
        )}
      </div>
    </div>
  );
};
