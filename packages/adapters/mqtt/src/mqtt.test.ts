import { RealtimeClient } from "@priemskiyyy/simulcast";
import type { RealtimeChannel } from "@priemskiyyy/simulcast";
import { MqttClient } from "mqtt";
import type { IConnackPacket, IPublishPacket, ISubscriptionGrant } from "mqtt";
import { mqtt } from "src/mqtt";
import { beforeEach, expect, expectTypeOf, test, vi } from "vitest";

const configuration = { url: "mqtt://localhost:1" };

const connectionObserver = () => ({ state: vi.fn(), error: vi.fn() });
const subscriptionObserver = () => ({
  state: vi.fn(),
  error: vi.fn(),
  publication: vi.fn(),
});

const publishPacket = (topic: string, payload: Buffer): IPublishPacket => ({
  cmd: "publish",
  qos: 0,
  dup: false,
  retain: false,
  topic,
  payload,
});

const grantSubscription = (
  client: MqttClient,
  qos: ISubscriptionGrant["qos"],
) => {
  const subscribe = vi.mocked(client.subscribe);
  const callback = subscribe.mock.calls.at(-1)?.[2];

  if (typeof callback !== "function") {
    throw new Error("Expected the adapter to subscribe with a callback");
  }

  const [filter] = subscribe.mock.calls.at(-1) ?? [];
  callback(null, [{ topic: String(filter), qos }]);
};

// As mqtt.js does: the state first, then the event.
const open = (
  client: MqttClient,
  properties: IConnackPacket["properties"] = {},
) => {
  client.connected = true;
  client.emit("connect", { cmd: "connack", sessionPresent: false, properties });
};

/** The identifier that the adapter gave to its latest SUBSCRIBE. */
const getIdentifier = (client: MqttClient) => {
  const options = vi.mocked(client.subscribe).mock.lastCall?.[1];

  if (typeof options !== "object") {
    throw new Error("Expected the adapter to subscribe with options");
  }

  return options.properties?.subscriptionIdentifier;
};

const close = (client: MqttClient) => {
  client.connected = false;
  client.emit("close");
};

// Never connected, the real `end` reaches for a stream that does not exist.
beforeEach(() => {
  vi.spyOn(MqttClient.prototype, "connect").mockImplementation(function (
    this: MqttClient,
  ) {
    return this;
  });
  vi.spyOn(MqttClient.prototype, "end").mockImplementation(function (
    this: MqttClient,
  ) {
    return this;
  });
  // With a connection they would write to its stream.
  vi.spyOn(MqttClient.prototype, "subscribe").mockReturnThis();
  vi.spyOn(MqttClient.prototype, "unsubscribe").mockReturnThis();
});

test("creating the adapter opens nothing", () => {
  mqtt(configuration);

  expect(MqttClient.prototype.connect).not.toHaveBeenCalled();
});

test("each connect creates a fresh client that reports mapped states and errors until disposed", async () => {
  const adapter = mqtt(configuration);
  const observer = connectionObserver();
  const connection = adapter.connect(observer);
  const other = adapter.connect(connectionObserver());
  const client = connection.native;
  const error = new Error("refused");

  expect(client).toBeInstanceOf(MqttClient);
  expect(other.native).not.toBe(client);
  expect(MqttClient.prototype.connect).toHaveBeenCalledTimes(2);
  expect(observer.state).toHaveBeenCalledExactlyOnceWith("connecting");
  client.emit("connect", { cmd: "connack", sessionPresent: false });
  expect(observer.state).toHaveBeenLastCalledWith("connected");
  client.emit("offline");
  expect(observer.state).toHaveBeenLastCalledWith("connecting");
  client.emit("close");
  expect(observer.state).toHaveBeenLastCalledWith("connecting");
  client.emit("reconnect");
  expect(observer.state).toHaveBeenLastCalledWith("connecting");
  client.emit("error", error);
  expect(observer.error).toHaveBeenCalledExactlyOnceWith({ error });
  client.emit("end");
  expect(observer.state).toHaveBeenLastCalledWith("disconnected");
  const reported = observer.state.mock.calls.length;

  connection.dispose();
  connection.dispose();
  client.emit("connect", { cmd: "connack", sessionPresent: false });
  client.emit("error", error);

  await Promise.resolve();
  expect(MqttClient.prototype.end).toHaveBeenCalledTimes(1);
  expect(observer.state).toHaveBeenCalledTimes(reported);
  expect(observer.error).toHaveBeenCalledTimes(1);
  other.dispose();
});

