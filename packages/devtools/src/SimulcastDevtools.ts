import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import type { RealtimeClient } from "@priemskiyyy/simulcast";
import { Devtools } from "src/components/Devtools";
import { createRecordingSource } from "src/utils/createRecordingSource";

export type SimulcastDevtoolsOptions = {
  client: RealtimeClient;
  /** Opens the panel on the first visit. Later visits restore the last open state. */
  initialIsOpen?: boolean;
  /** Events kept in memory. Defaults to 200, clamped to 1–1000. */
  maxEvents?: number;
};

/**
 * Framework-independent inspector for one client. Mount it into any element:
 * the panel renders in a shadow root, so host styles never leak in or out.
 * Recording runs while mounted, also when collapsed, and never creates
 * subscriptions. The framework wrappers under `@priemskiyyy/simulcast-devtools/react`,
 * `/vue`, `/solid`, and `/svelte` read the client from their provider.
 *
 * @example
 * ```ts
 * const devtools = new SimulcastDevtools({ client: realtime });
 * devtools.mount(document.body.appendChild(document.createElement("div")));
 * ```
 */
export class SimulcastDevtools {
  #recording: ReturnType<typeof createRecordingSource>;
  #initialIsOpen: boolean;
  #dispose: (() => void) | null = null;

  constructor({
    client,
    initialIsOpen = false,
    maxEvents = 200,
  }: SimulcastDevtoolsOptions) {
    this.#recording = createRecordingSource(client, maxEvents);
    this.#initialIsOpen = initialIsOpen;
  }

  /** Renders into `element` through a shadow root and starts recording. Throws when already mounted. */
  mount = (element: HTMLElement) => {
    if (this.#dispose !== null) {
      throw new Error(
        "Simulcast devtools are already mounted. Call unmount() first.",
      );
    }

    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
    this.#dispose = render(
      () =>
        createComponent(Devtools, {
          ...this.#recording.source,
          initialIsOpen: this.#initialIsOpen,
        }),
      root,
    );
  };

  /** Removes the panel and stops recording. Recorded events survive until the next mount. */
  unmount = () => {
    if (this.#dispose === null) {
      return;
    }

    this.#dispose();
    this.#dispose = null;
  };

  /** Points the inspector at another client, for example after the endpoint changed. */
  setClient = (client: RealtimeClient) => {
    this.#recording.setClient(client);
  };

  setMaxEvents = (maxEvents: number) => {
    this.#recording.setMaxEvents(maxEvents);
  };
}
