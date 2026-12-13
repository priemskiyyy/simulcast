import { SimulcastDevtoolsPanel } from "src/SimulcastDevtoolsPanel";
import type { SimulcastDevtoolsPanelOptions } from "src/SimulcastDevtoolsPanel";
import type { DevtoolsTheme } from "src/types/DevtoolsTheme";
import { getPluginPanel } from "src/utils/internal/getPluginPanel";
import { mountPluginPanel } from "src/utils/internal/mountPluginPanel";

/**
 * The inspector as a TanStack Devtools plugin for `TanStackDevtoolsCore`. It
 * renders a `SimulcastDevtoolsPanel` in the plugin's pane, follows the shell's
 * theme, and unmounts when the pane closes. React applications use the plugin
 * from `@priemskiyyy/simulcast-devtools/react` instead.
 *
 * @example
 * ```ts
 * new TanStackDevtoolsCore({
 *   plugins: [simulcastDevtoolsPlugin({ client: realtime })],
 * }).mount(document.body);
 * ```
 */
export const simulcastDevtoolsPlugin = (
  options: SimulcastDevtoolsPanelOptions,
) => {
  const panel = getPluginPanel(
    options.client,
    () => new SimulcastDevtoolsPanel(options),
  );

  return {
    id: "simulcast",
    name: "Simulcast",
    render: (container: HTMLElement, { theme }: { theme: DevtoolsTheme }) => {
      mountPluginPanel(container, panel, theme);
    },
    destroy: () => {
      panel.unmount();
    },
  };
};
