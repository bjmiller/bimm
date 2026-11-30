import React, { type RefObject } from 'react';
import { type AppSettings } from '../../types';
import { DownArrowIcon } from '../../icons/downArrow';
import { GearIcon } from '../../icons/gear';
import { FolderIcon } from '../../icons/folder';
import { TerminalIcon } from '../../icons/terminal';
import { useSidePanelFocusManagement } from '../lib/focusManagement';
import { SidePanelItem } from './sidePanelItem';
import { SelectedRunningTime } from './selectedRunningTime';
import { PlaylistSummary } from './playlistSummary';
import { TrafficConeIcon } from '../../icons/trafficCone';

export interface SidePanelProps {
  paneRef: RefObject<HTMLDivElement | null>;
  settings: AppSettings;
  selected: string | undefined;
  setSelected: React.Dispatch<React.SetStateAction<string | undefined>>;
  selectedRunningTime: number;
  selectedCount: number;
}

export const SidePanel = ({
  paneRef,
  settings,
  selected,
  setSelected,
  selectedRunningTime,
  selectedCount
}: SidePanelProps) => {
  const { onPaneMouseDownCapture } = useSidePanelFocusManagement({ paneRef });

  return (
    <div
      ref={paneRef}
      className="side-panel flex h-screen w-1/6 min-w-0 shrink-0 flex-col overflow-hidden bg-[#dfdfdf]"
      onMouseDownCapture={onPaneMouseDownCapture}
    >
      {(settings?.directories ?? []).map((directory) => (
        <SidePanelItem
          key={directory}
          itemName={directory}
          displayName={directory.replace(settings.home, '~')}
          icon={<FolderIcon className="h-4 w-6" />}
          selected={selected}
          setSelected={setSelected}
        />
      ))}

      <SidePanelItem
        key="Inbox"
        itemName="Inbox"
        icon={<DownArrowIcon className="mb-1 h-4" />}
        selected={selected}
        setSelected={setSelected}
        className="mt-4"
      />

      <SidePanelItem
        key="Settings"
        itemName="Settings"
        icon={<GearIcon className="mb-1 h-4" />}
        selected={selected}
        setSelected={setSelected}
      />

      <SidePanelItem
        key="Logs"
        itemName="Logs"
        icon={<TerminalIcon className="mt-0.75 mb-1 h-4" />}
        selected={selected}
        setSelected={setSelected}
      />

      <SidePanelItem
        key="VLC"
        itemName="VLC Playlist"
        icon={<TrafficConeIcon className="mt-0.75 mb-1 h-4" />}
        selected={selected}
        setSelected={setSelected}
      />

      <SelectedRunningTime totalSeconds={selectedRunningTime} selectedCount={selectedCount} />

      <div className="mt-auto">
        <PlaylistSummary />
      </div>
    </div>
  );
};
