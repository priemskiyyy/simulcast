// @vitest-environment jsdom
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import type {
  MockAdapterOptions,
  MockConnection,
} from "@priemskiyyy/simulcast/mock";
import { mount } from "@vue/test-utils";
import { RealtimeProvider } from "src/components/RealtimeProvider";
import type { RealtimeProviderProps } from "src/components/RealtimeProvider";
import { createChannelEventHooks } from "src/composables/createChannelEventHooks";
import { useChannel } from "src/composables/useChannel";
import { useChannelDemand } from "src/composables/useChannelDemand";
import { useChannelStatus } from "src/composables/useChannelStatus";
import { useConnectionState } from "src/composables/useConnectionState";
import { useNativeChannel } from "src/composables/useNativeChannel";
import { useNativeConnection } from "src/composables/useNativeConnection";
import { useRealtimeClient } from "src/composables/useRealtimeClient";
import { expect, test, vi } from "vitest";
import { defineComponent, h, nextTick, ref, shallowRef } from "vue";
import type { Ref } from "vue";

const createHarness = (options?: MockAdapterOptions) => {
  const { adapter, connections } = createMockAdapter(options);
  const client = new RealtimeClient({ adapter });

  return { client, connections };
};

const mountInProvider = (
  props: RealtimeProviderProps,
  setup: () => () => ReturnType<typeof h> | null,
) =>
  mount(
    defineComponent(() => {
      const Child = defineComponent(setup);

      return () => h(RealtimeProvider, props, { default: () => h(Child) });
    }),
  );

const activeChannels = (connection: MockConnection | undefined) =>
  connection?.subscriptions
    .filter((subscription) => subscription.disposeCount === 0)
    .map((subscription) => subscription.channel);

const subscriptionFor = (connections: MockConnection[], channel: string) => {
  const subscription = connections
    .flatMap((connection) => connection.subscriptions)
    .filter((candidate) => candidate.channel === channel)
    .filter((candidate) => candidate.disposeCount === 0)
    .at(-1);

  if (subscription === undefined) {
    throw new Error(`Expected an active subscription to ${channel}`);
  }

  return subscription;
};

test("the provider connects after mount, exposes the client as a ref, and disconnects on unmount", () => {
  const { client, connections } = createHarness();
  let injected: Readonly<Ref<RealtimeClient>> | undefined;
  const wrapper = mountInProvider({ client }, () => {
    injected = useRealtimeClient();
    return () => null;
  });

  expect(injected?.value).toBe(client);
  expect(connections).toHaveLength(1);
  expect(client.native.get()).toBe(connections[0]);
  wrapper.unmount();
  expect(connections[0]?.disposeCount).toBe(1);
  expect(client.native.get()).toBeNull();
});

test("a component that mounts after its provider has connected never shows a value from before", async () => {
  const { client } = createHarness({
    onConnect: (connection) => connection.observer.state("connected"),
  });
  const isShown = ref(false);
  const rendered: string[] = [];
  const Late = defineComponent(() => {
    const connection = useConnectionState();

    return () => {
      rendered.push(connection.value);

      return null;
    };
  });
  const wrapper = mountInProvider(
    { client },
    () => () => (isShown.value ? h(Late) : null),
  );

  isShown.value = true;
  await nextTick();

  expect(rendered).toEqual(["connected"]);
  wrapper.unmount();
});

test("composables require a provider", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(() =>
    mount(
      defineComponent(() => {
        useConnectionState();
        return () => null;
      }),
    ),
  ).toThrow("within a RealtimeProvider");
  warn.mockRestore();
});

test("the session ID and enabled flag control the connection while object identity is inert", async () => {
  const { client, connections } = createHarness({
    onConnect: (connection) => connection.observer.state("connecting"),
  });
  const session = ref<NonNullable<RealtimeProviderProps["session"]>>({
    id: "one",
  });
  const wrapper = mount(
    defineComponent(() => {
      const Child = defineComponent(() => {
        useChannel("rooms:one", () => {});
        const connection = useConnectionState();
        return () => h("span", connection.value);
      });

      return () =>
        h(
          RealtimeProvider,
          { client, session: session.value },
          { default: () => h(Child) },
        );
    }),
  );

  await nextTick();
  expect(connections).toHaveLength(1);
  expect(activeChannels(connections[0])).toEqual(["rooms:one"]);
  expect(wrapper.text()).toBe("connecting");
  session.value = { id: "one" };
  await nextTick();
  expect(connections).toHaveLength(1);
  session.value = { id: "two" };
  await nextTick();
  expect(connections).toHaveLength(2);
  expect(connections[0]?.disposeCount).toBe(1);
  expect(activeChannels(connections[1])).toEqual(["rooms:one"]);
  session.value = { id: "two", enabled: false };
  await nextTick();
  expect(connections[1]?.disposeCount).toBe(1);
  expect(wrapper.text()).toBe("disconnected");
  session.value = { id: "two", enabled: true };
  await nextTick();
  expect(connections).toHaveLength(3);
  wrapper.unmount();
});

