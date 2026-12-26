import { useRealtimeClient } from "@priemskiyyy/simulcast-react";
import { createElement, useCallback, useEffect, useState } from "react";
import { getPluginPanel } from "src/utils/internal/getPluginPanel";
import {
  SimulcastDevtools as Devtools,
  SimulcastDevtoolsPanel as DevtoolsPanel,
} from "@priemskiyyy/simulcast-devtools";
import type {
  DevtoolsTheme,
  SimulcastDevtoolsOptions,
  SimulcastDevtoolsPanelOptions,
} from "@priemskiyyy/simulcast-devtools";

export type SimulcastDevtoolsProps = Omit<SimulcastDevtoolsOptions, "client">;

export type SimulcastDevtoolsPanelProps = Omit<
  SimulcastDevtoolsPanelOptions,
  "client"
> & {
  /** Follows the system colour scheme when omitted. */
  theme?: DevtoolsTheme | undefined;
};

/**
 * Mounts the inspector for the nearest `RealtimeProvider`. Renders an empty
 * host element on the server and follows the provider's client after mount.
 *
 * @example
 * ```tsx
 * <RealtimeProvider client={realtime}>
 *   <App />
 *   {import.meta.env.DEV ? <SimulcastDevtools /> : null}
 * </RealtimeProvider>
 * ```
 */
export const SimulcastDevtools = ({
  initialIsOpen = false,
  maxEvents = 200,
}: SimulcastDevtoolsProps) => {
  const client = useRealtimeClient();
  const [devtools] = useState(
    () => new Devtools({ client, initialIsOpen, maxEvents }),
  );

  useEffect(() => {
    devtools.setClient(client);
  }, [devtools, client]);

  useEffect(() => {
    devtools.setMaxEvents(maxEvents);
  }, [devtools, maxEvents]);

  // React calls a new function again, which would mount the inspector anew on every render.
  const handleHostRef = useCallback(
    (element: HTMLDivElement | null) => {
      if (element === null) {
        return;
      }

      devtools.mount(element);
      return devtools.unmount;
    },
    [devtools],
  );

  return createElement("div", {
    ref: handleHostRef,
    "data-simulcast-devtools": "",
  });
};

type PanelHostProps = {
  panel: Pick<DevtoolsPanel, "mount" | "unmount">;
  theme: DevtoolsTheme | undefined;
};

/** Mounts a panel into its own element. A theme change restyles the mounted panel instead of remounting it. */
const PanelHost = ({ panel, theme }: PanelHostProps) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (element === null) {
      return;
    }

    panel.mount(element, { theme });
  }, [panel, element, theme]);

  useEffect(
    () => () => {
      panel.unmount();
    },
    [panel],
  );

  return createElement("div", { ref: setElement, style: { height: "100%" } });
};

/**
 * Mounts the embedded inspector for the nearest `RealtimeProvider`: no
 * launcher, close, dock, or resize controls, filling its parent. Follows the
 * provider's client after mount.
 *
 * @example
 * ```tsx
 * <RealtimeProvider client={realtime}>
 *   <aside style={{ height: 400 }}>
 *     <SimulcastDevtoolsPanel theme="dark" />
 *   </aside>
 * </RealtimeProvider>
 * ```
 */
export const SimulcastDevtoolsPanel = ({
  maxEvents = 200,
  theme,
}: SimulcastDevtoolsPanelProps) => {
  const client = useRealtimeClient();
  const [panel] = useState(() => new DevtoolsPanel({ client, maxEvents }));

  useEffect(() => {
    panel.setClient(client);
  }, [panel, client]);

  useEffect(() => {
    panel.setMaxEvents(maxEvents);
  }, [panel, maxEvents]);

  return createElement(PanelHost, { panel, theme });
};

/**
 * The inspector as a plugin for `@tanstack/react-devtools`. The shell usually
 * renders outside `RealtimeProvider`, so the plugin takes the client. It owns
 * one panel: closing the plugin's tab unmounts it and reopening mounts it again.
 *
 * @example
 * ```tsx
 * <TanStackDevtools plugins={[simulcastDevtoolsPlugin({ client: realtime })]} />
 * ```
 */
export const simulcastDevtoolsPlugin = (
  options: SimulcastDevtoolsPanelOptions,
) => {
  const panel = getPluginPanel(
    options.client,
    () => new DevtoolsPanel(options),
  );

  return {
    id: "simulcast",
    name: "Simulcast",
    render: (_container: HTMLElement, { theme }: { theme: DevtoolsTheme }) =>
      createElement(PanelHost, { panel, theme }),
    // The shell keeps the portal when the tab closes, so the host's effect cleanup never runs.
    destroy: () => {
      panel.unmount();
    },
  };
};
