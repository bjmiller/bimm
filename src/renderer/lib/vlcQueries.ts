import { useQuery } from '@tanstack/react-query';
import { useTRPC } from './trpc';

const STATUS_REFRESH_INTERVAL_MS = 500;
const UNKNOWN_DURATION_REFRESH_INTERVAL_MS = 500;
const PLAYLIST_DEFAULT_REFRESH_INTERVAL_MS = 1000;

interface VlcQueryOptions {
  retry?: boolean;
}

export const useVlcPlaylistQuery = ({ retry }: VlcQueryOptions = {}) => {
  const trpc = useTRPC();
  return useQuery(
    trpc.vlc.getPlaylist.queryOptions(undefined, {
      ...(retry == null ? {} : { retry }),
      refetchInterval: (query) =>
        query.state.data?.some((entry) => entry.duration < 0)
          ? UNKNOWN_DURATION_REFRESH_INTERVAL_MS
          : PLAYLIST_DEFAULT_REFRESH_INTERVAL_MS
    })
  );
};

export const useVlcStatusQuery = ({ retry }: VlcQueryOptions = {}) => {
  const trpc = useTRPC();
  return useQuery(
    trpc.vlc.getStatus.queryOptions(undefined, {
      ...(retry == null ? {} : { retry }),
      refetchInterval: STATUS_REFRESH_INTERVAL_MS,
      refetchIntervalInBackground: true
    })
  );
};
