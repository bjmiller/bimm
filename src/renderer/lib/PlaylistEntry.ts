import { type Track, type VlcPlaylistItem, type VlcStatus } from '../../types';

export interface PlaylistRow {
  id: string;
  name: string;
  artist?: string;
  albumTitle?: string;
  trackNumber?: number | null;
  duration: number | null;
  elapsed: number | null;
  progress: number | null;
  isCurrent: boolean;
  state: VlcStatus['state'] | null;
}

const rowEquals = (left: PlaylistRow, right: PlaylistRow) =>
  left.id === right.id &&
  left.name === right.name &&
  left.artist === right.artist &&
  left.albumTitle === right.albumTitle &&
  left.trackNumber === right.trackNumber &&
  left.duration === right.duration &&
  left.elapsed === right.elapsed &&
  left.progress === right.progress &&
  left.isCurrent === right.isCurrent &&
  left.state === right.state;

export class PlaylistEntry {
  readonly id: string;
  private vlcEntry: VlcPlaylistItem;
  private track?: Track;
  private status?: VlcStatus;
  private row: PlaylistRow;

  constructor(entry: VlcPlaylistItem) {
    this.id = entry.id;
    this.vlcEntry = entry;
    this.track = entry.track;
    this.row = this.buildRow();
  }

  setPlaylistItem(entry: VlcPlaylistItem) {
    this.vlcEntry = entry;
    this.track = entry.track;
    this.refresh();
  }

  setStatus(status?: VlcStatus) {
    if (this.status === status) {
      return;
    }
    this.status = status;
    this.refresh();
  }

  get snapshot() {
    return this.row;
  }

  toJSON() {
    return this.row;
  }

  private refresh() {
    const next = this.buildRow();
    if (!rowEquals(this.row, next)) {
      this.row = next;
    }
  }

  private buildRow(): PlaylistRow {
    // `vlcEntry.current` is not used here: VLC leaves it set on the last-played
    // leaf after playback moves on or stops, and the playlist query stops
    // polling once durations are known. The live status is the authority.
    const isCurrent = this.status?.currentplid === Number(this.id);
    const status = isCurrent ? this.status : undefined;
    const duration = this.vlcEntry.duration >= 0 ? this.vlcEntry.duration : (this.track?.duration ?? null);
    const elapsed = status != null && status.time >= 0 ? status.time : null;
    const progress =
      status == null
        ? null
        : status.position >= 0 && status.position <= 1
          ? status.position
          : elapsed != null && duration != null && duration > 0
            ? Math.min(elapsed / duration, 1)
            : null;

    return {
      id: this.id,
      name: this.track?.title ?? this.vlcEntry.name,
      artist: this.track?.artist,
      albumTitle: this.track?.albumTitle,
      trackNumber: this.track?.track,
      duration,
      elapsed,
      progress,
      isCurrent,
      state: status?.state ?? null
    };
  }
}
