import { RealtimeClient } from "@priemskiyyy/simulcast";
import { pusher } from "@priemskiyyy/simulcast-pusher";
import { expect, onTestFinished, test, vi } from "vitest";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";
import { readFrame } from "./readFrame";

const send = (socket: WebSocket, event: string, data: object, channel = "") =>
  socket.send(JSON.stringify({ event, channel, data: JSON.stringify(data) }));

test("Pusher: a channel that the server refused is asked for again by the next consumer", async () => {
  let isAllowed = false;
  let requests = 0;
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((resolve) => server.once("listening", resolve));
  onTestFinished(() => {
    for (const socket of server.clients) {
      socket.terminate();
    }

    server.close();
  });
  server.on("connection", (socket) => {
    const details = { socket_id: "1.1", activity_timeout: 120 };
    send(socket, "pusher:connection_established", details);
    socket.on("message", (raw) => {
      if (readFrame(raw).get("event") !== "pusher:subscribe") {
        return;
      }

      requests += 1;

      if (isAllowed) {
        send(socket, "pusher_internal:subscription_succeeded", {}, "rooms");
        return;
      }

      send(socket, "pusher:subscription_error", { status: 401 }, "rooms");
    });
  });
  const address = server.address();

  if (address === null || typeof address === "string") {
    throw new Error("Expected the test server to bind a TCP port");
  }

  const client = new RealtimeClient({
    adapter: pusher({
      key: "key",
      options: {
        cluster: "eu",
        wsHost: "127.0.0.1",
        wsPort: address.port,
        forceTLS: false,
        enabledTransports: ["ws"],
      },
    }),
  });
  const room = client.channel("rooms");
  const leave = room.subscribe(vi.fn());
  onTestFinished(client.connect());
  await expect.poll(() => room.status.get().state).toBe("unsubscribed");
  expect(room.status.get().error).toEqual({ error: { status: 401 } });
  leave();
  isAllowed = true;
  onTestFinished(room.subscribe(vi.fn()));

  await expect.poll(() => room.status.get().state).toBe("subscribed");
  expect(requests).toBe(2);
});
