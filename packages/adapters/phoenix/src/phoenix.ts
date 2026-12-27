import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscribeRequest,
  AdapterSubscription,
} from "@priemskiyyy/simulcast";
import { Socket } from "phoenix";
import type { Channel } from "phoenix";
import type { PhoenixAdapterOptions } from "src/types/PhoenixAdapterOptions";
import type { PhoenixPublication } from "src/types/PhoenixPublication";

// Replies and lifecycle frames travel through the same hook as application events.
const isProtocolEvent = (event: string) =>
  event.startsWith("phx_") || event.startsWith("chan_reply_");

// Phoenix takes this as the server's wish to end the connection, and opens it again only when a hidden page is visible.
const NORMAL_CLOSE = 1000;

const createSubscription = (
  socket: Socket,
  { channel: topic, observer }: AdapterSubscribeRequest<PhoenixPublication>,
  params: object | undefined,
  isOver: () => boolean,
): AdapterSubscription<Channel> => {
  const channel = socket.channel(topic, params);

  // `onMessage` is Phoenix's hook for every incoming event; it must hand the payload back.
  channel.onMessage = (
    event: string | null,
    payload: unknown,
    ref: unknown,
  ) => {
    // The timeout of a join that broke with its connection has lost its name.
    if (event === null || isProtocolEvent(event)) {
      return payload;
    }

    observer.publication({
      event,
      data: payload,
      native: { event, payload, ref },
    });
    return payload;
  };

  // Phoenix rejoins after errors and timeouts until the channel leaves, while its socket comes back.
  const reportWaiting = () =>
    observer.state(isOver() ? "unsubscribed" : "subscribing");
  const reportRetry = (reason: unknown) => {
    observer.error({ error: reason });
    reportWaiting();
  };

  let isEnded = isOver();

  const refs = [
    socket.onClose(() => {
      if (!isOver() || channel.state === "closed") {
        return;
      }

      isEnded = true;
      reportWaiting();
    }),
    socket.onOpen(() => {
      if (!isEnded) {
        return;
      }

      isEnded = false;
      reportWaiting();
    }),
  ];

  channel.onError(reportRetry);
  channel.onClose(() => observer.state("unsubscribed"));
  reportWaiting();
  channel
    .join()
    .receive("ok", () => observer.state("subscribed"))
    .receive("error", reportRetry)
    .receive("timeout", reportWaiting);

  return {
    native: channel,
    dispose: () => {
      socket.off(refs);
      channel.leave();
    },
  };
};

/**
 * Describes a Phoenix Channels connection. Nothing connects until the client
 * starts a session; every session gets a fresh `Socket`.
 *
 * @example
 * ```ts
 * const realtime = new RealtimeClient({
 *   adapter: phoenix({
 *     url: "wss://example.com/socket",
 *     options: { params: { token } },
 *   }),
 * });
 * ```
 */
export const phoenix = ({
  url,
  options,
  getChannelParams,
}: PhoenixAdapterOptions) =>
  createRealtimeAdapter<Socket, PhoenixPublication, Channel>({
    name: "phoenix",
    connect: (observer) => {
      const socket = new Socket(url, options);
      let isOver = false;
      const refs = [
        socket.onOpen(() => {
          isOver = false;
          observer.state("connected");
        }),
        socket.onClose(({ code }) => {
          isOver = code === NORMAL_CLOSE;
          observer.state(isOver ? "disconnected" : "connecting");
        }),
        socket.onError((error: unknown) => observer.error({ error })),
      ];

      observer.state("connecting");
      socket.connect();

      return {
        native: socket,
        subscribe: (request) =>
          createSubscription(
            socket,
            request,
            typeof getChannelParams === "function"
              ? getChannelParams(request.channel)
              : undefined,
            () => isOver,
          ),
        dispose: () => {
          socket.off(refs);
          socket.disconnect();
        },
      };
    },
  });
