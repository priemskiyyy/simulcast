---
name: write-adapter
description: "Use when connecting Simulcast to a realtime provider, SDK or
  transport that no shipped adapter covers, in a library or inside an
  application, with createRealtimeAdapter from @priemskiyyy/simulcast:
  translating connection and channel states, forwarding publications,
  reporting recovery, cleaning up when the SDK throws, and proving the
  adapter with the testRealtimeAdapter conformance suite. Not for your own
  multiplexed WebSocket protocol (websocket-adapter)."
metadata:
  purpose: "Teach how to write an adapter that only translates one provider onto the contract, leaving deduplication, fan-out, stale-callback protection and the detached state to the core, and how to prove it with the shared conformance suite."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.6"
sources:
  - src/utils/createRealtimeAdapter.ts
  - src/types/RealtimeAdapter.ts
  - src/types/AdapterConnection.ts
  - src/types/AdapterSubscription.ts
  - src/types/AdapterSubscriptionObserver.ts
  - src/testing/testRealtimeAdapter.ts
  - priemskiyyy/simulcast:docs/writing-an-adapter.md
  - priemskiyyy/simulcast:docs/adapters.md
requires:
  - realtime-client
---

# Writing a Simulcast adapter

Read realtime-client first. Check the shipped adapters before writing one. These already exist:

- Centrifugo, Pusher, Ably, Supabase, Socket.IO and Phoenix;
- MQTT, PartyKit, SSE and BroadcastChannel;
- a generic WebSocket adapter for your own multiplexed protocol (websocket-adapter).

An adapter is a cold description of one provider. The core owns deduplication, consumer fan-out, stale-callback protection and the `detached` state. The adapter creates native resources and forwards their events.

## Rules

- Build on `createRealtimeAdapter` with explicit generics (Setup).
- Open nothing in the factory; create a fresh native client inside each `connect` call (Setup).
- Map every native state through a `Record` over the provider's state union, by meaning, not by name ("Map states by meaning").
- Report a subscription state when subscribing, then follow the provider (Setup).
- Release what was registered and rethrow when the SDK throws in `subscribe` (Setup).
- Prove the contract with `testRealtimeAdapter`, plus your own test that the factory is cold ("Prove the contract with the conformance suite").

## Setup

The example maps a fictional `acme-realtime` SDK:

- `new AcmeClient(url)` starts connecting in its constructor.
- The client reports its state through `client.state` and a `"state"` event. `AcmeState` lists the states: idle, connecting, open, reconnecting and closed.
- `client.room(name)` returns a room with `join()` and `leave()`.
- A room emits `"state"` and `"message"` events. `AcmeRoomState` lists its states: joining, joined, rejoining and rejected.

```ts
// src/acme.ts
import { AcmeClient } from "acme-realtime";
import type {
  AcmeMessage,
  AcmeRoom,
  AcmeRoomState,
  AcmeState,
} from "acme-realtime";
import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type {
  AdapterSubscriptionState,
  ConnectionState,
} from "@priemskiyyy/simulcast";

export const CONNECTION_STATES = {
  idle: "disconnected",
  connecting: "connecting",
  open: "connected",
  reconnecting: "connecting",
  closed: "disconnected",
} satisfies Record<AcmeState, ConnectionState>;

export const ROOM_STATES = {
  joining: "subscribing",
  joined: "subscribed",
  rejoining: "subscribing",
  rejected: "unsubscribed",
} satisfies Record<AcmeRoomState, AdapterSubscriptionState>;

export type AcmeAdapterOptions = { url: string };

export const acme = ({ url }: AcmeAdapterOptions) =>
  createRealtimeAdapter<AcmeClient, AcmeMessage, AcmeRoom>({
    name: "acme",
    connect: (observer) => {
      const client = new AcmeClient(url);
      const handleState = (state: AcmeState) =>
        observer.state(CONNECTION_STATES[state]);

      client.on("state", handleState);
      observer.state(CONNECTION_STATES[client.state]);

      return {
        native: client,
        subscribe: ({ channel, observer: channelObserver }) => {
          const room = client.room(channel);
          const handleRoomState = (state: AcmeRoomState) =>
            channelObserver.state(ROOM_STATES[state]);
          const handleMessage = (message: AcmeMessage) =>
            channelObserver.publication({
              event: message.type,
              data: message.body,
              native: message,
            });
          const dispose = () => {
            room.off("state", handleRoomState);
            room.off("message", handleMessage);
            room.leave();
          };

          room.on("state", handleRoomState);
          room.on("message", handleMessage);

          try {
            room.join();
          } catch (error) {
            dispose();
            throw error;
          }

          channelObserver.state(ROOM_STATES[room.state]);

          return { native: room, dispose };
        },
        dispose: () => {
          client.off("state", handleState);
          client.close();
        },
      };
    },
  });
```

