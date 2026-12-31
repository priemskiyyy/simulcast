---
name: pusher-adapter
description: "Use when connecting a Simulcast application to Pusher Channels,
  or a Pusher-compatible server such as Soketi, with
  @priemskiyyy/simulcast-pusher and pusher-js: setting the key and cluster,
  authorizing private and presence channels, refetching after reconnects,
  showing presence members, and sending client events. Not for presence on
  other providers (presence-and-native-apis)."
metadata:
  purpose: "Teach the Pusher adapter's mapping: options passed to pusher-js, how events, subscription results and reconnects reach Simulcast, and which Pusher features stay on the native channel without breaking Simulcast's ownership of it."
  type: core
  library: "@priemskiyyy/simulcast-pusher"
  library_version: "0.4.6"
sources:
  - src/pusher.ts
  - src/types/PusherAdapterOptions.ts
  - src/types/PusherPublication.ts
  - src/utils/constants/connectionStates.ts
  - priemskiyyy/simulcast:docs/adapters.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# Pusher adapter

This skill builds on `@priemskiyyy/simulcast#realtime-client`. Install `@priemskiyyy/simulcast-pusher` together with `pusher-js` 8, its peer dependency.

## Rules

- Prefix every channel that needs authorization with `private-` or `presence-` (Setup).
- Refetch whenever a channel returns to `subscribed`, because Pusher never recovers missed events ("Refetch after every resubscription").
- Read presence members and member events on the native channel, never through `useChannel` ("Show presence members from the native channel").
- Never call `subscribe` or `unsubscribe` on the native Pusher client for a channel Simulcast consumes (Common Mistakes).

## Setup

```ts
// src/realtime.ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { pusher } from "@priemskiyyy/simulcast-pusher";

export const realtime = new RealtimeClient({
  adapter: pusher({
    key: "app-key",
    options: {
      cluster: "eu",
      channelAuthorization: { endpoint: "/pusher/auth", transport: "ajax" },
    },
  }),
});
```

- `key` and `options` go to `new Pusher(key, options)` once per session.
- pusher-js 8 requires `options` and its `cluster`. Its type also requires `transport` next to `endpoint` in `channelAuthorization`.
- Channel names keep Pusher's prefixes. Channels named `private-` and `presence-` are authorized through `channelAuthorization`; other names are public.

What Simulcast receives from Pusher:

| Simulcast value                      | From Pusher                                                              |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `publication.event`                  | the Pusher event name, so typed event hooks need no `decode`             |
| `publication.data`                   | the event's data, already parsed                                         |
| `publication.native`                 | `{ event, data }`                                                        |
| channel `subscribed`                 | `pusher:subscription_succeeded`                                          |
| channel `error`, then `unsubscribed` | `pusher:subscription_error`, with Pusher's error in `status.error.error` |
| channel `subscribing`                | after subscribe, and again while the connection comes back               |
| connection `connecting`              | Pusher's `unavailable`, while pusher-js keeps retrying                   |
| connection `disconnected`            | Pusher's `failed`, `disconnected` and `initialized`                      |
| channel `unsubscribed`, no `error`   | the connection is `disconnected`, so pusher-js sends nothing any more    |
| `status.recovered`                   | always `false`, because Pusher does not replay missed events             |

Other `pusher:` events never become publications. Examples are `pusher:member_added`, `pusher:member_removed` and `pusher:subscription_count`; listen for them on the native channel.

## Core Patterns

### Refetch after every resubscription

Use this for every channel whose data the application also loads over HTTP.

```ts
// src/realtime/refetchOnResubscribe.ts
import { realtime } from "src/realtime";

export const refetchOnResubscribe = (
  channel: string,
  refetch: () => Promise<unknown>,
) => {
  const status = realtime.channel(channel).status;

  return status.subscribe(() => {
    if (status.get().state !== "subscribed") {
      return;
    }

    refetch().catch(reportError);
  });
};
```

- With Pusher, `recovered` is never `true`. Every return to `subscribed`, the first one included, may follow a gap.
- In React components, pass the same reaction as `useChannelStatus(channel, onChange)`. In Vue, Solid and Svelte, subscribe to the status observable as the framework skill shows.

### Show presence members from the native channel

Use this to show who is in a `presence-` channel.

```ts
// src/realtime/watchMembers.ts
import type { Channel, PresenceChannel } from "pusher-js";
import { realtime } from "src/realtime";

const isPresenceChannel = (channel: Channel): channel is PresenceChannel =>
  "members" in channel;

export const watchMembers = (
  roomId: string,
  onCount: (count: number) => void,
) => {
  const room = realtime.channel(`presence-rooms-${roomId}`);
  const release = room.subscribe(() => {});
  let unbind = () => {};

  const bind = () => {
    unbind();
    unbind = () => {};
    const channel = room.native.get();

    if (channel === null || !isPresenceChannel(channel)) {
      return;
    }

    const update = () => onCount(channel.members.count);

    channel.bind("pusher:subscription_succeeded", update);
    channel.bind("pusher:member_added", update);
    channel.bind("pusher:member_removed", update);

    if (channel.subscribed) {
      update();
    }

    unbind = () => {
      channel.unbind("pusher:subscription_succeeded", update);
      channel.unbind("pusher:member_added", update);
      channel.unbind("pusher:member_removed", update);
    };
  };

  const stop = room.native.subscribe(bind);
  bind();

  return () => {
    stop();
    unbind();
    release();
  };
};
```

