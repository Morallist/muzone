export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number; // в секундах
  audioUrl: string;
  coverUrl: string;
  isLiked?: boolean;
  lyrics?: string;
}

export interface Playlist {
  id: string;
  title: string;
  description?: string;
  coverUrl: string;
  query?: string;
  queries?: string[];
  tracksCount: number;
  author: string;
}

export type RepeatMode = 'off' | 'all' | 'one';
