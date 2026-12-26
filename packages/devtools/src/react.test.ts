import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import type { TanStackDevtoolsReactPlugin } from "@tanstack/react-devtools";
import { act, cleanup, render } from "@testing-library/react";
import { Fragment, StrictMode, createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  SimulcastDevtools,
  SimulcastDevtoolsPanel,
  simulcastDevtoolsPlugin,
} from "src/react";
import {
  createClient,
  getDevtoolsHost,
  stubResizeObserver,
  waitForPluginPane,
} from "src/testing/fixtures";
import { afterEach, expect, test, vi } from "vitest";
import type { DevtoolsTheme } from "@priemskiyyy/simulcast-devtools";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const shadowText = (container: HTMLElement) =>
  container.querySelector("[data-simulcast-devtools]")?.shadowRoot
    ?.textContent ?? "";

test("the React wrapper mounts the inspector for the provider's client and removes it on unmount", () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const view = render(
    createElement(
      StrictMode,
      null,
      createElement(
        RealtimeProvider,
        { client },
        createElement(SimulcastDevtools, { initialIsOpen: true }),
      ),
    ),
  );

  const active = () =>
    connections.filter((connection) => connection.disposeCount === 0);

  expect(shadowText(view.container)).toContain("All channels");
  expect(active()).toHaveLength(1);
  view.unmount();
  expect(active()).toHaveLength(0);
});

test("server rendering emits only the host element and opens no connections", () => {
  const { adapter, connections } = createMockAdapter();
  const html = renderToString(
    createElement(
      RealtimeProvider,
      { client: new RealtimeClient({ adapter }) },
      createElement(SimulcastDevtools, { initialIsOpen: true }),
    ),
  );

  expect(html).toBe('<div data-simulcast-devtools=""></div>');
  expect(connections).toEqual([]);
});

test("the panel keeps one host under StrictMode, restyles it in place, and removes it on unmount", () => {
  const { client } = createClient();
  const panel = (theme: DevtoolsTheme) =>
    createElement(
      StrictMode,
      null,
      createElement(
        RealtimeProvider,
        { client },
        createElement(SimulcastDevtoolsPanel, { theme }),
      ),
    );
  const view = render(panel("dark"));
  const { host } = getDevtoolsHost(view.container);

  expect(
    view.container.querySelectorAll("[data-simulcast-devtools]"),
  ).toHaveLength(1);
  expect(host.dataset.theme).toBe("dark");
  view.rerender(panel("light"));
  expect(getDevtoolsHost(view.container).host).toBe(host);
  expect(host.dataset.theme).toBe("light");
  view.unmount();
  expect(host.parentElement).toBeNull();
});

test("the plugin renders the panel in a TanStack Devtools pane with the shell's theme", async () => {
  stubResizeObserver();
  const { client, publish } = createClient();
  const plugin: TanStackDevtoolsReactPlugin = simulcastDevtoolsPlugin({
    client,
  });
  const view = render(
    createElement(TanStackDevtools, {
      config: { defaultOpen: true, theme: "light" },
      plugins: [{ ...plugin, defaultOpen: true }],
    }),
  );
  const { host, shadow } = await waitForPluginPane("simulcast");

  expect(host.dataset.theme).toBe("light");
  client.connect();
  client.channel("rooms:one").subscribe(() => {});
  await act(() => publish("rooms:one", "message-created"));
  expect(shadow.textContent).toContain("message-created");
  view.unmount();
  expect(host.isConnected).toBe(false);
});

test("a plugin created again on every render keeps its panel", async () => {
  stubResizeObserver();
  const { client } = createClient();
  const Shell = ({ title }: { title: string }) =>
    createElement(
      Fragment,
      null,
      createElement("h1", null, title),
      createElement(TanStackDevtools, {
        config: { defaultOpen: true },
        plugins: [
          { ...simulcastDevtoolsPlugin({ client }), defaultOpen: true },
        ],
      }),
    );
  const view = render(createElement(Shell, { title: "Inbox" }));
  const { host } = await waitForPluginPane("simulcast");

  view.rerender(createElement(Shell, { title: "Settings" }));
  await act(async () => {});

  expect(host.isConnected).toBe(true);
  expect((await waitForPluginPane("simulcast")).host).toBe(host);
});

test("a plugin for another client replaces the panel", async () => {
  stubResizeObserver();
  const { client } = createClient();
  const { client: nextClient } = createClient();
  const Shell = ({ current }: { current: RealtimeClient }) =>
    createElement(TanStackDevtools, {
      config: { defaultOpen: true },
      plugins: [
        { ...simulcastDevtoolsPlugin({ client: current }), defaultOpen: true },
      ],
    });
  const view = render(createElement(Shell, { current: client }));
  const { host } = await waitForPluginPane("simulcast");

  view.rerender(createElement(Shell, { current: nextClient }));
  await vi.waitFor(() => {
    const pane = document.querySelector(
      '[data-testid="plugin-pane-simulcast"]',
    );

    expect(host.isConnected).toBe(false);
    expect(
      pane?.querySelectorAll("[data-simulcast-devtools]") ?? [],
    ).toHaveLength(1);
  });
});

test("closing the plugin's tab unmounts the panel and reopening it mounts it again", async () => {
  stubResizeObserver();
  const { client } = createClient();

  render(
    createElement(TanStackDevtools, {
      config: { defaultOpen: true },
      plugins: [{ ...simulcastDevtoolsPlugin({ client }), defaultOpen: true }],
    }),
  );

  const { host } = await waitForPluginPane("simulcast");
  const close = document.querySelector('button[aria-label="Close Simulcast"]');

  if (!(close instanceof HTMLButtonElement)) {
    throw new Error("Expected the Simulcast tab's close button");
  }

  await act(async () => close.click());
  expect(host.parentElement).toBeNull();

  const reopen = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Simulcast",
  );

  if (reopen === undefined) {
    throw new Error("Expected the button that reopens Simulcast");
  }

  await act(async () => reopen.click());

  const reopened = await waitForPluginPane("simulcast");

  expect(reopened.host).not.toBe(host);
  expect(reopened.shadow.textContent).toContain("All channels");
});

test("a render of the application leaves the settings of the inspector alone", () => {
  const { client } = createClient();
  const application = () =>
    createElement(
      RealtimeProvider,
      { client },
      createElement(SimulcastDevtools, { initialIsOpen: true }),
    );
  const view = render(application());
  const root = () =>
    view.container.querySelector("[data-simulcast-devtools]")?.shadowRoot;
  const pause = [...(root()?.querySelectorAll("button") ?? [])].find(
    (button) =>
      button.getAttribute("aria-label") === "Pause" ||
      button.textContent === "Pause",
  );
  act(() => pause?.click());
  expect(root()?.innerHTML).toContain("Resume");

  view.rerender(application());

  expect(root()?.innerHTML).toContain("Resume");
});