test("a client that never reconnects reports disconnected on close", () => {
  const adapter = mqtt({ ...configuration, options: { reconnectPeriod: 0 } });
  const observer = connectionObserver();
  const connection = adapter.connect(observer);

  connection.native.emit("close");

  expect(observer.state).toHaveBeenLastCalledWith("disconnected");
  connection.dispose();
});

test("subscribe grants one filter that routes matching topics until disposed", () => {
  const adapter = mqtt({
    ...configuration,
    getSubscribeOptions: () => ({ qos: 1 }),
  });
  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  open(client);
  vi.spyOn(client, "subscribe");
  const unsubscribe = vi.spyOn(client, "unsubscribe");
  const observer = subscriptionObserver();
  const subscription = connection.subscribe({ channel: "rooms/+", observer });

  expect(client.subscribe).toHaveBeenCalledWith(
    "rooms/+",
    { qos: 1 },
    expect.any(Function),
  );
  expect(observer.state).toHaveBeenCalledExactlyOnceWith("subscribing");
  grantSubscription(client, 1);
  expect(observer.state).toHaveBeenLastCalledWith("subscribed");
  const payload = Buffer.from("hi");
  const packet = publishPacket("rooms/one", payload);
  client.emit("message", "rooms/one", payload, packet);
  client.emit(
    "message",
    "other/topic",
    payload,
    publishPacket("other/topic", payload),
  );
  expect(observer.publication).toHaveBeenCalledExactlyOnceWith({
    data: payload,
    native: packet,
  });
  client.emit("offline");
  close(client);
  expect(observer.state).toHaveBeenLastCalledWith("subscribing");
  open(client);
  expect(observer.state).toHaveBeenLastCalledWith("subscribed");

  subscription.dispose();
  subscription.dispose();
  client.emit("message", "rooms/one", payload, packet);

  expect(unsubscribe).toHaveBeenCalledExactlyOnceWith("rooms/+");
  expect(observer.publication).toHaveBeenCalledTimes(1);
  expect(observer.state).toHaveBeenCalledTimes(4);
  connection.dispose();
});

test("a rejected or failed subscription reports the reason and stops", () => {
  const adapter = mqtt(configuration);
  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  open(client);
  vi.spyOn(client, "subscribe");
  const rejected = subscriptionObserver();
  const failed = subscriptionObserver();

  connection.subscribe({ channel: "denied", observer: rejected });
  grantSubscription(client, 128);
  connection.subscribe({ channel: "broken", observer: failed });
  const callback = vi.mocked(client.subscribe).mock.calls.at(-1)?.[2];
  const error = new Error("broker refused");
  callback?.(error);

  expect(rejected.error).toHaveBeenCalledExactlyOnceWith({
    error: { topic: "denied", qos: 128 },
  });
  expect(rejected.state).toHaveBeenLastCalledWith("unsubscribed");
  expect(failed.error).toHaveBeenCalledExactlyOnceWith({ error });
  expect(failed.state).toHaveBeenLastCalledWith("unsubscribed");
  connection.dispose();
});

test("every refusal of MQTT 5 is one, also when mqtt.js does not say so", () => {
  const connection = mqtt(configuration).connect(connectionObserver());
  const observer = subscriptionObserver();

  open(connection.native);
  connection.subscribe({ channel: "denied", observer });
  // Not authorized. mqtt.js 5.7.0 and older passed it on without an error.
  // @ts-expect-error The types of mqtt.js know only 128.
  grantSubscription(connection.native, 135);

  expect(observer.error).toHaveBeenCalledOnce();
  expect(observer.state).toHaveBeenLastCalledWith("unsubscribed");
  connection.dispose();
});

