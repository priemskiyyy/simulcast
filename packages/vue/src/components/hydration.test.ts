// @vitest-environment jsdom
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { RealtimeProvider } from "src/components/RealtimeProvider";
import { useChannel } from "src/composables/useChannel";
import { useChannelStatus } from "src/composables/useChannelStatus";
import { useConnectionState } from "src/composables/useConnectionState";
import { useNativeChannel } from "src/composables/useNativeChannel";
import { useNativeConnection } from "src/composables/useNativeConnection";
import { expect, onTestFinished, test, vi } from "vitest";
import { createSSRApp, defineAsyncComponent, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";

const createClient = () =>
  new RealtimeClient({
    adapter: createMockAdapter({
      onConnect: ({ observer }) => observer.state("connected"),
      onSubscribe: ({ observer }) => observer.state("subscribed"),
    }).adapter,
  });

const Status = defineComponent(() => {
  const connection = useConnectionState();
  const status = useChannelStatus("rooms:one");
  const native = useNativeConnection();
  const channel = useNativeChannel("rooms:one");

  return () =>
    h(
      "span",
      [
        connection.value,
        status.value.state,
        native.value === null ? "no connection" : "a connection",
        channel.value === null ? "no channel" : "a channel",
      ].join(", "),
    );
});

test("a component that hydrates after its provider has connected starts from what the server rendered", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  let load = () => {};
  const loading = new Promise<typeof Status>((resolve) => {
    load = () => resolve(Status);
  });

  const createApp = (Late: typeof Status, client: RealtimeClient) => {
    const Listener = defineComponent(() => {
      useChannel("rooms:one", () => {});

      return () => null;
    });

    return createSSRApp(
      defineComponent(
        () => () =>
          h(
            RealtimeProvider,
            { client },
            {
              default: () => [h(Listener), h("div", [h(Late)])],
            },
          ),
      ),
    );
  };

  const container = document.createElement("main");

  container.innerHTML = await renderToString(createApp(Status, createClient()));

  const span = container.querySelector("span");

  expect(span?.textContent).toBe(
    "disconnected, detached, no connection, no channel",
  );

  const client = createClient();
  const app = createApp(
    defineAsyncComponent(() => loading),
    client,
  );

  app.mount(container);
  onTestFinished(() => app.unmount());
  expect(client.connection.get()).toBe("connected");
  load();

  await expect
    .poll(() => span?.textContent)
    .toBe("connected, subscribed, a connection, a channel");
  expect(container.querySelector("span")).toBe(span);
  expect(warn).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});
