---
name: write-adapter
description: "Use when connecting Simulcast to a realtime provider, SDK or
  transport it has no adapter for, in a library or inside an application:
  createRealtimeAdapter with explicit generics, the cold factory and connect
  contract, mapping provider states onto connecting/connected/disconnected and
  subscribing/subscribed/unsubscribed by meaning, publications with event and
  native context, the recovered detail, rollback when subscribe throws,
  silence after dispose, and the testRealtimeAdapter conformance suite from
  @priemskiyyy/simulcast/testing. Check the eleven shipped adapters first."
metadata:
  purpose: "Teach how to write an adapter that only translates one provider onto the contract, leaving deduplication, fan-out, stale-callback protection and the detached state to the core, and how to prove it with the shared conformance suite."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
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

Read realtime-client first. Check the shipped adapters before writing one: Centrifugo, Pusher, Ably, Supabase, Socket.IO, Phoenix, MQTT, PartyKit, SSE, BroadcastChannel, and a generic WebSocket adapter for your own multiplexed protocol (websocket-adapter) already exist.

An adapter is a cold description of one provider. The core owns deduplication, consumer fan-out, stale-callback protection and the `detached` state; the adapter creates native resources and forwards their events.

## Setup

The example maps a fictional `acme-realtime` SDK: `new AcmeClient(url)` starts connecting in its constructor and reports `idle`, `connecting`, `open`, `reconnecting` or `closed` through `client.state` and a `"state"` event; `client.room(name)` returns a room with `join()`, `leave()`, a `state` of `joining`, `joined`, `rejoining` or `rejected`, and `"state"` and `"message"` events.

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

const CONNECTION_STATES = {
  idle: "disconnected",
  connecting: "connecting",
  open: "connected",
  reconnecting: "connecting",
  closed: "disconnected",
} satisfies Record<AcmeState, ConnectionState>;

const ROOM_STATES = {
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

`createRealtimeAdapter<TNativeConnection, TNativePublication, TNativeSubscription>` needs explicit generics: the publication type cannot be inferred from a callback parameter. It adds what every adapter needs: idempotent disposal, subscriptions released with their connection, observers silenced after dispose, and a thrown error for `subscribe` on a disposed connection. `name` is for diagnostics only.

## Core Patterns

### Keep the contract

| Member               | Called                                  | Does                                                                                     |
| -------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| the factory (`acme`) | when the application creates the client | captures options; opens nothing                                                          |
| `connect(observer)`  | once per session                        | synchronously creates a fresh native client and returns `{ native, subscribe, dispose }` |
| `subscribe(request)` | when a channel gains demand             | creates the native subscription and returns `{ native, dispose }`                        |
| `dispose()`          | when the session or subscription ends   | releases everything; emits nothing from then on                                          |

Observers have no optional methods. A provider without state callbacks has the adapter report state itself, as `subscribe` reports the room's current state above. Report progress through the observer after returning or synchronously during the call; the core handles both, including an observer callback that replaces the session while `connect` or `subscribe` runs.

### Map states by meaning

`connecting` and `subscribing` mean the provider is not delivering yet and keeps trying on its own; `disconnected` and `unsubscribed` mean it stopped and will not resume this resource. Map every native state through a `Record` over the provider's state union, so a new provider state fails to compile. A provider with no shared connection (SSE, PartyKit and BroadcastChannel do this) reports `connected` at once with `native: null` and carries all state on its channels.

### Report recovery when the provider has it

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

Pass `{ recovered: true }` with `subscribed` only when the provider replayed every publication missed since the last subscription, as the Centrifugo adapter does from its `subscribed` event. Omit the detail otherwise; the core reports `recovered: false`, which tells applications to refetch.

### Prove the contract with the conformance suite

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

`testRealtimeAdapter` registers Vitest tests (Vitest is an optional peer of `@priemskiyyy/simulcast`): idempotent disposal, `subscribe` rejected after disposal, publications delivered with `data` and `native`, channels kept apart, silence after disposal, and only contract state strings reported. `publish` makes the stubbed provider deliver `data` on `channel` to the connection the suite created; pass `channels: [first, second]` when the provider constrains names. The suite cannot check that the factory is cold, so the adapter's own tests assert that creating it opens nothing, along with state mapping, event names, reconnects, setup failure and option passthrough. Each shipped adapter's `src/conformance.test.ts` is a harness to copy.

## Common Mistakes

### HIGH: Deduplicating or reference counting in the adapter

The core keeps at most one native subscription per channel per connection, calling `subscribe` again only after the previous one was released, and fans publications out itself. An adapter-side cache returns a subscription whose `dispose` another consumer may already have run, or keeps native resources the core believes released. Source: docs/writing-an-adapter.md#rules.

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

The connection opens when the application creates the client, the second session reuses a closed client, and server rendering connects. Create the native client inside `connect`, once per call, as in Setup. Source: src/types/RealtimeAdapter.ts.

### MEDIUM: Reporting from `dispose`

The core reports `detached` itself and ignores reports from a released subscription, and `createRealtimeAdapter` silences observers once disposal starts. An adapter that implements `RealtimeAdapter` by hand and emits `unsubscribed` (or anything) while disposing fails the conformance suite's silence checks. Build on `createRealtimeAdapter` and emit nothing from cleanup. Source: docs/writing-an-adapter.md#rules.

### HIGH: No rollback when the SDK throws in `subscribe`

Listeners registered before a throwing `join()` stay attached and the native room stays registered, so the next attempt for that channel can collide with it. Release what was registered, then rethrow, as in Setup; the core then leaves the channel `detached` so it can be retried. Source: docs/writing-an-adapter.md#rules.

### HIGH: Never reporting a subscription state

The channel status only changes when the adapter reports one. An adapter that forwards publications but never calls `observer.state` leaves every channel looking `detached` and fails the conformance suite. Report the current state when subscribing, then follow the provider. Source: src/testing/testRealtimeAdapter.ts.

### MEDIUM: Dropping the native context

Publications carry the provider's own value in `native` and its event name in `event` where it has one. Without them, typed event hooks cannot route by name and applications lose offsets, client info or acknowledgements. Do not add provider fields to the generic publication; they belong in `native`. Source: docs/writing-an-adapter.md#rules.

### MEDIUM: Mapping states by name

A provider's `disconnected` that it retries on its own is `connecting`, and a `failed` it never retries is `disconnected`. Mapping names one to one makes applications give up while the provider is still retrying, or wait forever on a terminal failure. Source: docs/adapters.md#how-states-map.

## Completion

- `testRealtimeAdapter` passes in `src/conformance.test.ts`, and the adapter's own tests prove the factory is cold.
- In an application, `realtime.channel(name).status` reaches `subscribed`, publications arrive with `event` and `native`, and devtools shows one native subscription per channel across consumers.
- Replacing the session (`connect()` again) closes the old native client and re-subscribes demanded channels on the new one.