test("useNativeConnection follows the session's native client", async () => {
  const { client, connections } = createHarness();
  const session = ref<NonNullable<RealtimeProviderProps["session"]>>({
    id: "one",
    enabled: false,
  });
  let native: Readonly<Ref<unknown>> | undefined;
  const wrapper = mount(
    defineComponent(() => {
      const Child = defineComponent(() => {
        native = useNativeConnection();
        return () => null;
      });

      return () =>
        h(
          RealtimeProvider,
          { client, session: session.value },
          { default: () => h(Child) },
        );
    }),
  );

  await nextTick();
  expect(native?.value).toBeNull();
  session.value = { id: "one", enabled: true };
  await nextTick();
  expect(native?.value).toBe(connections[0]);
  session.value = { id: "two", enabled: true };
  await nextTick();
  expect(connections).toHaveLength(2);
  expect(native?.value).toBe(connections[1]);
  wrapper.unmount();
});

test("useChannel shares a subscription, follows a reactive channel, and honours enabled", async () => {
  const { client, connections } = createHarness();
  const first = vi.fn();
  const second = vi.fn();
  const channel = ref("rooms:one");
  const enabled = ref(true);
  const wrapper = mountInProvider({ client }, () => {
    useChannel(channel, first, {
      enabled,
      parse: (data) => `${String(data)}!`,
    });
    useChannel(() => channel.value, second);
    return () => null;
  });

  expect(activeChannels(connections[0])).toEqual(["rooms:one"]);
  const subscription = subscriptionFor(connections, "rooms:one");
  subscription.observer.publication({ data: "hello", native: null });
  expect(first).toHaveBeenCalledExactlyOnceWith("hello!", {
    data: "hello",
    native: null,
  });
  expect(second).toHaveBeenCalledTimes(1);

  enabled.value = false;
  await nextTick();
  expect(subscriptionFor(connections, "rooms:one")).toBe(subscription);
  subscription.observer.publication({ data: "again", native: null });
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);

  channel.value = "rooms:two";
  await nextTick();
  expect(subscription.disposeCount).toBe(1);
  expect(activeChannels(connections[0])).toEqual(["rooms:two"]);
  wrapper.unmount();
  expect(activeChannels(connections[0])).toEqual([]);
});

test("a handler that switches the room does not hear the message that came along", async () => {
  const { client, connections } = createHarness();
  const channel = ref("rooms:one");
  const received: string[] = [];
  mountInProvider({ client }, () => {
    useChannel<string>(channel, (text) => {
      received.push(`${channel.value}: ${text}`);
      channel.value = "rooms:two";
    });
    return () => null;
  });
  const { observer } = subscriptionFor(connections, "rooms:one");
  observer.publication({ data: "first", native: null });
  observer.publication({ data: "second", native: null });
  await nextTick();
  subscriptionFor(connections, "rooms:two").observer.publication({
    data: "third",
    native: null,
  });

  expect(received).toEqual(["rooms:one: first", "rooms:two: third"]);
});

test("a handler that stops listening does not hear the message that came along", () => {
  const { client, connections } = createHarness();
  const enabled = ref(true);
  const received: string[] = [];
  mountInProvider({ client }, () => {
    useChannel<string>(
      "rooms:one",
      (text) => {
        received.push(text);
        enabled.value = false;
      },
      { enabled },
    );
    return () => null;
  });
  const { observer } = subscriptionFor(connections, "rooms:one");
  observer.publication({ data: "first", native: null });
  observer.publication({ data: "second", native: null });

  expect(received).toEqual(["first"]);
});