- `createRealtimeAdapter<TNativeConnection, TNativePublication, TNativeSubscription>` needs explicit generics, because the publication type cannot be inferred from a callback parameter.
- It adds what every adapter needs: idempotent disposal, subscriptions released with their connection, observers silenced after dispose, and a thrown error for `subscribe` on a disposed connection.
- `name` is for diagnostics only.

What each part of the contract does:

| Member               | Called                                  | Does                                                                                     |
| -------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| the factory (`acme`) | when the application creates the client | captures options and opens nothing                                                       |
| `connect(observer)`  | once per session                        | synchronously creates a fresh native client and returns `{ native, subscribe, dispose }` |
| `subscribe(request)` | when a channel gains demand             | creates the native subscription and returns `{ native, dispose }`                        |
| `dispose()`          | when the session or subscription ends   | releases everything and emits nothing from then on                                       |

How observers work:

- Observers have no optional methods.
- A provider without state callbacks has the adapter report state itself, as `subscribe` reports the room's current state above.
- Report progress through the observer after returning, or synchronously during the call. The core handles both, including an observer callback that replaces the session while `connect` or `subscribe` runs.

## Core Patterns

### Map states by meaning

Use this for every native state, connection and subscription alike, as the `CONNECTION_STATES` and `ROOM_STATES` lookups in Setup do.

| Simulcast state                  | Means                                                          |
| -------------------------------- | -------------------------------------------------------------- |
| `connecting` or `subscribing`    | the provider is not delivering yet and keeps trying on its own |
| `connected` or `subscribed`      | the provider is delivering                                     |
| `disconnected` or `unsubscribed` | the provider stopped and will not resume this resource         |

- Map through a `Record` over the provider's state union, so a new provider state fails to compile.
- The meaning holds for a channel that is demanded later, too. Once the provider gave up, a new channel is `unsubscribed`, because nothing will open it. Remember that the connection ended, or ask the client before you report `subscribing`.
- Look up in the SDK's source what ends its retries: a refused login, a limit of attempts, an option that switches reconnecting off. Many SDKs say so in an event of their own, and some in none.
- A refused channel can be asked for again. If the SDK keeps the channel object by name with its failure, the next `subscribe` has to make it send a new request.
- A provider with no shared connection reports `connected` at once with `native: null`, and carries all state on its channels. SSE, PartyKit and BroadcastChannel do this.

### Report recovery when the provider has it

Use this only for a provider that replays missed publications.

```ts
import type { AdapterSubscriptionObserver } from "@priemskiyyy/simulcast";

export const reportSubscribed = (
  observer: AdapterSubscriptionObserver,
  context: { wasRecovering: boolean; recovered: boolean },
) =>
  observer.state("subscribed", {
    recovered: context.wasRecovering && context.recovered,
  });
```

- Pass `{ recovered: true }` with `subscribed` only when the provider replayed every publication missed since the last subscription. The Centrifugo adapter does this from its `subscribed` event.
- Omit the detail otherwise. The core then reports `recovered: false`, which tells applications to refetch.

### Prove the contract with the conformance suite

Use this in every adapter's test suite.

