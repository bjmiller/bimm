import { execFile, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  type Track,
  type Album,
  type VlcLaunchCommand,
  type VlcPlaylistEntryV3,
  type VlcPlaylistV4,
  type VlcRequestFile,
  type VlcWebRequestOptions,
  type VlcCommand,
  VlcStatus,
  VlcPlaylist
} from '../types';
import { readOrCreateSettings } from './backendOps';
import { ensureTrackIndex, getTrackForPath, rememberTrack } from './trackIndex';
import log from 'electron-log/main.js';

const VLC_READY_TIMEOUT_MS = 30000;
const VLC_READY_POLL_INTERVAL_MS = 500;
const VLC_WEB_REQUEST_TIMEOUT_MS = 1000;

export const addAndPlayAlbums = async (albums: Album[]) => {
  await ensureVlcRunning();
  await clearPlaylist();
  for (const album of albums) {
    // eslint-disable-next-line no-await-in-loop
    await enqueueAlbum(album);
  }
  await playPlaylist();
};

export const enqueueAlbums = async (albums: Album[]) => {
  for (const album of albums) {
    // eslint-disable-next-line no-await-in-loop
    await enqueueAlbum(album);
  }
};

export const ensureVlcRunning = async () => {
  if (await isVlcWebServerReachable()) {
    return;
  }

  if (!(await isVlcProcessRunning())) {
    await launchVlc();
  }

  await waitForVlcWebServer();
};

export const isVlcProcessRunning = async () => {
  switch (process.platform) {
    case 'darwin':
      return await execFileMatches('pgrep', ['-x', 'VLC'], () => true);
    case 'win32':
      return await execFileMatches('tasklist', ['/FI', 'IMAGENAME eq vlc.exe'], (output) => /vlc\.exe/i.test(output));
    default:
      return await execFileMatches('pgrep', ['-x', 'vlc'], () => true);
  }
};

const execFileMatches = async (command: string, args: string[], matches: (output: string) => boolean) => {
  return await new Promise<boolean>((resolve) => {
    execFile(command, args, (error, stdout) => {
      resolve(error == null && matches(stdout));
    });
  });
};

export const launchVlc = async () => {
  const launchCommands = determineVlcLaunchCommands();
  let lastError: unknown;

  for (const launchCommand of launchCommands) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await spawnDetached(launchCommand);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error('Unable to launch VLC.', { cause: lastError });
};

const determineVlcLaunchCommands = (): VlcLaunchCommand[] => {
  switch (process.platform) {
    case 'darwin':
      return [{ command: 'open', args: ['-a', 'VLC'] }];
    case 'win32': {
      const windowsCandidates = [
        process.env.ProgramFiles == null ? undefined : `${process.env.ProgramFiles}\\VideoLAN\\VLC\\vlc.exe`,
        process.env['ProgramFiles(x86)'] == null
          ? undefined
          : `${process.env['ProgramFiles(x86)']}\\VideoLAN\\VLC\\vlc.exe`,
        process.env.LOCALAPPDATA == null ? undefined : `${process.env.LOCALAPPDATA}\\Programs\\VideoLAN\\VLC\\vlc.exe`,
        'vlc'
      ].filter((command): command is string => command != null);

      return windowsCandidates.map((command) => ({ command, args: [] }));
    }
    default:
      return [{ command: 'vlc', args: [] }];
  }
};

const spawnDetached = async (launchCommand: VlcLaunchCommand) => {
  await new Promise<void>((resolve, reject) => {
    const childProcess = spawn(launchCommand.command, launchCommand.args, { detached: true, stdio: 'ignore' });

    childProcess.once('error', reject);
    childProcess.once('spawn', () => {
      childProcess.unref();
      resolve();
    });
  });
};

const waitForVlcWebServer = async (deadline = Date.now() + VLC_READY_TIMEOUT_MS): Promise<void> => {
  if (await isVlcWebServerReachable()) {
    return;
  }

  if (Date.now() >= deadline) {
    throw new Error('VLC did not become reachable.');
  }

  await delay(VLC_READY_POLL_INTERVAL_MS);
  await waitForVlcWebServer(deadline);
};

const isVlcWebServerReachable = async () => {
  try {
    await sendToVlcWeb({ command: null }, { timeoutMs: VLC_WEB_REQUEST_TIMEOUT_MS });
    return true;
  } catch {
    return false;
  }
};

const delay = async (milliseconds: number) => {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
};

export const clearPlaylist = async () => {
  await sendToVlcWeb({ command: 'pl_stop' });
  return await sendToVlcWeb({ command: 'pl_empty' });
};