test("with MQTT 5 every copy of a message goes only to the filter it was sent for", () => {
  const adapter = mqtt({ ...configuration, options: { protocolVersion: 5 } });
  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  const one = subscriptionObserver();
  const all = subscriptionObserver();
  const payload = Buffer.from("hi");

  const receive = (subscriptionIdentifier: number | number[]) => {
    client.emit("message", "rooms/one", payload, {
      ...publishPacket("rooms/one", payload),
      properties: { subscriptionIdentifier },
    });
  };

  open(client);
  connection.subscribe({ channel: "rooms/+", observer: one });

  const first = getIdentifier(client);

  connection.subscribe({ channel: "rooms/#", observer: all });

  const second = getIdentifier(client);

  if (typeof first !== "number" || typeof second !== "number") {
    throw new Error("Expected an identifier for each filter");
  }

  receive(first);
  expect(one.publication).toHaveBeenCalledTimes(1);
  expect(all.publication).toHaveBeenCalledTimes(0);

  receive(second);
  expect(one.publication).toHaveBeenCalledTimes(1);
  expect(all.publication).toHaveBeenCalledTimes(1);

  // A broker may also send one copy for all.
  receive([first, second]);
  expect(one.publication).toHaveBeenCalledTimes(2);
  expect(all.publication).toHaveBeenCalledTimes(2);
  connection.dispose();
});

test("a broker without identifiers is given none, and the topic decides", () => {
  const adapter = mqtt({ ...configuration, options: { protocolVersion: 5 } });
  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  const observer = subscriptionObserver();
  const payload = Buffer.from("hi");

  open(client, { subscriptionIdentifiersAvailable: false });
  connection.subscribe({ channel: "rooms/+", observer });

  expect(getIdentifier(client)).toBeUndefined();
  client.emit(
    "message",
    "rooms/one",
    payload,
    publishPacket("rooms/one", payload),
  );
  expect(observer.publication).toHaveBeenCalledOnce();
  connection.dispose();
});

test("an identifier and other properties of the application stay", () => {
  const properties = { subscriptionIdentifier: 7, userProperties: { a: "b" } };

  const adapter = mqtt({
    ...configuration,
    options: { protocolVersion: 5 },
    getSubscribeOptions: () => ({ qos: 1, properties }),
  });

  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  const observer = subscriptionObserver();
  const payload = Buffer.from("hi");

  open(client);
  connection.subscribe({ channel: "rooms/+", observer });
  expect(client.subscribe).toHaveBeenLastCalledWith(
    "rooms/+",
    { qos: 1, properties },
    expect.any(Function),
  );

  // Another filter can have the same one.
  for (const topic of ["rooms/one", "halls/one"]) {
    client.emit("message", topic, payload, {
      ...publishPacket(topic, payload),
      properties: { subscriptionIdentifier: 7 },
    });
  }

  expect(observer.publication).toHaveBeenCalledOnce();
  connection.dispose();
});

test("matching messages arrive while acknowledgement is pending and after it succeeds", () => {
  const connection = mqtt(configuration).connect(connectionObserver());
  const client = connection.native;
  open(client);
  vi.spyOn(client, "subscribe");
  const observer = subscriptionObserver();
  connection.subscribe({ channel: "rooms/+", observer });
  const early = Buffer.from("before acknowledgement");
  const confirmed = Buffer.from("after acknowledgement");

  client.emit("message", "rooms/one", early, publishPacket("rooms/one", early));
  expect(observer.state).toHaveBeenLastCalledWith("subscribing");
  expect(observer.publication).toHaveBeenCalledExactlyOnceWith({
    data: early,
    native: publishPacket("rooms/one", early),
  });
  grantSubscription(client, 1);
  client.emit(
    "message",
    "rooms/one",
    confirmed,
    publishPacket("rooms/one", confirmed),
  );
  expect(observer.publication).toHaveBeenCalledTimes(2);
  expect(observer.publication).toHaveBeenLastCalledWith({
    data: confirmed,
    native: publishPacket("rooms/one", confirmed),
  });
  expect(observer.state).toHaveBeenLastCalledWith("subscribed");
  connection.dispose();
});

