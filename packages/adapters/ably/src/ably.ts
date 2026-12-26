import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscribeRequest,
  AdapterSubscription,
  RealtimePublication,
} from "@priemskiyyy/simulcast";
import { Realtime } from "ably";
import type {
  ChannelOptions,
  ChannelStateChange,
  ConnectionStateChange,
  InboundMessage,
  RealtimeChannel,
} from "ably";
import type { AblyAdapterOptions } from "src/types/AblyAdapterOptions";
import { CONNECTION_STATES } from "src/utils/constants/connectionStates";
import { SUBSCRIPTION_STATES } from "src/utils/constants/subscriptionStates";

const toPublication = (
  message: InboundMessage,
): RealtimePublication<InboundMessage> => {
  if (message.name === undefined) {
    return { data: message.data, native: message };
  }

  return { event: message.name, data: message.data, native: message };
};

// Attach and detach failures arrive through the state listener with their reason.
const ignoreRejection = () => {};

const createSubscription = (
  client: Realtime,
  { channel: name, observer }: AdapterSubscribeRequest<InboundMessage>,
  options: ChannelOptions | undefined,
): AdapterSubscription<RealtimeChannel> => {
  const channel = client.channels.get(name, options);
  const isAttachedByApplication = options?.attachOnSubscribe === false;
  let isListening = false;

  const handleMessage = (message: InboundMessage) =>
    observer.publication(toPublication(message));

  // Ably keeps a refused channel, and `subscribe` rejects on it until it attaches again.
  const listen = () => {
    if (isListening || channel.state === "failed") {
      return;
    }

    isListening = true;
    channel.subscribe(handleMessage).catch(ignoreRejection);
  };

  const handleStateChange = (change: ChannelStateChange) => {
    // `update` notices repeat the current state.
    if (change.current === change.previous) {
      return;
    }

    // Before the observer, which may leave the channel.
    listen();

    if (change.reason !== undefined) {
      observer.error({ error: change.reason });
    }

    observer.state(SUBSCRIPTION_STATES[change.current]);
  };

  const start = () => {
    if (channel.state === "failed" && !isAttachedByApplication) {
      channel.attach().catch(ignoreRejection);
    }

    listen();
  };

  // Ably attaches nothing while the connection is suspended or over, and does not come back to a channel that never began.
  const isWaiting = () => {
    if (isAttachedByApplication) {
      return false;
    }

    return !isListening || channel.state === "initialized";
  };

  const reportWaiting = () => {
    if (!isWaiting()) {
      return;
    }

    const connection = CONNECTION_STATES[client.connection.state];
    observer.state(
      connection === "disconnected" ? "unsubscribed" : "subscribing",
    );
  };

  const handleConnectionChange = ({ current }: ConnectionStateChange) => {
    if (current !== "connected" || !isWaiting()) {
      reportWaiting();
      return;
    }

    if (!isListening) {
      start();
      return;
    }

    channel.attach().catch(ignoreRejection);
  };

  channel.on(handleStateChange);
  client.connection.on(handleConnectionChange);

  // A channel shared with native code may already be attaching; `subscribe` then emits no transition.
  // A refused one is asked for again below, unless the application attaches it.
  if (
    channel.state !== "initialized" &&
    (channel.state !== "failed" || isAttachedByApplication)
  ) {
    observer.state(SUBSCRIPTION_STATES[channel.state]);
  }

  start();
  reportWaiting();

  return {
    native: channel,
    dispose: () => {
      channel.unsubscribe(handleMessage);
      channel.off(handleStateChange);
      client.connection.off(handleConnectionChange);
      channel.detach().catch(ignoreRejection);
    },
  };
};

/**
 * Describes an Ably connection. Nothing connects until the client starts a
 * session; every session gets a fresh `Realtime` instance.
 *
 * @example
 * ```ts
 * const realtime = new RealtimeClient({
 *   adapter: ably({ options: { authUrl: "/ably/token" } }),
 * });
 * ```
 */
export const ably = ({ options, getChannelOptions }: AblyAdapterOptions) =>
  createRealtimeAdapter<Realtime, InboundMessage, RealtimeChannel>({
    name: "ably",
    connect: (observer) => {
      // Connect after the listener exists so the first transition is observed.
      const client = new Realtime({ ...options, autoConnect: false });
      const handleStateChange = (change: ConnectionStateChange) => {
        if (change.reason !== undefined) {
          observer.error({ error: change.reason });
        }

        observer.state(CONNECTION_STATES[change.current]);
      };

      client.connection.on(handleStateChange);
      client.connect();

      return {
        native: client,
        subscribe: (request) =>
          createSubscription(
            client,
            request,
            typeof getChannelOptions === "function"
              ? getChannelOptions(request.channel)
              : undefined,
          ),
        dispose: () => {
          client.connection.off(handleStateChange);
          client.close();
        },
      };
    },
  });