test("equal channel values from a changed source do not resubscribe", async () => {
  const { client, connections } = createHarness();
  const room = ref({ channel: "rooms:one", enabled: true });
  const wrapper = mountInProvider({ client }, () => {
    useChannel(
      () => room.value.channel,
      () => {},
      {
        enabled: () => room.value.enabled,
      },
    );
    return () => null;
  });
  const subscription = subscriptionFor(connections, "rooms:one");

  room.value = { channel: "rooms:one", enabled: true };
  await nextTick();

  expect(subscriptionFor(connections, "rooms:one")).toBe(subscription);
  expect(subscription.disposeCount).toBe(0);
  wrapper.unmount();
});

test("status and connection refs follow adapter reports", async () => {
  const { client, connections } = createHarness({
    onSubscribe: (subscription) => subscription.observer.state("subscribing"),
  });
  const wrapper = mountInProvider({ client }, () => {
    useChannel("rooms:one", () => {});
    const status = useChannelStatus("rooms:one");
    const connection = useConnectionState();
    return () => h("span", `${connection.value}/${status.value.state}`);
  });

  await nextTick();
  expect(wrapper.text()).toBe("disconnected/subscribing");
  connections[0]?.observer.state("connected");
  subscriptionFor(connections, "rooms:one").observer.state("subscribed");
  await nextTick();
  expect(wrapper.text()).toBe("connected/subscribed");
  wrapper.unmount();
});

test("typed events match provider event names without a decoder", () => {
  const { client, connections } = createHarness();
  type Events = { created: { channel: "rooms"; payload: unknown } };
  const { useChannelEvent } = createChannelEventHooks<Events>();
  const onCreated = vi.fn();
  const wrapper = mountInProvider({ client }, () => {
    useChannelEvent("rooms", "created", onCreated);
    return () => null;
  });
  const subscription = subscriptionFor(connections, "rooms");

  subscription.observer.publication({
    event: "deleted",
    data: 1,
    native: null,
  });
  subscription.observer.publication({
    event: "created",
    data: 2,
    native: null,
  });

  expect(onCreated).toHaveBeenCalledExactlyOnceWith(2, {
    event: "created",
    data: 2,
    native: null,
  });
  wrapper.unmount();
});

test("useChannelDemand opens a subscription and releases it with its consumer", async () => {
  const { client, connections } = createHarness();
  const listening = ref(true);
  const wrapper = mountInProvider({ client }, () => {
    useChannelDemand("rooms:one", { enabled: listening });

    return () => null;
  });

  await nextTick();
  expect(activeChannels(connections[0])).toEqual(["rooms:one"]);
  // It consumes nothing, so a publication reaches no handler and cannot throw.
  subscriptionFor(connections, "rooms:one").observer.publication({
    data: 1,
    native: null,
  });

  listening.value = false;
  await nextTick();
  expect(activeChannels(connections[0])).toEqual([]);
  wrapper.unmount();
});

test("useNativeChannel follows the demanded subscription without opening one", async () => {
  const { client, connections } = createHarness();
  const demanded = ref(false);
  let native: Readonly<Ref<unknown>> | undefined;
  const wrapper = mount(
    defineComponent(() => {
      const Child = defineComponent(() => {
        useChannel("rooms:one", () => {}, { enabled: demanded });
        native = useNativeChannel("rooms:one");
        return () => null;
      });

      return () => h(RealtimeProvider, { client }, { default: () => h(Child) });
    }),
  );

  await nextTick();
  // Observing alone opens nothing.
  expect(native?.value).toBeNull();
  expect(connections[0]?.subscriptions).toEqual([]);

  demanded.value = true;
  await nextTick();
  expect(native?.value).toBe(connections[0]?.subscriptions[0]);

  demanded.value = false;
  await nextTick();
  expect(native?.value).toBeNull();
  wrapper.unmount();
});

test("a new client shows its own state, and not the last one of the old client", async () => {
  const first = createHarness({
    onConnect: ({ observer }) => observer.state("connected"),
  });
  const second = createHarness({
    onConnect: ({ observer }) => observer.state("connecting"),
  });
  // The application connects them, so neither says anything while they are exchanged.
  first.client.connect();
  second.client.connect();
  const client = shallowRef(first.client);
  const wrapper = mount(
    defineComponent(() => {
      const Child = defineComponent(() => {
        const connection = useConnectionState();
        return () => h("span", connection.value);
      });

      return () =>
        h(
          RealtimeProvider,
          { client: client.value, session: { enabled: false } },
          { default: () => h(Child) },
        );
    }),
  );
  await nextTick();
  expect(wrapper.text()).toBe("connected");

  client.value = second.client;
  await nextTick();

  expect(wrapper.text()).toBe("connecting");
  wrapper.unmount();
});