export const playPlaylist = async () => {
  return await sendToVlcWeb({ command: 'pl_play' });
};

export const enqueueAlbum = async (album: Album) => {
  const tracks = album.tracks;
  // eslint-disable-next-line no-magic-numbers
  tracks?.sort((l: Track, r: Track) => (l.disk ?? 1) * 1000 + (l.track ?? 1) - ((r.disk ?? 1) * 1000 + (r.track ?? 1)));
  if (tracks != null) {
    for (const track of tracks) {
      rememberTrack(track);
      // eslint-disable-next-line no-await-in-loop
      await enqueue(track);
    }
  }
};

const enqueue = async (track: Track) => {
  return await sendToVlcWeb({ command: 'in_enqueue', input: pathToFileURL(track.fullPath).href });
};

const trackForUri = (uri: string) => {
  if (!uri.startsWith('file:')) {
    return undefined;
  }
  try {
    return getTrackForPath(fileURLToPath(uri));
  } catch {
    return undefined;
  }
};

export const getPlaylist = async () => {
  const playlist = await sendToVlcWeb({ file: 'playlist.json', command: null });
  if (playlist == null) {
    return undefined;
  }
  const directories = (await readOrCreateSettings())?.directories ?? [];
  await ensureTrackIndex(directories);
  return playlist.map((entry) => ({ ...entry, track: trackForUri(entry.uri) }));
};

const flattenPlaylistV3 = (entries: VlcPlaylistEntryV3[]): VlcPlaylistV4 =>
  entries.flatMap((entry) => {
    if (entry.type === 'node') {
      return flattenPlaylistV3(entry.children);
    }

    return [
      {
        type: entry.type,
        id: entry.id,
        uri: entry.uri,
        name: entry.name,
        duration: entry.duration,
        ...(entry.current == null ? {} : { current: entry.current })
      }
    ];
  });

/**
 * Flattens VLC 3's playlist tree into VLC 4's flat leaf list. A VLC 4
 * playlist is already in the target shape and is returned unchanged.
 */
export const normalizePlaylist = (playlist: VlcPlaylist): VlcPlaylistV4 =>
  Array.isArray(playlist) ? playlist : flattenPlaylistV3(playlist.children);

// Maps the requested web endpoint to the shape its JSON response parses to.
type VlcResponseFor<F extends VlcRequestFile> = {
  'status.json': VlcStatus;
  'playlist.json': VlcPlaylistV4;
}[F];

export async function sendToVlcWeb<F extends VlcRequestFile = 'status.json'>(
  vlcCommand: VlcCommand & { file?: F },
  options?: VlcWebRequestOptions
): Promise<VlcResponseFor<F> | undefined>;
export async function sendToVlcWeb(
  vlcCommand: VlcCommand,
  options: VlcWebRequestOptions = {}
): Promise<VlcStatus | VlcPlaylistV4 | undefined> {
  const vlcPassword = (await readOrCreateSettings())?.vlcPassword ?? '';
  const encodedCreds = Buffer.from(`:${vlcPassword}`).toString('base64');
  const Authorization = `Basic ${encodedCreds}`;

  const { file = 'status.json', ...params } = vlcCommand;
  const url = new URL(`http://localhost:8080/requests/${file}`);
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      if (Array.isArray(value)) {
        for (const item of value) {
          searchParams.append(key, item);
        }
      } else {
        searchParams.append(key, String(value));
      }
    }
  }
  url.search = searchParams.toString();

  const abortController = new AbortController();
  const timeout = options.timeoutMs == null ? undefined : setTimeout(() => abortController.abort(), options.timeoutMs);

  try {
    const response = await fetch(url, { headers: { Authorization }, signal: abortController.signal });

    if (!response.ok) {
      // Release the connection: an unconsumed body keeps the socket held until GC.
      await response.body?.cancel().catch(() => undefined);
      log.error(`VLC request failed: ${response.status} ${response.statusText}`);
      return undefined;
    }

    if (file === 'status.json') {
      let statusResponse: VlcStatus;
      try {
        statusResponse = VlcStatus.parse(await response.json());
        return statusResponse;
      } catch (e) {
        log.error('Failed to parse status', e);
      }
    }

    if (file === 'playlist.json') {
      let playlistResponse: VlcPlaylistV4;
      try {
        playlistResponse = normalizePlaylist(VlcPlaylist.parse(await response.json()));
        return playlistResponse;
      } catch (e) {
        log.error('Failed to parse playlist', e);
      }
    }
  } finally {
    if (timeout != null) {
      clearTimeout(timeout);
    }
  }
}
