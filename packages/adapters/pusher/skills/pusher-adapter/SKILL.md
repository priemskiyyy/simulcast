---
name: pusher-adapter
description: "Use when connecting Simulcast to Pusher Channels (or a
  Pusher-compatible server such as Soketi) with @priemskiyyy/simulcast-pusher
  and pusher-js: pusher({ key, options }) with the required cluster, channel
  authorization for private- and presence- channels, publications named by
  Pusher event, which pusher: events become channel state and which are
  dropped, presence members and member events on the native channel, client
  events with trigger, why recovered is always false, and the shared channel
  object behind pusher.subscribe and unsubscribe."
metadata:
  purpose: "Teach the Pusher adapter's mapping: options passed to pusher-js, how events, subscription results and reconnects reach Simulcast, and which Pusher features stay on the native channel without breaking Simulcast's ownership of it."
  type: core
  library: "@priemskiyyy/simulcast-pusher"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client`. Install `@priemskiyyy/simulcast-pusher` with `pusher-js` 8, its peer dependency.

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

`key` and `options` go to `new Pusher(key, options)` once per session; pusher-js 8 requires `options` and its `cluster`. Its type also requires `transport` next to `endpoint` in `channelAuthorization`. Channel names keep Pusher's prefixes: `private-` and `presence-` channels are authorized through `channelAuthorization`, other names are public.

## Core Patterns

### Read what publications and statuses carry

| Simulcast value                  | From Pusher                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `publication.event`              | the Pusher event name, so typed event hooks need no `decode`                                                    |
| `publication.data`               | the event's data, already parsed                                                                                |
| `publication.native`             | `{ event, data }`                                                                                               |
| channel `subscribed`             | `pusher:subscription_succeeded`                                                                                 |
| channel `error` + `unsubscribed` | `pusher:subscription_error`, with Pusher's error in `status.error.error`                                        |
| channel `subscribing`            | after subscribe, and again whenever the connection leaves `connected`                                           |
| connection state                 | `unavailable` reports `connecting` (pusher-js keeps retrying); `failed` and `initialized` report `disconnected` |
| `status.recovered`               | always `false`: Pusher does not replay missed events                                                            |

Other `pusher:` events, such as `pusher:member_added`, `pusher:member_removed` and `pusher:subscription_count`, never become publications; listen for them on the native channel.

### Refetch after every resubscription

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

With Pusher, `recovered` is never `true`, so every return to `subscribed`, the first included, may follow a gap. In components, use the binding's status hook or ref the same way.

### Read presence members from the native channel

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

The native subscription is pusher-js's `Channel`, a `PresenceChannel` for `presence-` names, with `members.count`, `members.each`, `members.get(id)` and `members.me`. pusher-js exports `PresenceChannel` as a type only, so narrow with a type guard rather than `instanceof`. Presence channels need an authorization endpoint that returns the user's `channel_data`.

### Send client events through the native channel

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

Client events need client events enabled for the Pusher app, a `private-` or `presence-` channel, a name starting with `client-` (pusher-js throws otherwise), and a subscribed channel. Subscribers receive them as publications whose `event` is `client-typing`. Server publishing goes through your backend and the Pusher server SDK.

## Common Mistakes

### HIGH: Subscribing or unsubscribing through the native client

Wrong:

```ts
import { realtime } from "src/realtime";

export const leaveRoom = (roomId: string) => {
  realtime.native.get()?.unsubscribe(`private-rooms-${roomId}`);
};
```

pusher-js keeps one channel object per name, shared with Simulcast. Your `unsubscribe` ends the subscription every Simulcast consumer of that channel relies on, and Simulcast's cleanup ends one you created with `pusher.subscribe`. Release Simulcast consumers instead, and read the channel through `channel(name).native` or `useNativeChannel`. Source: src/pusher.ts.

### HIGH: Expecting presence events as publications

`useChannel("presence-rooms-1", handler)` never sees `pusher:member_added` or `pusher:member_removed`; the adapter drops `pusher:` events after mapping subscription results. Bind them on the native `PresenceChannel` as above. Source: src/pusher.ts.

### HIGH: Private data on an unprefixed channel name

A channel without `private-` or `presence-` is public: Pusher never asks your authorization endpoint, and anyone with the key can subscribe. Prefix every channel that needs authorization. Source: docs/adapters.md#pusher-channels.

### MEDIUM: Waiting for `recovered: true`

Pusher never replays missed events, so `recovered` stays `false`; code that waits for a recovery signal, or refetches only after errors it noticed, misses updates sent while the connection was down. Refetch whenever a channel returns to `subscribed`. Source: docs/error-handling.md#recovering-missed-publications.

### MEDIUM: Triggering before the channel is subscribed

`channel.trigger("client-typing", data)` on a channel that is still subscribing only logs a warning in pusher-js and sends the event before the server has authorized the subscription. Check `channel.subscribed`, or the Simulcast status, first. Source: src/pusher.ts.

## Completion

- Private and presence channels carry their prefixes, and the authorization endpoint answers for both.
- Typed event hooks receive Pusher events without a `decode`.
- Presence counts update on join and leave through native `pusher:member_*` bindings that rebind when the session changes.
- No code calls `subscribe` or `unsubscribe` on the native Pusher client for channels Simulcast consumes.
