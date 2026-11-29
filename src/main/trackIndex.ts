import { type Album, type Track } from '../types';
import { readAlbumCache } from './albumCache';

// Derived from album caches, so this never becomes a second source of truth.
// Keyed by the native path the album scanner stored on each Track.
const tracksByPath = new Map<string, Track>();
let indexLoadPromise: Promise<void> | undefined;

export const rememberTrack = (track: Track) => {
  tracksByPath.set(track.fullPath, track);
};

export const rememberAlbumTracks = (albums: Album[]) => {
  for (const album of albums) {
    for (const track of album.tracks ?? []) {
      rememberTrack(track);
    }
  }
};

const loadCachedTracks = async (directories: string[]) => {
  const albumLists = await Promise.all(directories.map((directory) => readAlbumCache(directory)));
  for (const albums of albumLists) {
    if (albums != null) {
      rememberAlbumTracks(albums);
    }
  }
};

export const ensureTrackIndex = async (directories: string[]) => {
  indexLoadPromise ??= loadCachedTracks(directories);
  await indexLoadPromise;
};

export const getTrackForPath = (path: string) => tracksByPath.get(path);
