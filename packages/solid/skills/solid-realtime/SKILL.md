---
name: solid-realtime
description: "Use when adding realtime updates to a Solid or SolidStart
  application with @priemskiyyy/simulcast-solid: mounting RealtimeProvider,
  reconnecting on sign-in or account switch, subscribing to a channel that
  follows props, showing connection and channel status, refetching when a
  status changes, reaching the native client, typing every primitive through
  Register, and keeping primitives under the right owner. Not for code
  outside components, such as stores (realtime-client)."
metadata:
  purpose: "Teach the Solid binding's model: the provider owns the session, primitives called under a component's owner hold their channel demand until it is disposed, channels follow accessors, and state arrives as accessors to track."
  type: framework
  library: "@priemskiyyy/simulcast-solid"
  library_version: "0.4.1"
  framework: solid
sources:
  - src/components/RealtimeProvider.ts
  - src/primitives/useChannel.ts
  - src/primitives/useChannelStatus.ts
  - src/primitives/internal/useObservableValue.ts
  - src/primitives/useRealtimeClient.ts
  - src/types/ChannelInput.ts
  - priemskiyyy/simulcast:docs/solid.md
  - priemskiyyy/simulcast:docs/sessions.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
  - "@priemskiyyy/simulcast#typed-events"
---

# Realtime in Solid

This skill builds on `@priemskiyyy/simulcast#realtime-client`, which covers the client, sessions and channel status, and on `@priemskiyyy/simulcast#typed-events`, which covers parsers and event maps. `@priemskiyyy/simulcast-solid` supports solid-js 1.8 and later and ships plain modules, so it needs no extra compiler step. The examples carry a `/** @jsxImportSource solid-js */` pragma so they check on their own; a Solid project sets `"jsxImportSource": "solid-js"` in its tsconfig instead.

## Rules

- Mount one `RealtimeProvider` near the root and wire its `session` to authentication (Setup).
- Call primitives only in a component below the provider, before any `await` (Common Mistakes).
- Pass a channel that depends on props or signals as an accessor ("Subscribe with an accessor channel").
- Call status and native accessors where you render, in JSX or `createMemo` ("Subscribe to status changes instead of tracking the accessor").
- React to a status change by subscribing to the status observable in `createEffect`, not by tracking the accessor ("Subscribe to status changes instead of tracking the accessor").
- Pair status and native primitives with `useChannel` or `useChannelDemand` ("Subscribe to status changes instead of tracking the accessor").

## Setup

```ts
// src/realtime.ts
import type { Centrifuge } from "centrifuge";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import type { RegisteredNativeConnection } from "@priemskiyyy/simulcast-solid";

export const realtime = new RealtimeClient({
  adapter: centrifugo({ transport: "wss://example.com/connection/websocket" }),
});

declare module "@priemskiyyy/simulcast-solid" {
  interface Register {
    client: typeof realtime;
  }
}

export const REGISTRATION_APPLIED: [RegisteredNativeConnection] extends [
  Centrifuge,
]
  ? true
  : never = true;
```

```tsx
// src/Application.tsx
/** @jsxImportSource solid-js */
import type { ParentProps } from "solid-js";
import { RealtimeProvider } from "@priemskiyyy/simulcast-solid";
import { realtime } from "src/realtime";

type ApplicationProps = ParentProps<{ accountId: string | null }>;

export const Application = (props: ApplicationProps) => (
  <RealtimeProvider
    client={realtime}
    session={{
      id: props.accountId ?? "anonymous",
      enabled: props.accountId !== null,
    }}
  >
    {props.children}
  </RealtimeProvider>
);
```

- The provider connects in an effect, so server rendering opens nothing. It releases the session when its owner is disposed.
- Changing `session.id` replaces the connection, and `session.enabled: false` releases it. Both are memoized by value, so a new object with the same values does nothing.
- The registration types every primitive. A registration that names anything but a `RealtimeClient` falls back to `unknown`. `REGISTRATION_APPLIED` names the adapter's native client and turns that into a compile error.

## Core Patterns

### Subscribe with an accessor channel

Use this for every component that renders publications.

