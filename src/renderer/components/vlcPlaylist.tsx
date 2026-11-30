import { memo, useMemo, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import clsx from 'clsx';
import { useTRPC } from '../lib/trpc';
import { PlaylistEntry, type PlaylistRow } from '../lib/PlaylistEntry';
import { type VlcPlaylistItem } from '../../types';

dayjs.extend(duration);

const STATUS_REFRESH_INTERVAL_MS = 500;
const UNKNOWN_DURATION_REFRESH_INTERVAL_MS = 500;
const PLAYIST_DEFAULT_REFRESH_INTERVAL = 1000;
const SECONDS_PER_HOUR = 3600;
const PERCENT = 100;

interface VlcPlaylistProps {
  paneRef: RefObject<HTMLDivElement | null>;
}

const formatDuration = (seconds: number | null) => {
  if (seconds == null) {
    return '';
  }
  const value = dayjs.duration(seconds, 'seconds');
  return seconds >= SECONDS_PER_HOUR ? value.format('H:mm:ss') : value.format('m:ss');
};

const formatElapsed = (row: PlaylistRow) => {
  if (!row.isCurrent || row.elapsed == null) {
    return formatDuration(row.duration);
  }
  return row.duration == null
    ? formatDuration(row.elapsed)
    : `${formatDuration(row.elapsed)} / ${formatDuration(row.duration)}`;
};

// Reconcile by VLC id so each row keeps its PlaylistEntry, and therefore its
// cached snapshot, across playlist polls. `setPlaylistItem` only changes the
// snapshot when the projected row fields change.
const reconcilePlaylistEntries = (playlist: VlcPlaylistItem[], entryCache: Map<string, PlaylistEntry>) => {
  const seen = new Set<string>();
  const entries = playlist.map((item) => {
    seen.add(item.id);
    let entry = entryCache.get(item.id);
    if (entry == null) {
      entry = new PlaylistEntry(item);
      entryCache.set(item.id, entry);
    } else {
      entry.setPlaylistItem(item);
    }
    return entry;
  });

  for (const id of entryCache.keys()) {
    if (!seen.has(id)) {
      entryCache.delete(id);
    }
  }

  return entries;
};

const PlaylistRowView = memo(function PlaylistRowViewInner({ row }: { row: PlaylistRow }) {
  return (
    <tr className={clsx('cursor-default', row.isCurrent ? 'bg-blue-200' : 'even:bg-[#f4f5f5]')}>
      <td className="p-0.75 px-1.5 pt-1 text-right tabular-nums">{row.trackNumber ?? ''}</td>
      <td className="p-0.75 px-1.5 pt-1">
        <span
          className={clsx(
            'mr-1 inline-block w-4 text-center text-[10px]',
            row.state === 'playing' ? 'align-[2px]' : 'align-[1px]'
          )}
        >
          {row.isCurrent ? (row.state === 'paused' ? '❚❚' : '▶') : ''}
        </span>
        {row.name}
      </td>
      <td className="p-0.75 px-1.5 pt-1">{row.artist ?? ''}</td>
      <td className="p-0.75 px-1.5 pt-1">{row.albumTitle ?? ''}</td>
      <td className="relative p-0.75 px-1.5 pt-1 text-right whitespace-nowrap tabular-nums">
        {formatElapsed(row)}
        {row.isCurrent && row.progress != null && (
          <div className="absolute inset-x-1.5 bottom-0 h-0.5 overflow-hidden rounded bg-gray-300">
            <div className="h-full bg-blue-600" style={{ width: `${row.progress * PERCENT}%` }} />
          </div>
        )}
      </td>
    </tr>
  );
});

export const VlcPlaylist = ({ paneRef }: VlcPlaylistProps) => {
  const trpc = useTRPC();
  const playlistQuery = useQuery(
    trpc.vlc.getPlaylist.queryOptions(undefined, {
      refetchInterval: (query) =>
        query.state.data?.some((entry) => entry.duration < 0)
          ? UNKNOWN_DURATION_REFRESH_INTERVAL_MS
          : PLAYIST_DEFAULT_REFRESH_INTERVAL
    })
  );
  const statusQuery = useQuery(
    trpc.vlc.getStatus.queryOptions(undefined, {
      refetchInterval: STATUS_REFRESH_INTERVAL_MS,
      refetchIntervalInBackground: true
    })
  );

  const [entryCache] = useState(() => new Map<string, PlaylistEntry>());
  const entries = useMemo(() => {
    const playlist = playlistQuery.data;
    return playlist == null ? [] : reconcilePlaylistEntries(playlist, entryCache);
  }, [playlistQuery.data, entryCache]);

  // Status is global, but it only projects onto the one playlist item VLC
  // names in `currentplid`. `setStatus` returns immediately for every
  // non-current entry because they all share `undefined`, so a status tick
  // only rebuilds the current row's snapshot.
  const status = statusQuery.data;
  const currentId = status?.currentplid == null ? undefined : String(status.currentplid);
  for (const entry of entries) {
    entry.setStatus(entry.id === currentId ? status : undefined);
  }

  if (playlistQuery.isLoading) {
    return <div className="album-list flex flex-row">Loading... </div>;
  }
  if (playlistQuery.isError) {
    return <div className="album-list flex flex-row">Unable to load the VLC playlist.</div>;
  }

  return (
    <div className="vlc-playlist flex h-lvh flex-auto flex-col" ref={paneRef}>
      <div className="flex-auto overflow-y-scroll outline-none">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="sticky top-0 z-10 w-8 border-r border-gray-400 bg-[#dfdfdf] p-0.75 px-1.5 pt-1 text-right">
                #
              </th>
              <th className="sticky top-0 z-10 border-r border-gray-400 bg-[#dfdfdf] p-0.75 px-1.5 pt-1 text-left">
                Title
              </th>
              <th className="sticky top-0 z-10 border-r border-gray-400 bg-[#dfdfdf] p-0.75 px-1.5 pt-1 text-left">
                Artist
              </th>
              <th className="sticky top-0 z-10 border-r border-gray-400 bg-[#dfdfdf] p-0.75 px-1.5 pt-1 text-left">
                Album
              </th>
              <th className="sticky top-0 z-10 w-24 bg-[#dfdfdf] p-0.75 px-1.5 pt-1 text-right whitespace-nowrap">
                Time
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <PlaylistRowView key={entry.id} row={entry.snapshot} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
