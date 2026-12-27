import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscribeRequest,
  AdapterSubscription,
} from "@priemskiyyy/simulcast";
import { Centrifuge } from "centrifuge";
import type {
  ClientEvents,
  PublicationContext,
  Subscription,
  SubscriptionEvents,
  SubscriptionOptions,
} from "centrifuge";
import type { CentrifugoAdapterOptions } from "src/types/CentrifugoAdapterOptions";
import { CONNECTION_STATES } from "src/utils/constants/connectionStates";
import { SUBSCRIPTION_STATES } from "src/utils/constants/subscriptionStates";

const createSubscription = (
  client: Centrifuge,
  { channel, observer }: AdapterSubscribeRequest<PublicationContext>,
  options: SubscriptionOptions | undefined,
): AdapterSubscription<Subscription> => {
  const subscription = client.newSubscription(channel, options);

  // Centrifugo leaves a subscription at `subscribing` when its connection is over for good.
  const getWaitingState = () =>
    CONNECTION_STATES[client.state] === "disconnected"
      ? "unsubscribed"
      : "subscribing";

  const handleState: SubscriptionEvents["state"] = ({ newState }) => {
    const state = SUBSCRIPTION_STATES[newState];

    // `subscribed` follows immediately and carries the recovery result with it.
    if (state === "subscribed") {
      return;
    }

    observer.state(state === "subscribing" ? getWaitingState() : state);
  };
  const handleConnectionState: ClientEvents["state"] = ({ newState }) => {
    if (CONNECTION_STATES[newState] === "connected") {
      return;
    }

    // A subscription that is subscribed yet says itself that it waits again.
    if (SUBSCRIPTION_STATES[subscription.state] !== "subscribing") {
      return;
    }

    observer.state(getWaitingState());
  };
  const handleSubscribed: SubscriptionEvents["subscribed"] = ({
    wasRecovering,
    recovered,
  }) => observer.state("subscribed", { recovered: wasRecovering && recovered });
  const handlePublication: SubscriptionEvents["publication"] = (publication) =>
    observer.publication({ data: publication.data, native: publication });
  const handleError: SubscriptionEvents["error"] = (error) =>
    observer.error({ error });

  client.on("state", handleConnectionState);
  subscription.on("state", handleState);
  subscription.on("subscribed", handleSubscribed);
  subscription.on("publication", handlePublication);
  subscription.on("error", handleError);

  const dispose = () => {
    client.off("state", handleConnectionState);
    subscription.off("state", handleState);
    subscription.off("subscribed", handleSubscribed);
    subscription.off("publication", handlePublication);
    subscription.off("error", handleError);
    client.removeSubscription(subscription);
  };

  try {
    subscription.subscribe();
  } catch (error) {
    dispose();
    throw error;
  }

  return { native: subscription, dispose };
};

/**
 * Describes a Centrifugo connection. Nothing connects until the client starts
 * a session; every session gets a fresh `Centrifuge` instance.
 *
 * @example
 * ```ts
 * const realtime = new RealtimeClient({
 *   adapter: centrifugo({
 *     transport: "wss://example.com/connection/websocket",
 *     options: { getToken: () => fetchToken() },
 *   }),
 * });
 * ```
 */
export const centrifugo = ({
  transport,
  options,
  getSubscriptionOptions,
}: CentrifugoAdapterOptions) =>
  createRealtimeAdapter<Centrifuge, PublicationContext, Subscription>({
    name: "centrifugo",
    connect: (observer) => {
      const client = new Centrifuge(transport, options);
      const handleState: ClientEvents["state"] = ({ newState }) =>
        observer.state(CONNECTION_STATES[newState]);
      const handleError: ClientEvents["error"] = (error) =>
        observer.error({ error });

      client.on("state", handleState);
      client.on("error", handleError);

      const dispose = () => {
        client.off("state", handleState);
        client.off("error", handleError);
        client.disconnect();
      };

      try {
        client.connect();
      } catch (error) {
        dispose();
        throw error;
      }

      return {
        native: client,
        subscribe: (request) =>
          createSubscription(
            client,
            request,
            typeof getSubscriptionOptions === "function"
              ? getSubscriptionOptions(request.channel)
              : undefined,
          ),
        dispose,
      };
    },
  });
