export interface LibraryTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  audioUrl: string;
  coverUrl: string;
  source: 'upload' | 'youtube';
  category: string;
  createdAt: number;
  fileSize?: number;
  youtubeId?: string;
  sourceUrl?: string;
}

export interface OnlineSearchResult {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  thumbnailUrl: string;
  url: string;
  viewCount: number;
}

export type ActiveTab = 'home' | 'search' | 'playlists' | 'offline';

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}
