# @priemskiyyy/simulcast-mqtt

MQTT adapter for [simulcast](../../core), built on [mqtt.js](https://github.com/mqttjs/MQTT.js). Requires `mqtt` 5.

## Installation

```sh
pnpm add @priemskiyyy/simulcast @priemskiyyy/simulcast-mqtt mqtt
```

## Create a client

```ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { mqtt } from "@priemskiyyy/simulcast-mqtt";

const realtime = new RealtimeClient({
  adapter: mqtt({
    url: "wss://broker.example.com/mqtt",
    options: { username, password },
    getSubscribeOptions: () => ({ qos: 1 }),
  }),
});
```

## Behavior

A channel is a topic filter, so `rooms/+` and `rooms/#` work and each publication is routed to every filter its topic matches. `data` is the raw payload `Buffer`, and `native` is the publish packet with its QoS, retain flag, and properties. A granted subscription reports `subscribed`; one that the broker refuses (QoS 128 or a reason code of MQTT 5) reports the error and `unsubscribed`. One that is asked for without a connection, or whose connection breaks before the answer, stays `subscribing` and is asked for with the next connection. Because mqtt.js resubscribes silently after a reconnect, channels report `subscribing` while the client is offline and `subscribed` once it reconnects. The connection reports `connecting` after every close unless `reconnectPeriod` is 0.

Root wildcard filters (`#` or `+`) exclude topics starting with `$`; subscribe explicitly to `$SYS/#` for system topics. With `reconnectPeriod: 0`, a closed connection reports `disconnected` and its granted subscriptions report `unsubscribed`.

**Channels that overlap.** A broker may send one copy of a message for each filter that matches, and Mosquitto and EMQX do. With `protocolVersion: 5` in `options` every channel hears a message once: the adapter gives each filter an identifier, and the broker writes it on the copy. MQTT 3.1.1, the default of mqtt.js, has nothing that tells the copies apart, so `rooms/+` and `rooms/#` both hear a message twice there. A broker that knows no identifiers, such as AWS IoT Core, says so and is given none. An identifier of your own in `getSubscribeOptions` stays.

**Shared subscriptions.** `$share/<group>/<filter>` is a channel too. The broker gives each message to one client of the group.

Messages can arrive before the subscription acknowledgement. After the broker refused a subscription, its handler stops receiving publications, including messages received through an overlapping accepted filter. A connection reconnect alone does not grant a rejected subscription; recreating the subscription starts a new attempt.

## Guides

- [Installation and framework setup](../../../docs/installation.md)
- [Adapter configuration and state mappings](../../../docs/adapters.md)
- [Connection sessions](../../../docs/sessions.md)
- [Testing consumers without a provider](../../../docs/testing.md)

## License

[MIT](LICENSE)
