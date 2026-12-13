import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import type { RealtimeClient } from "@priemskiyyy/simulcast";
import { EmbeddedDevtools } from "src/components/EmbeddedDevtools";
import type { SimulcastDevtoolsOptions } from "src/SimulcastDevtools";
import type { DevtoolsTheme } from "src/types/DevtoolsTheme";
import { createRecordingSource } from "src/utils/createRecordingSource";

export type SimulcastDevtoolsPanelOptions = Omit<
  SimulcastDevtoolsOptions,
  "initialIsOpen"
>;

type MountedPanel = {
  container: HTMLElement;
  host: HTMLElement;
  dispose: () => void;
};

/**
 * The inspector without the launcher, close, dock, and resize controls, for a
 * page or a devtools shell of your own. It fills the element it mounts into
 * and records like `SimulcastDevtools`. `simulcastDevtoolsPlugin` mounts it
 * into a TanStack Devtools pane.
 *
 * @example
 * ```ts
 * const panel = new SimulcastDevtoolsPanel({ client: realtime });
 * panel.mount(document.body.appendChild(document.createElement("div")), {
 *   theme: "dark",
 * });
 * ```
 */
export class SimulcastDevtoolsPanel {
  #recording: ReturnType<typeof createRecordingSource>;
  #mounted: MountedPanel | null = null;

  constructor({ client, maxEvents = 200 }: SimulcastDevtoolsPanelOptions) {
    this.#recording = createRecordingSource(client, maxEvents);
  }

  /**
   * Renders into `container` and starts recording. Mounting into the same
   * container again only applies `theme`; another container moves the panel.
   * Without a theme the panel follows the system colour scheme.
   */
  mount = (
    container: HTMLElement,
    { theme }: { theme?: DevtoolsTheme | undefined } = {},
  ) => {
    const { host } =
      this.#mounted?.container === container
        ? this.#mounted
        : this.#mountIn(container);

    if (theme === undefined) {
      host.removeAttribute("data-theme");
      return;
    }

    host.dataset.theme = theme;
  };

  /** Removes the panel and stops recording. Recorded events survive until the next mount. */
  unmount = () => {
    if (this.#mounted === null) {
      return;
    }

    this.#mounted.dispose();
    this.#mounted.host.remove();
    this.#mounted = null;
  };

  /** Points the inspector at another client, for example after the endpoint changed. */
  setClient = (client: RealtimeClient) => {
    this.#recording.setClient(client);
  };

  setMaxEvents = (maxEvents: number) => {
    this.#recording.setMaxEvents(maxEvents);
  };

  #mountIn = (container: HTMLElement) => {
    this.unmount();

    const host = container.appendChild(document.createElement("div"));
    host.dataset.simulcastDevtools = "";
    const dispose = render(
      () => createComponent(EmbeddedDevtools, this.#recording.source),
      host.attachShadow({ mode: "open" }),
    );
    this.#mounted = { container, host, dispose };

    return this.#mounted;
  };
}
