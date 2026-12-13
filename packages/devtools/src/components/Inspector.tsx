import type { ParentProps } from "solid-js";
import type { RealtimeSnapshot } from "@priemskiyyy/simulcast";
import { ChannelList } from "src/components/Channels/ChannelList";
import { PanelHeader } from "src/components/Panel/PanelHeader";
import { Timeline } from "src/components/Timeline/Timeline";
import { useEventFilters } from "src/hooks/useEventFilters";
import type { DevtoolsState } from "src/utils/devtoolsState";
import type { RecordedEvent } from "src/utils/EventLog";

type InspectorProps = ParentProps<{
  snapshot: RealtimeSnapshot;
  events: RecordedEvent[];
  recording: DevtoolsState["recording"];
  onTogglePause: () => void;
  onCapturePayloadsChange: (enabled: boolean) => void;
  onClear: () => void;
}>;

/** The header, channel list, and timeline of every presentation. Children end the header, for controls such as dock and close. */
export const Inspector = (props: InspectorProps) => {
  const filters = useEventFilters(() => props.events);

  return (
    <>
      <PanelHeader snapshot={props.snapshot}>{props.children}</PanelHeader>
      <div class="body">
        <ChannelList
          channels={props.snapshot.channels}
          selectedChannel={filters.filters().channel}
          onSelect={(channel) => filters.update({ channel })}
        />
        <Timeline
          events={props.events}
          recording={props.recording}
          filters={filters}
          onTogglePause={() => props.onTogglePause()}
          onCapturePayloadsChange={(enabled) =>
            props.onCapturePayloadsChange(enabled)
          }
          onClear={() => props.onClear()}
        >
          <Timeline.Toolbar />
          <Timeline.Kinds />
          <Timeline.Rows emptyState={<Timeline.Empty />} />
        </Timeline>
      </div>
    </>
  );
};
