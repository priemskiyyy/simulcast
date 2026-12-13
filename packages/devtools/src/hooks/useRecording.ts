import { createEffect, createMemo, onCleanup } from "solid-js";
import type { Accessor } from "solid-js";
import { useObservableValue } from "src/hooks/useObservableValue";
import type { RecordingSource } from "src/types/RecordingSource";
import type { DevtoolsState } from "src/utils/devtoolsState";

/** Records the client's diagnostic events into the log unless paused, and mirrors the snapshot and the log into signals. */
export const useRecording = (
  source: RecordingSource,
  recording: Accessor<DevtoolsState["recording"]>,
) => {
  const snapshot = useObservableValue(() => source.client().diagnostics);
  const events = useObservableValue(() => source.log);
  const isPaused = createMemo(() => recording().isPaused);

  createEffect(() => {
    source.log.setLimit(source.maxEvents());
  });

  createEffect(() => {
    if (isPaused()) {
      return;
    }

    const { diagnostics } = source.client();
    onCleanup(
      diagnostics.events.subscribe((event) =>
        source.log.add(event, recording().capturePayloads),
      ),
    );
  });

  return { snapshot, events };
};
