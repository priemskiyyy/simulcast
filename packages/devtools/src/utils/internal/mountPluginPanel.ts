import type { SimulcastDevtoolsPanel } from "src/SimulcastDevtoolsPanel";
import type { DevtoolsTheme } from "src/types/DevtoolsTheme";

type PluginPanel = Pick<SimulcastDevtoolsPanel, "mount" | "unmount">;

// TanStack Devtools renders a plugin for another client into the same pane
// without destroying the previous plugin.
const mountedPanels = new WeakMap<HTMLElement, PluginPanel>();

export const mountPluginPanel = (
  container: HTMLElement,
  panel: PluginPanel,
  theme: DevtoolsTheme,
) => {
  const mounted = mountedPanels.get(container);

  if (mounted !== undefined && mounted !== panel) {
    mounted.unmount();
  }

  mountedPanels.set(container, panel);
  panel.mount(container, { theme });
};
