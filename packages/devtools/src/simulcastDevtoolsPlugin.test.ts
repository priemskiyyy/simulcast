import { TanStackDevtoolsCore } from "@tanstack/devtools";
import type { TanStackDevtoolsPlugin } from "@tanstack/devtools";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { simulcastDevtoolsPlugin } from "src/simulcastDevtoolsPlugin";
import {
  createClient,
  stubResizeObserver,
  waitForPluginPane,
} from "src/testing/fixtures";

beforeEach(() => {
  stubResizeObserver();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

test("renders the inspector in a TanStack Devtools pane with the shell's theme and unmounts it with the pane", async () => {
  const { client, publish } = createClient();
  const plugin: TanStackDevtoolsPlugin = simulcastDevtoolsPlugin({ client });
  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true, theme: "light" },
    plugins: [{ ...plugin, defaultOpen: true }],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { host, shadow } = await waitForPluginPane("simulcast");

  expect(host.dataset.theme).toBe("light");
  client.connect();
  client.channel("rooms:one").subscribe(() => {});
  await publish("rooms:one", "message-created");
  expect(shadow.textContent).toContain("rooms:one");
  expect(shadow.textContent).toContain("message-created");
  shell.unmount();
  expect(host.parentElement).toBeNull();
});

test("a plugin for another client replaces the inspector in the pane", async () => {
  const { client } = createClient();
  const { client: nextClient } = createClient();
  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true },
    plugins: [{ ...simulcastDevtoolsPlugin({ client }), defaultOpen: true }],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { host } = await waitForPluginPane("simulcast");
  const next = simulcastDevtoolsPlugin({ client: nextClient });
  const render = vi.spyOn(next, "render");

  shell.setConfig({ plugins: [{ ...next, defaultOpen: true }] });
  await vi.waitFor(() => {
    expect(render).toHaveBeenCalled();
  });

  const pane = document.querySelector('[data-testid="plugin-pane-simulcast"]');
  const hosts = [
    ...(pane?.querySelectorAll("[data-simulcast-devtools]") ?? []),
  ];

  expect(hosts).toHaveLength(1);
  expect(hosts).not.toContain(host);
  expect(host.isConnected).toBe(false);
  shell.unmount();
});

test("a plugin created again for the same client keeps one inspector in the pane", async () => {
  const { client } = createClient();
  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true },
    plugins: [{ ...simulcastDevtoolsPlugin({ client }), defaultOpen: true }],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { host } = await waitForPluginPane("simulcast");

  const next = simulcastDevtoolsPlugin({ client });
  const render = vi.fn(next.render);

  shell.setConfig({ plugins: [{ ...next, render, defaultOpen: true }] });
  await vi.waitFor(() => {
    expect(render).toHaveBeenCalled();
  });

  const pane = document.querySelector('[data-testid="plugin-pane-simulcast"]');

  expect([
    ...(pane?.querySelectorAll("[data-simulcast-devtools]") ?? []),
  ]).toEqual([host]);
  shell.unmount();
});
