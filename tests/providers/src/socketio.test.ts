import { RealtimeClient } from "@priemskiyyy/simulcast";
import type {
  AdapterConnectionObserver,
  RealtimePublication,
} from "@priemskiyyy/simulcast";
import { socketio } from "@priemskiyyy/simulcast-socketio";
import { expect, onTestFinished, test, vi } from "vitest";
import { socketioFixture } from "./socketioFixture";

test("Socket.IO authentication rejection reports an error and leaves no server socket", async () => {
  const provider = await socketioFixture();
  const errors = vi.fn<AdapterConnectionObserver["error"]>();
  const states = vi.fn<AdapterConnectionObserver["state"]>();
  const connection = socketio({
    url: provider.url,
    options: { auth: { token: "wrong" }, reconnection: false },
  }).connect({ state: states, error: errors });
  onTestFinished(connection.dispose);
  await expect.poll(() => errors.mock.calls.length).toBe(1);
  expect(String(errors.mock.calls[0]?.[0].error)).toContain("Unauthorized");
  expect(states).toHaveBeenLastCalledWith("disconnected");
  expect(provider.connections()).toBe(0);
});

test("Socket.IO server disconnect is terminal until a fresh session starts", async () => {
  const provider = await socketioFixture();
  const client = new RealtimeClient({ adapter: provider.adapter });
  const room = client.channel("rooms/one");
  const messages = vi.fn<(publication: RealtimePublication) => void>();
  onTestFinished(room.subscribe(messages));
  onTestFinished(client.connect());
  await provider.ready();
  provider.server.disconnectSockets(true);
  await expect.poll(() => client.connection.get()).toBe("disconnected");
  expect(room.status.get().state).toBe("unsubscribed");
  onTestFinished(client.connect());
  await provider.ready();
  await expect.poll(() => room.status.get().state).toBe("subscribed");
  await provider.publish("rooms/one", "fresh session");
  await expect.poll(() => messages.mock.calls.length).toBe(1);
});

test("Socket.IO: channels are unsubscribed when the server refuses the socket, before and after", async () => {
  const provider = await socketioFixture();
  const client = new RealtimeClient({
    adapter: socketio({
      url: provider.url,
      options: { auth: { token: "wrong" } },
    }),
  });
  const early = client.channel("rooms/one");
  const late = client.channel("rooms/two");
  onTestFinished(early.subscribe(vi.fn()));
  onTestFinished(client.connect());
  await expect.poll(() => client.connection.get()).toBe("disconnected");
  onTestFinished(late.subscribe(vi.fn()));

  expect(early.status.get().state).toBe("unsubscribed");
  expect(late.status.get().state).toBe("unsubscribed");
});

test("Socket.IO: a lost connection is final when reconnecting is switched off", async () => {
  const provider = await socketioFixture();
  const client = new RealtimeClient({
    adapter: socketio({
      url: provider.url,
      options: { auth: { token: "test-token" }, reconnection: false },
    }),
  });
  const room = client.channel("rooms/one");
  onTestFinished(room.subscribe(vi.fn()));
  onTestFinished(client.connect());
  await expect.poll(() => room.status.get().state).toBe("subscribed");
  provider.drop();
  await expect.poll(() => client.connection.get()).toBe("disconnected");
  expect(room.status.get().state).toBe("unsubscribed");

  // An application that connects again by itself gets its channels back.
  client.native.get()?.connect();
  await expect.poll(() => room.status.get().state).toBe("subscribed");
  expect(client.connection.get()).toBe("connected");
});

test("Socket.IO: the last failed attempt is final, and the ones before are not", async () => {
  const client = new RealtimeClient({
    adapter: socketio({
      // Nothing listens there.
      url: "http://127.0.0.1:9",
      options: {
        transports: ["websocket"],
        reconnectionAttempts: 2,
        reconnectionDelay: 10,
        reconnectionDelayMax: 10,
      },
    }),
  });
  const room = client.channel("rooms/one");
  const states: string[] = [];
  onTestFinished(room.subscribe(vi.fn()));
  onTestFinished(
    room.status.subscribe(() => states.push(room.status.get().state)),
  );
  onTestFinished(client.connect());
  await expect.poll(() => client.connection.get()).toBe("disconnected");

  expect(states).toEqual(["subscribing", "unsubscribed"]);
  expect(client.native.get()?.connected).toBe(false);
});