```ts
// src/conformance.test.ts
import { testRealtimeAdapter } from "@priemskiyyy/simulcast/testing";
import { acme } from "src/acme";

testRealtimeAdapter({
  name: "acme",
  createAdapter: () => acme({ url: "wss://acme.test" }),
  publish: (connection, channel, data) => {
    connection.native
      .room(channel)
      .emit("message", { type: "test", body: data });
  },
});
```

- `testRealtimeAdapter` registers Vitest tests. Vitest is an optional peer of `@priemskiyyy/simulcast`.
- The suite checks idempotent disposal, `subscribe` rejected after disposal, publications delivered with `data` and `native`, channels kept apart, silence after disposal, and that only contract state strings are reported.
- `publish` makes the stubbed provider deliver `data` on `channel` to the connection the suite created. Pass `channels: [first, second]` when the provider constrains names.
- The suite cannot check that the factory is cold. The adapter's own tests assert that creating it opens nothing, and also cover state mapping, event names, reconnects, setup failure and option passthrough. Each shipped adapter's `src/conformance.test.ts` is a harness to copy.

## Common Mistakes

### HIGH: Deduplicating or reference counting in the adapter

Wrong:

```ts
import type { AcmeClient, AcmeRoom } from "acme-realtime";

const rooms = new Map<string, AcmeRoom>();

export const openRoom = (client: AcmeClient, channel: string) => {
  const existing = rooms.get(channel);

  if (existing !== undefined) {
    return existing;
  }

  const room = client.room(channel);
  room.join();
  rooms.set(channel, room);

  return room;
};
```

Correct:

```ts
import type { AcmeClient } from "acme-realtime";

export const openRoom = (client: AcmeClient, channel: string) => {
  const room = client.room(channel);
  room.join();

  return { native: room, dispose: () => room.leave() };
};
```

The core keeps at most one native subscription per channel per connection, calls `subscribe` again only after the previous one was released, and fans publications out itself. An adapter-side cache returns a subscription whose `dispose` another consumer may already have run, or keeps native resources the core believes released. Source: docs/writing-an-adapter.md#rules.

### HIGH: Opening anything before `connect`

Wrong:

```ts
import { AcmeClient } from "acme-realtime";
import type { AcmeMessage, AcmeRoom } from "acme-realtime";
import { createRealtimeAdapter } from "@priemskiyyy/simulcast";

export const acme = ({ url }: { url: string }) => {
  const client = new AcmeClient(url);

  return createRealtimeAdapter<AcmeClient, AcmeMessage, AcmeRoom>({
    name: "acme",
    connect: () => ({
      native: client,
      subscribe: ({ channel }) => {
        const room = client.room(channel);
        room.join();

        return { native: room, dispose: () => room.leave() };
      },
      dispose: () => client.close(),
    }),
  });
};
```

Correct:

```ts
import { AcmeClient } from "acme-realtime";
import type { AcmeMessage, AcmeRoom } from "acme-realtime";
import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import { CONNECTION_STATES, ROOM_STATES } from "src/acme";

export const acme = ({ url }: { url: string }) =>
  createRealtimeAdapter<AcmeClient, AcmeMessage, AcmeRoom>({
    name: "acme",
    connect: (observer) => {
      const client = new AcmeClient(url);

      observer.state(CONNECTION_STATES[client.state]);

      return {
        native: client,
        subscribe: ({ channel, observer: channelObserver }) => {
          const room = client.room(channel);

          room.join();
          channelObserver.state(ROOM_STATES[room.state]);

          return { native: room, dispose: () => room.leave() };
        },
        dispose: () => client.close(),
      };
    },
  });
```

The connection opens when the application creates the client, the second session reuses a closed client, and server rendering connects. Create the native client inside `connect`, once per call; Setup adds state events, message forwarding and rollback. Source: src/types/RealtimeAdapter.ts.

### HIGH: No rollback when the SDK throws in `subscribe`

Wrong:

