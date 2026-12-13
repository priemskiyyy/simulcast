import type { RealtimeClient } from "@priemskiyyy/simulcast";
import type { SimulcastDevtoolsPanel } from "src/SimulcastDevtoolsPanel";

type PluginPanel = Pick<SimulcastDevtoolsPanel, "mount" | "unmount">;

// TanStack Devtools hosts create an inline plugin again on every render or
// configuration change, so each client keeps one panel with its timeline.
const panels = new WeakMap<RealtimeClient, PluginPanel>();

export const getPluginPanel = (
  client: RealtimeClient,
  createPanel: () => PluginPanel,
) => {
  const existing = panels.get(client);

  if (existing !== undefined) {
    return existing;
  }

  const panel = createPanel();

  panels.set(client, panel);

  return panel;
};
