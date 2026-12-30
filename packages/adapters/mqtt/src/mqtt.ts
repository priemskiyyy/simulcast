import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscribeRequest,
  AdapterSubscription,
} from "@priemskiyyy/simulcast";
import { connect } from "mqtt";
import type {
  ClientSubscribeCallback,
  IClientSubscribeOptions,
  IConnackPacket,
  IPublishPacket,
  ISubscriptionMap,
  MqttClient,
  OnMessageCallback,
} from "mqtt";
import type { MqttAdapterOptions } from "src/types/MqttAdapterOptions";
import { matchesTopic } from "src/utils/matchesTopic";

// From here on a grant is a refusal: 128 in every version, and MQTT 5 has more to say why.
const FIRST_REFUSAL = 128;

// mqtt.js retries after every close unless `reconnectPeriod` is 0.
const isReconnecting = (client: MqttClient) =>
  client.options.reconnectPeriod !== 0;

// A broker may send a copy of a message for each filter that matches. Since MQTT 5 a copy names its filters.
const isMeantFor = (
  { properties: asked }: IClientSubscribeOptions,
  { properties: sent }: IPublishPacket,
) => {
  const identifier = asked?.subscriptionIdentifier;
  const named = sent?.subscriptionIdentifier;

  if (identifier === undefined || named === undefined) {
    return true;
  }

  return [named].flat().includes(identifier);
};

const createSubscription = (
  client: MqttClient,
  { channel: filter, observer }: AdapterSubscribeRequest<IPublishPacket>,
  getOptions: () => IClientSubscribeOptions,
): AdapterSubscription<MqttClient> => {
  let outcome: "waiting" | "pending" | "granted" | "rejected" = "waiting";
  let options = getOptions();

  const reject = (error: unknown) => {
    outcome = "rejected";
    observer.error({ error });
    observer.state("unsubscribed");
  };

  const handleAnswer: ClientSubscribeCallback = (error, grants = []) => {
    // The connection was lost before the broker answered, so this is not its answer.
    if (error !== null && !client.connected && isReconnecting(client)) {
      outcome = "waiting";
      return;
    }

    if (error !== null) {
      reject(error);
      return;
    }

    const rejected = grants.find((grant) => grant.qos >= FIRST_REFUSAL);

    if (rejected !== undefined) {
      reject(rejected);
      return;
    }

    outcome = "granted";
    observer.state("subscribed");
  };

  const handleMessage: OnMessageCallback = (topic, payload, packet) => {
    // MQTT permits publications before SUBACK, but a failed filter must stay silent.
    if (outcome === "rejected") {
      return;
    }

    if (!matchesTopic(filter, topic)) {
      return;
    }

    if (!isMeantFor(options, packet)) {
      return;
    }

    observer.publication({ data: payload, native: packet });
  };
  const ask = () => {
    outcome = "pending";
    // Only the broker of this connection says whether it knows identifiers.
    options = getOptions();
    const filters: ISubscriptionMap = { [filter]: options };

    // mqtt.js asks for a filter that it knows only when it is told to.
    filters.resubscribe = true;
    client.subscribe(filters, options, handleAnswer);
  };
  const handleConnect = () => {
    if (outcome === "waiting") {
      ask();
      return;
    }

    if (outcome !== "granted") {
      return;
    }

    // The channel is still wanted, so the application's `resubscribe: false` leaves the asking to us.
    if (client.options.resubscribe === false) {
      ask();
      return;
    }

    // mqtt.js resubscribes on its own after a reconnect and confirms nothing, so mirror the connection.
    observer.state("subscribed");
  };
  // Unlike offline, close also fires when automatic reconnect is disabled.
  const handleClose = () => {
    if (outcome !== "granted") {
      return;
    }

    observer.state(isReconnecting(client) ? "subscribing" : "unsubscribed");
  };

  client.on("message", handleMessage);
  client.on("connect", handleConnect);
  client.on("close", handleClose);
  observer.state("subscribing");

  // Before the first connection mqtt.js would forget the filter, so it waits here for the connection.
  if (client.connected || !isReconnecting(client)) {
    outcome = "pending";
    client.subscribe(filter, options, handleAnswer);
  }

  return {
    native: client,
    dispose: () => {
      client.off("message", handleMessage);
      client.off("connect", handleConnect);
      client.off("close", handleClose);
      client.unsubscribe(filter);
    },
  };
};

/**
 * Describes an MQTT connection through mqtt.js. Nothing connects until the
 * client starts a session; every session gets a fresh `MqttClient`.
 *
 * @example
 * ```ts
 * const realtime = new RealtimeClient({
 *   adapter: mqtt({
 *     url: "wss://broker.example.com/mqtt",
 *     options: { username, password },
 *   }),
 * });
 * ```
 */
export const mqtt = ({
  url,
  options,
  getSubscribeOptions,
}: MqttAdapterOptions) =>
  createRealtimeAdapter<MqttClient, IPublishPacket, MqttClient>({
    name: "mqtt",
    connect: (observer) => {
      const client = connect(url, { ...options, manualConnect: true });
      let hasIdentifiers = false;
      let lastIdentifier = 0;

      const getOptions = (channel: string): IClientSubscribeOptions => {
        const chosen = getSubscribeOptions?.(channel) ?? { qos: 0 };

        if (!hasIdentifiers) {
          return chosen;
        }

        lastIdentifier++;

        return {
          ...chosen,
          properties: {
            subscriptionIdentifier: lastIdentifier,
            ...chosen.properties,
          },
        };
      };

      const handleConnect = ({ properties }: IConnackPacket) => {
        // A broker without them, such as AWS IoT Core, says so and refuses who uses one.
        hasIdentifiers =
          client.options.protocolVersion === 5 &&
          properties?.subscriptionIdentifiersAvailable !== false;
        observer.state("connected");
      };
      const handleRetry = () => observer.state("connecting");
      const handleClose = () =>
        observer.state(isReconnecting(client) ? "connecting" : "disconnected");
      const handleEnd = () => observer.state("disconnected");
      const handleError = (error: Error) => observer.error({ error });

      client.on("connect", handleConnect);
      client.on("reconnect", handleRetry);
      client.on("offline", handleRetry);
      client.on("close", handleClose);
      client.on("end", handleEnd);
      client.on("error", handleError);
      observer.state("connecting");
      client.connect();

      return {
        native: client,
        subscribe: (request) =>
          createSubscription(client, request, () =>
            getOptions(request.channel),
          ),
        dispose: () => {
          client.off("connect", handleConnect);
          client.off("reconnect", handleRetry);
          client.off("offline", handleRetry);
          client.off("close", handleClose);
          client.off("end", handleEnd);
          client.off("error", handleError);
          // mqtt.js arms its retry timer after emitting offline. Let that callback
          // finish before end clears it: https://github.com/mqttjs/MQTT.js/blob/v5.15.2/src/lib/client.ts
          queueMicrotask(() => client.end(true));
        },
      };
    },
  });
