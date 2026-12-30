import { randomUUID } from "node:crypto";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { mqtt } from "@priemskiyyy/simulcast-mqtt";
import { connectAsync } from "mqtt";
import type { IClientOptions } from "mqtt";
import { describe, expect, onTestFinished, test } from "vitest";

const TCP = "mqtt://127.0.0.1:54333";
/** The only way into a broker from a browser. */
const WEB_SOCKET = "ws://127.0.0.1:54334";

const connect = (url: string, options: IClientOptions) => {
  const client = new RealtimeClient({
    adapter: mqtt({
      url,
      options: { reconnectPeriod: 30, ...options },
      getSubscribeOptions: () => ({ qos: 1 }),
    }),
  });

  onTestFinished(client.connect());

  return client;
};

const listen = async (client: ReturnType<typeof connect>, filter: string) => {
  const received: string[] = [];
  const channel = client.channel(filter);

  const leave = channel.subscribe(({ data }) => {
    received.push(String(data));
  });

  onTestFinished(leave);
  await expect.poll(() => channel.status.get().state).toBe("subscribed");

  return { received, leave };
};

const createPublisher = async (url: string, options: IClientOptions) => {
  const publisher = await connectAsync(url, options);

  onTestFinished(() => publisher.endAsync());

  return (topic: string, text: string, retain = false) =>
    publisher.publishAsync(topic, text, { qos: 1, retain });
};

describe.each([
  { name: "MQTT 3.1.1 over TCP", url: TCP, protocolVersion: 4 },
  { name: "MQTT 3.1.1 over WebSocket", url: WEB_SOCKET, protocolVersion: 4 },
  { name: "MQTT 5 over TCP", url: TCP, protocolVersion: 5 },
  { name: "MQTT 5 over WebSocket", url: WEB_SOCKET, protocolVersion: 5 },
] as const)("Mosquitto, $name", ({ url, protocolVersion }) => {
  const options = { protocolVersion };

  test("a channel hears what its filter names, before and after the connection breaks", async () => {
    const room = randomUUID();
    const client = connect(url, options);
    const publish = await createPublisher(url, options);
    const { received } = await listen(client, `${room}/+`);

    await publish(`${room}/one`, "Müller 東京");
    await publish(`${room}/one/two`, "too deep");
    await publish(`${room}/two`, "two");
    await expect.poll(() => received).toEqual(["Müller 東京", "two"]);

    client.native.get()?.stream.destroy();
    await expect.poll(() => client.connection.get()).toBe("connecting");
    await expect
      .poll(() => client.channel(`${room}/+`).status.get().state)
      .toBe("subscribed");
    await publish(`${room}/one`, "after");
    await expect.poll(() => received).toEqual(["Müller 東京", "two", "after"]);
  });

  test("a channel that is left and joined again hears again", async () => {
    const room = randomUUID();
    const client = connect(url, options);
    const publish = await createPublisher(url, options);
    const first = await listen(client, room);

    first.leave();

    const second = await listen(client, room);

    await publish(room, "one");
    await expect.poll(() => second.received).toEqual(["one"]);
    expect(first.received).toEqual([]);
  });

  test("a shared subscription divides the messages among its clients", async () => {
    const room = randomUUID();
    const publish = await createPublisher(url, options);
    const filter = `$share/workers/${room}/+`;
    const one = await listen(connect(url, options), filter);
    const two = await listen(connect(url, options), filter);
    const jobs = Array.from({ length: 10 }, (_, index) => `job ${index}`);

    for (const job of jobs) {
      await publish(`${room}/jobs`, job);
    }

    await expect
      .poll(() => [...one.received, ...two.received].sort())
      .toEqual(jobs);
    expect(one.received.length).toBeGreaterThan(0);
    expect(two.received.length).toBeGreaterThan(0);
  });
});

test.each([TCP, WEB_SOCKET])(
  "with MQTT 5 channels that overlap hear a message once, also after a reconnect: %s",
  async (url) => {
    const room = randomUUID();
    const options: IClientOptions = {
      protocolVersion: 5,
      properties: { topicAliasMaximum: 10 },
    };
    const client = connect(url, options);
    const publish = await createPublisher(url, { protocolVersion: 5 });

    await publish(`${room}/one`, "retained", true);

    const one = await listen(client, `${room}/+`);

    await expect.poll(() => one.received).toEqual(["retained"]);

    // What the broker kept is for the new filter alone.
    const all = await listen(client, `${room}/#`);

    await expect.poll(() => all.received).toEqual(["retained"]);
    await publish(`${room}/one`, "hi");
    await publish(`${room}/one`, "hi");
    await publish(`${room}/one`, "", true);
    await expect.poll(() => all.received).toEqual(["retained", "hi", "hi", ""]);
    expect(one.received).toEqual(["retained", "hi", "hi", ""]);

    client.native.get()?.stream.destroy();
    await expect.poll(() => client.connection.get()).toBe("connecting");
    await expect
      .poll(() => client.channel(`${room}/#`).status.get().state)
      .toBe("subscribed");
    await publish(`${room}/one`, "after");
    await publish(`${room}/one`, "last");
    await expect.poll(() => all.received.slice(4)).toEqual(["after", "last"]);
    expect(one.received.slice(4)).toEqual(["after", "last"]);
  },
);

test("with MQTT 3.1.1 nothing tells the copies apart, as the README says", async () => {
  const room = randomUUID();
  const client = connect(TCP, { protocolVersion: 4 });
  const publish = await createPublisher(TCP, { protocolVersion: 4 });
  const one = await listen(client, `${room}/+`);
  const all = await listen(client, `${room}/#`);

  await publish(`${room}/one`, "hi");
  await expect.poll(() => one.received).toEqual(["hi", "hi"]);
  expect(all.received).toEqual(["hi", "hi"]);
});
