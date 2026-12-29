import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { vi } from "vitest";

export const createClient = () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const publish = async (channel: string, text: string) => {
    const subscription = connections
      .filter((connection) => connection.disposeCount === 0)
      .flatMap((connection) => connection.subscriptions)
      .find(
        (current) => current.channel === channel && current.disposeCount === 0,
      );

    if (subscription === undefined) {
      throw new Error(`Expected an active subscription to ${channel}`);
    }

    subscription.observer.publication({
      event: text,
      data: { text },
      native: { data: { text } },
    });
    await Promise.resolve();
  };

  return { client, publish };
};

export const getDevtoolsHost = (container: ParentNode) => {
  const host = container.querySelector("[data-simulcast-devtools]");

  if (!(host instanceof HTMLElement) || host.shadowRoot === null) {
    throw new Error("Expected the devtools host and its shadow root");
  }

  return { host, shadow: host.shadowRoot };
};

/** Lets the TanStack Devtools shell mount in jsdom, which cannot measure its panes. */
export const prepareShell = () => {
  // The shell keeps its styles in the element that a browser finds as `window._goober`. Without it, it adds a `<style>`
  // for each class, which jsdom parses and role queries look through. In a `<template>` they cost nothing.
  vi.stubGlobal("_goober", document.createElement("template"));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
};

export const waitForPluginPane = async (pluginId: string) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const pane = document.querySelector(
      `[data-testid="plugin-pane-${pluginId}"]`,
    );
    const host = pane?.querySelector("[data-simulcast-devtools]");

    if (host instanceof HTMLElement && host.shadowRoot !== null) {
      return { host, shadow: host.shadowRoot };
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for the ${pluginId} pane to render`);
};