```tsx
// src/RoomMessages.tsx
/** @jsxImportSource solid-js */
import { createSignal } from "solid-js";
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-solid";

const MessageSchema = z.object({ id: z.string(), text: z.string() });

type RoomMessagesProps = { roomId: string; isOpen: boolean };

export const RoomMessages = (props: RoomMessagesProps) => {
  const [messages, setMessages] = createSignal<string[]>([]);

  useChannel(
    () => `rooms:${props.roomId}`,
    (message) => {
      setMessages((current) => [...current, message.text]);
    },
    { parse: MessageSchema.parse, enabled: () => props.isOpen },
  );

  return <p>{messages().length} messages</p>;
};
```

- An accessor channel resubscribes when its value changes, and only then. Names are memoized, so an accessor that recomputes to the same string keeps the subscription. A plain string is fixed for the owner's lifetime.
- `enabled` takes a boolean or an accessor.
- The handler is a plain function that reads props and signals when it runs, so it needs no wrapping. It must return nothing or a promise, and a Solid setter returns its value, so call setters in a block body.
- The subscription is released when the owning component or root is disposed. Several components on one channel share one native subscription.

### Subscribe to status changes instead of tracking the accessor

Use this to refetch, log or notify when a channel's status changes.

```tsx
// src/RoomHeader.tsx
/** @jsxImportSource solid-js */
import { createEffect, onCleanup } from "solid-js";
import type { ChannelState, ConnectionState } from "@priemskiyyy/simulcast";
import {
  useChannelDemand,
  useChannelStatus,
  useConnectionState,
  useRealtimeClient,
} from "@priemskiyyy/simulcast-solid";

const OFFLINE_LABELS = {
  connecting: "Connecting...",
  disconnected: "Offline",
} satisfies Record<Exclude<ConnectionState, "connected">, string>;

const CHANNEL_LABELS = {
  detached: "Not joined",
  subscribing: "Joining...",
  subscribed: "Live",
  unsubscribed: "Unavailable",
} satisfies Record<ChannelState, string>;

type RoomHeaderProps = { roomId: string; refetch: () => Promise<unknown> };

export const RoomHeader = (props: RoomHeaderProps) => {
  const channel = () => `rooms:${props.roomId}`;
  const client = useRealtimeClient();
  const connection = useConnectionState();
  const status = useChannelStatus(channel);

  useChannelDemand(channel);

  createEffect(() => {
    const channelStatus = client().channel(channel()).status;

    onCleanup(
      channelStatus.subscribe(() => {
        const { state, recovered } = channelStatus.get();

        if (state !== "subscribed" || recovered) {
          return;
        }

        props.refetch().catch(reportError);
      }),
    );
  });

  const label = () => {
    const state = connection();

    if (state === "connected") {
      return CHANNEL_LABELS[status().state];
    }

    return OFFLINE_LABELS[state];
  };

  return <p>{label()}</p>;
};
```

These primitives return accessors for rendering, to call in JSX or `createMemo`:

| Primitive             | Follows                              |
| --------------------- | ------------------------------------ |
| `useChannelStatus`    | the channel's status                 |
| `useConnectionState`  | the connection state                 |
| `useNativeConnection` | the native client of the session     |
| `useNativeChannel`    | the native subscription of a channel |

To act on a change, subscribe to the observable itself, as above.

`label` gives every state its own text, checked by `satisfies Record`, so a new state fails to compile. It is an accessor, so it follows both primitives; an `if` in the component body would run once. `disconnected` means no session or a stopped provider, so it never reads as retrying, and `unsubscribed` means the provider will not resume the channel.

- The effect tracks only the client and the channel name, so it resubscribes when the room changes. `onCleanup` unsubscribes on disposal, and the effect never runs on the server.
- The listener runs on every change and never with the current value, so it does not fire on mount.
- None of these primitives subscribes a channel. `useChannelDemand` above keeps it open while the header is mounted; a component that already calls `useChannel` for the name needs no demand.

### Pick the primitive for typed events and native objects

Use this table when a component needs more than one channel's publications.

| Need                                         | Primitive                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, which is `null` while no session is active                     |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, an accessor                                                      |

Code generation targets Solid with `"runtime": "@priemskiyyy/simulcast-solid"` (generate-event-hooks).

## Common Mistakes

### HIGH: Passing a props value instead of an accessor

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-solid";

const MessageSchema = z.object({ text: z.string() });

type RoomFeedProps = { roomId: string; onText: (text: string) => void };

