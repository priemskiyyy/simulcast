import { createEffect, createMemo, createSignal, untrack } from "solid-js";
import { z } from "zod";
import { Launcher } from "src/components/Launcher";
import { DevtoolsPanel } from "src/components/Panel/DevtoolsPanel";
import { useRecording } from "src/hooks/useRecording";
import { useStoredValue } from "src/hooks/useStoredValue";
import { styles } from "src/styles";
import type { PanelPosition } from "src/types/PanelPosition";
import type { RecordingSource } from "src/types/RecordingSource";
import { assertUnreachable } from "src/utils/assertUnreachable";
import { devtoolsReducer, initialDevtoolsState } from "src/utils/devtoolsState";
import type { DevtoolsAction } from "src/utils/devtoolsState";

const DEFAULT_SIZE = { bottom: 420, right: 520 } satisfies Record<
  PanelPosition,
  number
>;
const preferencesSchema = z.object({
  isOpen: z.boolean().optional(),
  position: z.enum(["bottom", "right"]).optional(),
  height: z.number().int().positive().optional(),
  width: z.number().int().positive().optional(),
});

export type DevtoolsProps = RecordingSource & {
  initialIsOpen: boolean;
};

/** The shadow-root application: records while mounted and renders the launcher or the panel. */
export const Devtools = (props: DevtoolsProps) => {
  const [preferences, setPreferences] = useStoredValue(
    "@priemskiyyy/simulcast-devtools",
    preferencesSchema,
    {},
  );
  const [state, setState] = createSignal(
    initialDevtoolsState(preferences().isOpen ?? props.initialIsOpen),
  );
  const panel = createMemo(() => state().panel);
  const recording = createMemo(() => state().recording);
  const { snapshot, events } = useRecording(props, recording);
  const position = createMemo(() => preferences().position ?? "bottom");
  const size = createMemo(() => {
    const { height, width } = preferences();

    return position() === "bottom"
      ? (height ?? DEFAULT_SIZE.bottom)
      : (width ?? DEFAULT_SIZE.right);
  });
  const hasUnseenError = createMemo(() => {
    const current = panel();

    if (current.status !== "CLOSED") {
      return false;
    }

    return events().some(
      (event) => event.kind === "ERROR" && event.timestamp > current.closedAt,
    );
  });

  const dispatch = (action: DevtoolsAction) => {
    setState((current) => devtoolsReducer(current, action));
  };
  const handleSizeChange = (next: number) => {
    const key = position() === "bottom" ? "height" : "width";
    setPreferences({ ...preferences(), [key]: next });
  };
  const handleDock = () => {
    const next: PanelPosition = position() === "bottom" ? "right" : "bottom";
    setPreferences({ ...preferences(), position: next });
  };

  // Only the panel state is tracked here; reading the preferences would re-run this on its own write.
  createEffect(() => {
    const isOpen = panel().status === "OPEN";
    setPreferences({ ...untrack(preferences), isOpen });
  });

  return (
    <div class="root" data-simulcast-devtools="">
      <style>{styles}</style>
      {(() => {
        const current = panel();

        if (current.status === "OPEN") {
          return (
            <DevtoolsPanel
              snapshot={snapshot()}
              events={events()}
              recording={recording()}
              autoFocus={current.focusPanel}
              position={position()}
              size={size()}
              onSizeChange={handleSizeChange}
              onDock={handleDock}
              onTogglePause={() => dispatch({ type: "TOGGLE_PAUSE" })}
              onCapturePayloadsChange={(enabled) =>
                dispatch({ type: "SET_CAPTURE_PAYLOADS", enabled })
              }
              onClear={props.log.clear}
              onClose={() => dispatch({ type: "CLOSE", at: Date.now() })}
            />
          );
        }

        if (current.status === "CLOSED") {
          return (
            <Launcher
              connection={snapshot().connection}
              hasUnseenError={hasUnseenError()}
              autoFocus={current.focusLauncher}
              onOpen={() => dispatch({ type: "OPEN" })}
            />
          );
        }

        return assertUnreachable(current);
      })()}
    </div>
  );
};
