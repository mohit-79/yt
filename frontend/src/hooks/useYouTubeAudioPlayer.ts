import { useCallback, useEffect, useState } from 'react';
import {
  createPwaPlayer,
  type PlayMode,
  type PwaPlayer,
  type PwaPlayerState,
  type Track,
} from 'pwa-audio-player';
import type { LibraryTrack } from '../types/media';

let sharedPlayer: PwaPlayer | null = null;
const LAST_PLAYED_KEY = 'yt_audio_last_played_v1';

export interface LastPlayedInfo {
  trackId: string;
  currentTime: number;
}

export function readLastPlayed(): LastPlayedInfo | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_PLAYED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.trackId) {
      return {
        trackId: String(parsed.trackId),
        currentTime: Number(parsed.currentTime || 0),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function toPwaTrack(item: LibraryTrack): Track {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist || 'Offline Library',
    album: 'YT Audio Offline',
    src: item.audioUrl,
    artwork: [
      {
        src: item.coverUrl,
        sizes: '512x512',
        type: 'image/jpeg',
      },
    ],
    duration: item.duration || undefined,
  };
}

function getSharedPlayer(): PwaPlayer {
  if (!sharedPlayer) {
    sharedPlayer = createPwaPlayer({
      initialQueue: [],
      initialIndex: 0,
      initialMode: 'loop',
      keepAlive: {
        strategy: 'auto',
        hardPauseTimeoutMs: 0,
      },
      preloadAdjacent: true,
      precacheNext: false,
      enforceTrackNavigation: true,
      enableLockscreenLyrics: false,
      interruptionRecovery: true,
      autoSkipOnError: true,
    });
  }
  return sharedPlayer;
}

export function useYouTubeAudioPlayer() {
  const [player] = useState<PwaPlayer>(() => getSharedPlayer());
  const [state, setState] = useState<PwaPlayerState>(() => player.getState());
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState<boolean>(false);

  useEffect(() => {
    let lastSavedAt = 0;
    const unsubscribePlayer = player.subscribe((nextState) => {
      setState(nextState);
      if (nextState.currentTrack && typeof localStorage !== 'undefined') {
        const now = Date.now();
        if (now - lastSavedAt > 3000) {
          lastSavedAt = now;
          try {
            localStorage.setItem(
              LAST_PLAYED_KEY,
              JSON.stringify({
                trackId: String(nextState.currentTrack.id),
                currentTime: Math.floor(nextState.currentTime || 0),
              })
            );
          } catch {
            // ignore
          }
        }
      }
    });
    const unsubscribeTimer = player.getSleepTimer().subscribe((timerState) => {
      setSleepRemainingSec(timerState.remainingSeconds);
      setSleepEndOfTrack(timerState.option === 'endOfTrack');
      if (
        typeof timerState.option === 'number' &&
        timerState.option > 0 &&
        timerState.remainingSeconds > 0 &&
        timerState.remainingSeconds <= 10
      ) {
        player.setVolume(Math.max(0.05, timerState.remainingSeconds / 10));
      } else if (!timerState.isActive) {
        player.setVolume(1.0);
      }
    });
    return () => {
      unsubscribePlayer();
      unsubscribeTimer();
    };
  }, [player]);

  const playTrack = useCallback(
    (track: LibraryTrack, queueTracks: LibraryTrack[]) => {
      const list = queueTracks.length > 0 ? queueTracks : [track];
      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === track.id)
      );
      player.setQueue(list.map(toPwaTrack), idx, true);
    },
    [player]
  );

  const playAllLoop = useCallback(
    (queueTracks: LibraryTrack[]) => {
      if (queueTracks.length === 0) return;
      player.setPlayMode('loop');
      player.setQueue(queueTracks.map(toPwaTrack), 0, true);
    },
    [player]
  );

  const cyclePlayMode = useCallback(() => {
    const order: PlayMode[] = ['loop', 'shuffle', 'single', 'sequence'];
    const idx = order.indexOf(state.playMode);
    player.setPlayMode(order[(idx + 1) % order.length]);
  }, [player, state.playMode]);

  const setSleepMinutes = useCallback(
    (minutes: number) => {
      const timer = player.getSleepTimer();
      if (minutes <= 0) {
        timer.cancelTimer();
        return;
      }
      timer.setTimer(minutes);
    },
    [player]
  );

  const toggleSleepEndOfTrack = useCallback(() => {
    const timer = player.getSleepTimer();
    if (timer.isEndOfTrack()) {
      timer.cancelTimer();
    } else {
      timer.setTimer('endOfTrack');
    }
  }, [player]);

  const resumeTrack = useCallback(
    (track: LibraryTrack, queueTracks: LibraryTrack[], positionSec: number) => {
      const list = queueTracks.length > 0 ? queueTracks : [track];
      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === track.id)
      );
      player.setQueue(list.map(toPwaTrack), idx, true);
      if (positionSec > 2) {
        setTimeout(() => player.seek(positionSec), 350);
      }
    },
    [player]
  );

  return {
    state,
    playTrack,
    resumeTrack,
    playAllLoop,
    toggle: () => player.toggle(),
    play: () => player.play(),
    pause: () => player.pause(),
    next: () => player.next(),
    prev: () => player.prev(),
    seek: (sec: number) => player.seek(sec),
    cyclePlayMode,
    setPlayMode: (mode: PlayMode) => player.setPlayMode(mode),
    setSleepMinutes,
    toggleSleepEndOfTrack,
    sleepRemainingSec,
    sleepEndOfTrack,
  };
}