export const RoomFeed = (props: RoomFeedProps) => {
  useChannel(`rooms:${props.roomId}`, (message) => props.onText(message.text), {
    parse: MessageSchema.parse,
  });

  return null;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-solid";

const MessageSchema = z.object({ text: z.string() });

type RoomFeedProps = { roomId: string; onText: (text: string) => void };

export const RoomFeed = (props: RoomFeedProps) => {
  useChannel(
    () => `rooms:${props.roomId}`,
    (message) => props.onText(message.text),
    {
      parse: MessageSchema.parse,
    },
  );

  return null;
};
```

The component body runs once, so the first room's subscription stays when `roomId` changes. Pass an accessor. Destructuring props has the same effect. Source: src/primitives/useChannel.ts.

### HIGH: Calling primitives outside a component under the provider

Wrong:

```ts
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-solid";

const MessageSchema = z.object({ text: z.string() });

export const startRoomFeed = (onText: (text: string) => void) => {
  useChannel("rooms:1", (message) => onText(message.text), {
    parse: MessageSchema.parse,
  });
};
```

Correct:

```ts
import { z } from "zod";
import { realtime } from "src/realtime";

const MessageSchema = z.object({ text: z.string() });

export const startRoomFeed = (onText: (text: string) => void) =>
  realtime
    .channel("rooms:1")
    .subscribe((data) => onText(MessageSchema.parse(data).text));
```

The provider is found through Solid context. A primitive called in a module, a store created outside the tree, an event handler or after an `await` throws `Simulcast primitives must be used within a RealtimeProvider.` Outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/primitives/useRealtimeClient.ts.

### HIGH: Reading an accessor once

Wrong:

```tsx
/** @jsxImportSource solid-js */
import {
  useChannelDemand,
  useChannelStatus,
} from "@priemskiyyy/simulcast-solid";

export const RoomState = () => {
  const { state } = useChannelStatus("rooms:1")();

  useChannelDemand("rooms:1");

  return <p>{state}</p>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import {
  useChannelDemand,
  useChannelStatus,
} from "@priemskiyyy/simulcast-solid";

export const RoomState = () => {
  const status = useChannelStatus("rooms:1");

  useChannelDemand("rooms:1");

  return <p>{status().state}</p>;
};
```

Calling the accessor in the component body captures one value. Call it where you render it, in JSX or `createMemo`. Source: src/primitives/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { useChannelStatus } from "@priemskiyyy/simulcast-solid";

export const RoomBadge = () => {
  const status = useChannelStatus("rooms:1");

  return <p>{status().state}</p>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import {
  useChannelDemand,
  useChannelStatus,
} from "@priemskiyyy/simulcast-solid";

export const RoomBadge = () => {
  const status = useChannelStatus("rooms:1");

  useChannelDemand("rooms:1");

  return <p>{status().state}</p>;
};
```

A component that only shows `useChannelStatus("rooms:1")()` sees `detached`. Add `useChannel` or `useChannelDemand` for that name. Source: docs/solid.md#primitives.

### MEDIUM: Using primitives in the component that renders the provider

Context only reaches the provider's children, so a primitive in the same component that renders `<RealtimeProvider>` throws. Move realtime code into a child component. Source: src/components/RealtimeProvider.ts.

### MEDIUM: Looking for `onChange`

The Solid primitives take no `onChange` argument, unlike React's. Tracking the accessor in `createEffect` is not a substitute: the effect also runs once with the current value, reacts one step after the change, and sees only the last value of a batch. Subscribe to `client().channel(name).status` inside `createEffect` and release it with `onCleanup`, as in "Subscribe to status changes instead of tracking the accessor". Source: docs/solid.md#primitives.

## Completion

- Check the root component. One `RealtimeProvider` should get `session.id` and `session.enabled` from authentication. If the account switch keeps the old connection, pass the account id as `session.id`.
- Switch rooms with devtools open. The old channel should be released and the new one subscribed. If the old one stays, pass the channel as an accessor.
- Search component bodies for accessor calls stored in variables, and for `createEffect` that reads a status accessor. Accessors should be called in JSX or `createMemo`, and reactions should subscribe to the status observable. If you find either, move the call into JSX, or move the reaction to a status subscription.
- Run the type check. `REGISTRATION_APPLIED` should compile. If it fails, register `typeof realtime`.