test.each(["rejected grant", "callback error"])(
  "%s blocks delivery before notifying observers and stays rejected across reconnects",
  (failure) => {
    const connection = mqtt(configuration).connect(connectionObserver());
    const client = connection.native;
    open(client);
    const subscribe = vi.spyOn(client, "subscribe");
    const observer = subscriptionObserver();
    const payload = Buffer.from("received through another filter");
    observer.error.mockImplementation(() => {
      client.emit(
        "message",
        "rooms/one",
        payload,
        publishPacket("rooms/one", payload),
      );
    });
    connection.subscribe({ channel: "rooms/one", observer });

    if (failure === "rejected grant") {
      grantSubscription(client, 128);
    } else {
      const callback = subscribe.mock.calls.at(-1)?.[2];
      if (callback === undefined) {
        throw new Error("Expected a subscription callback");
      }
      callback(new Error("subscription failed"));
    }
    close(client);
    open(client);
    client.emit(
      "message",
      "rooms/one",
      payload,
      publishPacket("rooms/one", payload),
    );

    expect(observer.error).toHaveBeenCalledTimes(1);
    expect(observer.publication).not.toHaveBeenCalled();
    expect(observer.state.mock.calls).toEqual([
      ["subscribing"],
      ["unsubscribed"],
    ]);
    connection.dispose();
  },
);

test("a filter that is asked for without a connection waits for it, and is asked for again when it breaks before the answer", () => {
  const connection = mqtt(configuration).connect(connectionObserver());
  const client = connection.native;
  const subscribe = vi.spyOn(client, "subscribe");
  const observer = subscriptionObserver();

  connection.subscribe({ channel: "rooms/one", observer });
  close(client);
  expect(subscribe).not.toHaveBeenCalled();

  open(client);
  expect(subscribe).toHaveBeenCalledTimes(1);

  const callback = subscribe.mock.calls.at(-1)?.[2];

  close(client);
  callback?.(new Error("Connection closed"));
  expect(observer.state.mock.calls).toEqual([["subscribing"]]);

  open(client);
  expect(subscribe).toHaveBeenCalledTimes(2);
  // Without it mqtt.js answers for the broker, because it remembers the filter.
  expect(subscribe.mock.lastCall?.[0]).toEqual({
    "rooms/one": { qos: 0 },
    resubscribe: true,
  });
  grantSubscription(client, 0);
  expect(observer.state).toHaveBeenLastCalledWith("subscribed");
  expect(observer.error).not.toHaveBeenCalled();
  connection.dispose();
});

test("a filter is asked for again when the application keeps mqtt.js from doing it", () => {
  const adapter = mqtt({ ...configuration, options: { resubscribe: false } });
  const connection = adapter.connect(connectionObserver());
  const observer = subscriptionObserver();
  const client = connection.native;
  const { subscribe } = client;

  open(client);
  connection.subscribe({ channel: "rooms/one", observer });
  grantSubscription(client, 0);
  close(client);
  open(client);

  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(observer.state).toHaveBeenLastCalledWith("subscribing");
  grantSubscription(client, 0);
  expect(observer.state).toHaveBeenLastCalledWith("subscribed");
  connection.dispose();
});

test("without retries a connection that is lost before the answer ends the subscription", () => {
  const adapter = mqtt({ ...configuration, options: { reconnectPeriod: 0 } });
  const connection = adapter.connect(connectionObserver());
  const client = connection.native;
  const subscribe = vi.spyOn(client, "subscribe");
  const observer = subscriptionObserver();
  const error = new Error("Connection closed");

  connection.subscribe({ channel: "rooms/one", observer });
  close(client);
  subscribe.mock.calls.at(-1)?.[2]?.(error);

  expect(observer.error).toHaveBeenCalledExactlyOnceWith({ error });
  expect(observer.state).toHaveBeenLastCalledWith("unsubscribed");
  connection.dispose();
});

test("native types flow from the adapter into the client", () => {
  const client = new RealtimeClient({ adapter: mqtt(configuration) });

  expectTypeOf(client.native.get()).toEqualTypeOf<MqttClient | null>();
  expectTypeOf(client.channel("sensors/#")).toEqualTypeOf<
    RealtimeChannel<IPublishPacket, MqttClient>
  >();
});