- The native subscription is pusher-js's `Channel`, and a `PresenceChannel` for `presence-` names.
- A `PresenceChannel` keeps its members in `members`:
  - `members.count` is the number of members;
  - `members.each` visits every member;
  - `members.get(id)` reads one member;
  - `members.me` is this client.
- pusher-js exports `PresenceChannel` as a type only, so narrow with a type guard rather than `instanceof`.
- Presence channels need an authorization endpoint that returns the user's `channel_data`.

### Send client events through the native channel

Use this for short-lived peer messages such as typing indicators.

```ts
// src/realtime/sendTyping.ts
import { realtime } from "src/realtime";

export const sendTyping = (roomId: string) => {
  const channel = realtime.channel(`private-rooms-${roomId}`).native.get();

  if (channel === null || !channel.subscribed) {
    return false;
  }

  return channel.trigger("client-typing", { at: Date.now() });
};
```

- Client events need client events enabled for the Pusher app, and a `private-` or `presence-` channel that is subscribed.
- The event name must start with `client-`; pusher-js throws otherwise.
- Subscribers receive client events as publications whose `event` is `client-typing`.
- Server publishing goes through your backend and the Pusher server SDK.

## Common Mistakes

### HIGH: Subscribing or unsubscribing through the native client

Wrong:

```ts
import { realtime } from "src/realtime";

export const leaveRoom = (roomId: string) => {
  realtime.native.get()?.unsubscribe(`private-rooms-${roomId}`);
};
```

Correct:

```ts
import { realtime } from "src/realtime";

export const joinRoom = (roomId: string) =>
  realtime.channel(`private-rooms-${roomId}`).subscribe(() => {});
```

pusher-js keeps one channel object per name, shared with Simulcast, so your `unsubscribe` ends the subscription every Simulcast consumer of that channel relies on. Simulcast's cleanup likewise ends one you created with `pusher.subscribe`; release Simulcast consumers instead, and read the channel through `channel(name).native` or `useNativeChannel`. Source: src/pusher.ts.

### HIGH: Expecting presence events as publications

Wrong:

```ts
import { realtime } from "src/realtime";

export const watchJoins = (onJoin: () => void) =>
  realtime.channel("presence-rooms-1").subscribe((publication) => {
    if (publication.event !== "pusher:member_added") {
      return;
    }

    onJoin();
  });
```

Correct:

```ts
import { watchMembers } from "src/realtime/watchMembers";

export const watchJoins = (onCount: (count: number) => void) =>
  watchMembers("1", onCount);
```

The adapter drops `pusher:` events after mapping subscription results. So `pusher:member_added` and `pusher:member_removed` never reach a consumer or a handler. Bind them on the native `PresenceChannel`, as in "Show presence members from the native channel". Source: src/pusher.ts.

### HIGH: Private data on an unprefixed channel name

Wrong:

```ts
import { realtime } from "src/realtime";

export const watchInvoices = (onInvoice: (data: unknown) => void) =>
  realtime.channel("invoices").subscribe(({ data }) => onInvoice(data));
```

Correct:

```ts
import { realtime } from "src/realtime";

export const watchInvoices = (onInvoice: (data: unknown) => void) =>
  realtime.channel("private-invoices").subscribe(({ data }) => onInvoice(data));
```

A channel without `private-` or `presence-` is public. Pusher never asks your authorization endpoint, and anyone with the key can subscribe. Source: docs/adapters.md#pusher-channels.

### MEDIUM: Waiting for `recovered: true`

Pusher never replays missed events, so `recovered` stays `false`. Code that waits for a recovery signal, or refetches only after errors it noticed, misses updates sent while the connection was down. Refetch whenever a channel returns to `subscribed`. Source: docs/error-handling.md#recovering-missed-publications.

### MEDIUM: Triggering before the channel is subscribed

`channel.trigger("client-typing", data)` on a channel that is still subscribing only logs a warning in pusher-js. It sends the event before the server has authorized the subscription. Check `channel.subscribed`, or the Simulcast status, first. Source: src/pusher.ts.

## Completion

- List every channel name that carries private or per-user data. Each should start with `private-` or `presence-`, and the authorization endpoint should answer for both. If one is public, rename it on the client and the server.
- Send a test event and check that its typed event hook runs without a `decode`. If it does not, compare the hook's event name with the Pusher event name.
- Open the same `presence-` channel in two browsers, then close one. The member count should update on join and on leave, and again after a reconnect. If it stops after a reconnect, rebind `pusher:member_added` and `pusher:member_removed` when `channel(name).native` changes.
- Search for `subscribe(` and `unsubscribe(` on `realtime.native`. None should target a channel Simulcast consumes. If one does, replace it with a Simulcast consumer and its cleanup.
