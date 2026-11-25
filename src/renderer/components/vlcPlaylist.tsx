import { type RefObject } from 'react';
import { useTRPC } from '../lib/trpc';
import { useQuery } from '@tanstack/react-query';

interface VlcPlaylistProps {
  paneRef: RefObject<HTMLDivElement | null>;
}

export const VlcPlaylist = ({ paneRef }: VlcPlaylistProps) => {
  const trpc = useTRPC();
  const playlistQuery = useQuery(trpc.vlc.getPlaylist.queryOptions());
  const statusQuery = useQuery(trpc.vlc.getStatus.queryOptions(undefined, { refetchInterval: 1000 }));
  const playlist = playlistQuery.data;
  const status = statusQuery.data;
  const SPACES = 2;
  return (
    <div className="album-list flex h-lvh flex-auto flex-col" ref={paneRef}>
      <div className="flex-auto overflow-y-scroll outline-none">
        <pre className="text-xs">{JSON.stringify(playlist, undefined, SPACES)}</pre>
        <br />
        <pre className="text-xs">{JSON.stringify(status, undefined, SPACES)}</pre>
      </div>
    </div>
  );
};
