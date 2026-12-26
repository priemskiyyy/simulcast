import { RealtimeClient } from "@priemskiyyy/simulcast";
import { ably } from "@priemskiyyy/simulcast-ably";
import { onTestFinished } from "vitest";
import { WebSocketServer } from "ws";
import { readFrame } from "./readFrame";

const ACTION = {
  CONNECTED: 4,
  CLOSE: 7,
  CLOSED: 8,
  ERROR: 9,
  ATTACH: 10,
  ATTACHED: 11,
  DETACH: 12,
  DETACHED: 13,
  MESSAGE: 15,
};

const SUBSCRIBE_FLAG = 1 << 18;

/**
 * A server that speaks the few frames of Ably's protocol that attaching needs.
 * It was written from the source of the SDK, and is not Ably.
 */
export const ablyFixture = async ({
  getChannelOptions,
}: Pick<Parameters<typeof ably>[0], "getChannelOptions"> = {}) => {
  let port = 0;
  let isAllowed = true;
  let server: WebSocketServer | null = null;
  const attached: string[] = [];

  const start = async () => {
    const started = new WebSocketServer({ port, host: "127.0.0.1" });
    server = started;
    await new Promise((resolve) => started.once("listening", resolve));
    const address = started.address();

    if (address === null || typeof address === "string") {
      throw new Error("Expected the test server to bind a TCP port");
    }

    port = address.port;
    started.on("connection", (socket) => {
      const send = (frame: object) => socket.send(JSON.stringify(frame));
      send({
        action: ACTION.CONNECTED,
        connectionId: "one",
        connectionDetails: {
          connectionKey: "one!key",
          // Short, so that a lost connection is suspended at once.
          connectionStateTtl: 200,
          maxIdleInterval: 0,
          maxMessageSize: 65_536,
        },
      });
      socket.on("message", (raw) => {
        const frame = readFrame(raw);
        const action = frame.get("action");
        const channel = String(frame.get("channel"));

        if (action === ACTION.ATTACH && isAllowed) {
          attached.push(channel);
          send({ action: ACTION.ATTACHED, channel, flags: SUBSCRIBE_FLAG });
          send({
            action: ACTION.MESSAGE,
            channel,
            id: `${channel}:${attached.length}`,
            messages: [{ name: "welcome", data: channel }],
          });
        }

        if (action === ACTION.ATTACH && !isAllowed) {
          const error = { code: 40_160, statusCode: 401, message: "denied" };
          send({ action: ACTION.ERROR, channel, error });
        }

        if (action === ACTION.DETACH) {
          send({ action: ACTION.DETACHED, channel });
        }

        if (action === ACTION.CLOSE) {
          send({ action: ACTION.CLOSED });
        }
      });
    });
  };

  const stop = () =>
    new Promise<void>((resolve) => {
      if (server === null) {
        resolve();
        return;
      }

      for (const socket of server.clients) {
        socket.terminate();
      }

      server.close(() => resolve());
    });

  await start();
  onTestFinished(stop);

  const client = new RealtimeClient({
    adapter: ably({
      options: {
        key: "app.key:secret",
        useBinaryProtocol: false,
        restHost: "127.0.0.1",
        realtimeHost: "127.0.0.1",
        port,
        tls: false,
        fallbackHosts: [],
        transports: ["web_socket"],
        disconnectedRetryTimeout: 50,
        suspendedRetryTimeout: 100,
        logLevel: 0,
      },
      ...(getChannelOptions === undefined ? {} : { getChannelOptions }),
    }),
  });

  return {
    client,
    attached,
    start,
    stop,
    allow: (next: boolean) => {
      isAllowed = next;
    },
  };
};
