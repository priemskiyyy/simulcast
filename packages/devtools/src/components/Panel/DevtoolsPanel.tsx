import type { RealtimeSnapshot } from "@priemskiyyy/simulcast";
import { Inspector } from "src/components/Inspector";
import { PanelControls } from "src/components/Panel/PanelControls";
import { ResizeHandle } from "src/components/Panel/ResizeHandle";
import { useAutoFocus } from "src/hooks/useAutoFocus";
import type { PanelPosition } from "src/types/PanelPosition";
import type { DevtoolsState } from "src/utils/devtoolsState";
import type { RecordedEvent } from "src/utils/EventLog";

type DevtoolsPanelProps = {
  snapshot: RealtimeSnapshot;
  events: RecordedEvent[];
  recording: DevtoolsState["recording"];
  /** False when the panel opened from stored preferences, so mounting never steals focus. */
  autoFocus: boolean;
  position: PanelPosition;
  /** Height when docked to the bottom, width when docked to the right. */
  size: number;
  onSizeChange: (size: number) => void;
  onDock: () => void;
  onTogglePause: () => void;
  onCapturePayloadsChange: (enabled: boolean) => void;
  onClear: () => void;
  onClose: () => void;
};

export const DevtoolsPanel = (props: DevtoolsPanelProps) => {
  const focusOnMount = useAutoFocus(props.autoFocus);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }

    event.stopPropagation();
    props.onClose();
  };

  return (
    <aside
      ref={focusOnMount}
      tabIndex={-1}
      class="panel"
      data-position={props.position}
      aria-label="Simulcast devtools"
      style={
        props.position === "bottom"
          ? { height: `${props.size}px` }
          : { width: `${props.size}px` }
      }
      onKeyDown={handleKeyDown}
    >
      <ResizeHandle
        position={props.position}
        size={props.size}
        onSizeChange={(size) => props.onSizeChange(size)}
      />
      <Inspector
        snapshot={props.snapshot}
        events={props.events}
        recording={props.recording}
        onTogglePause={() => props.onTogglePause()}
        onCapturePayloadsChange={(enabled) =>
          props.onCapturePayloadsChange(enabled)
        }
        onClear={() => props.onClear()}
      >
        <PanelControls
          position={props.position}
          onDock={() => props.onDock()}
          onClose={() => props.onClose()}
        />
      </Inspector>
    </aside>
  );
};
