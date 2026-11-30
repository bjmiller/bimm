import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import { useVlcPlaylistQuery, useVlcStatusQuery } from '../lib/vlcQueries';
import { type VlcPlaylistItem, type VlcStatus } from '../../types';

dayjs.extend(duration);

const trackDuration = (item: VlcPlaylistItem) => (item.duration >= 0 ? item.duration : (item.track?.duration ?? null));

const sumKnown = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);

const formatDuration = (seconds: number) => dayjs.duration(seconds, 'seconds').format('HH:mm:ss');

// Remaining time is measured from the current track's position. The finish
// time is recomputed on every status poll, so it stays put while the position
// advances during playback and moves forward while playback is stopped.
const summarize = (playlist: VlcPlaylistItem[], status: VlcStatus | undefined) => {
  const durations = playlist.map(trackDuration);
  const total = sumKnown(durations);
  const currentIndex = status == null ? -1 : playlist.findIndex((item) => item.id === String(status.currentplid));
  const currentDuration =
    currentIndex < 0
      ? null
      : (durations[currentIndex] ?? (status != null && status.length >= 0 ? status.length : null));
  const elapsed = currentIndex >= 0 && status != null && status.time >= 0 ? status.time : 0;
  const remaining =
    currentIndex < 0
      ? total
      : Math.max((currentDuration ?? 0) - elapsed, 0) + sumKnown(durations.slice(currentIndex + 1));

  return {
    total: Math.max(0, Math.round(total)),
    remaining: Math.max(0, Math.round(remaining)),
    approximate: durations.some((value) => value == null)
  };
};

export const PlaylistSummary = () => {
  const playlistQuery = useVlcPlaylistQuery({ retry: false });
  const statusQuery = useVlcStatusQuery({ retry: false });
  const playlist = playlistQuery.data;

  // VLC not running is normal. Hide the summary instead of showing cached
  // playlist data or surfacing the failed query.
  if (playlistQuery.isError || statusQuery.isError || playlist == null || playlist.length === 0) {
    return null;
  }

  const { total, remaining, approximate } = summarize(playlist, statusQuery.data);
  const prefix = approximate ? '~' : '';

  return (
    <div className="side-panel-playlist-summary mt-6 px-2 py-1 text-xs">
      <div className="font-bold underline">VLC Playlist</div>
      <div>
        {playlist.length} track{playlist.length === 1 ? '' : 's'}
      </div>
      <div>
        {prefix}
        {formatDuration(total)} total
      </div>
      <div>
        {prefix}
        {formatDuration(remaining)} remaining
      </div>
      <div>
        Ends {prefix}
        {dayjs().add(remaining, 'second').format('HH:mm')}
      </div>
    </div>
  );
};
