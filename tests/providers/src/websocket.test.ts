import { RealtimeClient } from "@priemskiyyy/simulcast";
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { expect, onTestFinished, test } from "vitest";
import { WebSocketServer } from "ws";
import { websocketFixture } from "./websocketFixture";

test("WebSocket sends one subscription frame and unsubscribes only after the last consumer", async () => {
  const provider = await websocketFixture();
  const client = new RealtimeClient({ adapter: provider.adapter });
  const channel = client.channel("rooms/one");
  const first = channel.subscribe(() => {});
  const second = channel.subscribe(() => {});
  onTestFinished(first);
  onTestFinished(second);
  onTestFinished(client.connect());
  await provider.ready("rooms/one");
  expect(provider.subscribeRequests).toEqual(["rooms/one"]);
  first();
  expect(provider.count("rooms/one")).toBe(1);
  second();
  await expect.poll(() => provider.count("rooms/one")).toBe(0);
  expect(provider.connections()).toBe(1);
});

test("WebSocket: a channel demanded after the last close is unsubscribed", async () => {
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((resolve) => server.once("listening", resolve));
  onTestFinished(() => {
    server.close();
  });
  server.on("connection", (socket) => socket.close(4001, "unauthorized"));
  const address = server.address();

  if (address === null || typeof address === "string") {
    throw new Error("Expected the test server to bind a TCP port");
  }

  const client = new RealtimeClient({
    adapter: websocket({
      url: `ws://127.0.0.1:${address.port}`,
      reconnectDelay: (_attempt, { code }) => (code === 4001 ? 0 : 1_000),
      protocol: {
        subscribe: (channel) => channel,
        unsubscribe: (channel) => channel,
        decode: () => null,
      },
    }),
  });
  onTestFinished(client.connect());
  await expect.poll(() => client.connection.get()).toBe("disconnected");
  const room = client.channel("rooms/one");
  onTestFinished(room.subscribe(() => {}));

  expect(room.status.get().state).toBe("unsubscribed");
});
