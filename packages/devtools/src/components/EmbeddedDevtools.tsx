import { createMemo, createSignal } from "solid-js";
import { Inspector } from "src/components/Inspector";
import { useRecording } from "src/hooks/useRecording";
import { embeddedStyles, styles } from "src/styles";
import type { RecordingSource } from "src/types/RecordingSource";
import { devtoolsReducer, initialDevtoolsState } from "src/utils/devtoolsState";
import type { DevtoolsAction } from "src/utils/devtoolsState";

/** The shadow-root application of the embedded panel: the inspector alone, recording while mounted. */
export const EmbeddedDevtools = (props: RecordingSource) => {
  // Always open, so only the recording half of the state ever changes.
  const [state, setState] = createSignal(initialDevtoolsState(true));
  const recording = createMemo(() => state().recording);
  const { snapshot, events } = useRecording(props, recording);

  const dispatch = (action: DevtoolsAction) => {
    setState((current) => devtoolsReducer(current, action));
  };

  return (
    <section
      class="root inspector"
      data-simulcast-devtools=""
      aria-label="Simulcast devtools"
    >
      <style>{styles + embeddedStyles}</style>
      <Inspector
        snapshot={snapshot()}
        events={events()}
        recording={recording()}
        onTogglePause={() => dispatch({ type: "TOGGLE_PAUSE" })}
        onCapturePayloadsChange={(enabled) =>
          dispatch({ type: "SET_CAPTURE_PAYLOADS", enabled })
        }
        onClear={props.log.clear}
      />
    </section>
  );
};