```ts
import type { AcmeMessage, AcmeRoom } from "acme-realtime";

export const joinRoom = (
  room: AcmeRoom,
  handleMessage: (message: AcmeMessage) => void,
) => {
  room.on("message", handleMessage);
  room.join();

  return () => {
    room.off("message", handleMessage);
    room.leave();
  };
};
```

Correct:

```ts
import type { AcmeMessage, AcmeRoom } from "acme-realtime";

export const joinRoom = (
  room: AcmeRoom,
  handleMessage: (message: AcmeMessage) => void,
) => {
  const dispose = () => {
    room.off("message", handleMessage);
    room.leave();
  };

  room.on("message", handleMessage);

  try {
    room.join();
  } catch (error) {
    dispose();
    throw error;
  }

  return dispose;
};
```

Listeners registered before a throwing `join()` stay attached and the native room stays registered, so the next attempt for that channel can collide with it. After the rethrow, the core leaves the channel `detached` so it can be retried. Source: docs/writing-an-adapter.md#rules.

### HIGH: Never reporting a subscription state

Wrong:

```ts
import type { AdapterSubscriptionObserver } from "@priemskiyyy/simulcast";
import type { AcmeMessage, AcmeRoom } from "acme-realtime";

export const forwardRoom = (
  room: AcmeRoom,
  observer: AdapterSubscriptionObserver<AcmeMessage>,
) => {
  room.on("message", (message) =>
    observer.publication({
      event: message.type,
      data: message.body,
      native: message,
    }),
  );
};
```

Correct:

```ts
import type { AdapterSubscriptionObserver } from "@priemskiyyy/simulcast";
import type { AcmeMessage, AcmeRoom } from "acme-realtime";
import { ROOM_STATES } from "src/acme";

export const forwardRoom = (
  room: AcmeRoom,
  observer: AdapterSubscriptionObserver<AcmeMessage>,
) => {
  room.on("state", (state) => observer.state(ROOM_STATES[state]));
  room.on("message", (message) =>
    observer.publication({
      event: message.type,
      data: message.body,
      native: message,
    }),
  );
  observer.state(ROOM_STATES[room.state]);
};
```

The channel status changes only when the adapter reports one. An adapter that forwards publications but never calls `observer.state` leaves every channel looking `detached` and fails the conformance suite. Source: src/testing/testRealtimeAdapter.ts.

### MEDIUM: Reporting from `dispose`

The core reports `detached` itself and ignores reports from a released subscription, and `createRealtimeAdapter` silences observers once disposal starts. An adapter that implements `RealtimeAdapter` by hand and emits `unsubscribed`, or anything else, while disposing fails the conformance suite's silence checks. Build on `createRealtimeAdapter` and emit nothing from cleanup. Source: docs/writing-an-adapter.md#rules.

### MEDIUM: Dropping the native context

Publications carry the provider's own value in `native`, and its event name in `event` where it has one. Without them, typed event hooks cannot route by name, and applications lose offsets, client info or acknowledgements. Do not add provider fields to the generic publication; they belong in `native`. Source: docs/writing-an-adapter.md#rules.

### MEDIUM: Mapping states by name

A provider's `disconnected` that it retries on its own is `connecting`. A `failed` it never retries is `disconnected`. Mapping names one to one makes applications give up while the provider is still retrying, or wait forever on a terminal failure. Source: docs/adapters.md#how-states-map.

## Completion

- Run the adapter's tests. `testRealtimeAdapter` should pass in `src/conformance.test.ts`, and the adapter's own test should prove that creating the factory opens nothing. If the cold test fails, move native client creation into `connect`.
- In an application, `realtime.channel(name).status` should reach `subscribed`. Publications should arrive with `event` and `native`. If the status stays `detached`, report a state from `subscribe`.
- Mount two consumers of one channel and open devtools. It should show one native subscription for the channel. If it shows two, remove any caching from the adapter.
- Call `connect()` again to replace the session. The old native client should close, and demanded channels should subscribe again on the new one. If the old client stays open, release it in the connection's `dispose`.
