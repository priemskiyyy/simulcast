---
name: solid-realtime
description: "Use when adding realtime updates to a Solid or SolidStart
  application with @priemskiyyy/simulcast-solid: the RealtimeProvider
  component and its session prop, useChannel with a value or accessor
  channel, parse and an accessor enabled option, accessors from
  useChannelStatus, useConnectionState, useNativeConnection and
  useNativeChannel, tracking them in createEffect instead of an onChange
  callback, useChannelDemand, createChannelEventHooks, registering the client
  type, why a plain props string never resubscribes, and ownership rules for
  primitives."
metadata:
  purpose: "Teach the Solid binding's model: the provider owns the session, primitives called under a component's owner hold their channel demand until it is disposed, channels follow accessors, and state arrives as accessors to track."
  type: framework
  library: "@priemskiyyy/simulcast-solid"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client` (the client, sessions and channel status) and `@priemskiyyy/simulcast#typed-events` (parsers and event maps). `@priemskiyyy/simulcast-solid` supports solid-js 1.8 and later and ships plain modules, so it needs no extra compiler step. The examples carry a `/** @jsxImportSource solid-js */` pragma so they check on their own; a Solid project sets `"jsxImportSource": "solid-js"` in its tsconfig instead.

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

export const Application = (
  props: ParentProps<{ accountId: string | null }>,
) => (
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

The provider connects in an effect, so server rendering opens nothing, and releases the session when its owner is disposed. Changing `session.id` replaces the connection; `session.enabled: false` releases it; both are memoized by value, so a new object with the same values does nothing. The registration types every primitive; a registration that names anything but a `RealtimeClient` falls back to `unknown`, which `REGISTRATION_APPLIED`, naming the adapter's native client, turns into a compile error.

## Core Patterns

### Subscribe with an accessor channel

```tsx
// src/RoomMessages.tsx
/** @jsxImportSource solid-js */
import { createSignal } from "solid-js";
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-solid";

const MessageSchema = z.object({ id: z.string(), text: z.string() });

export const RoomMessages = (props: { roomId: string; isOpen: boolean }) => {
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

An accessor channel resubscribes when its value changes, and only then: names are memoized, so an accessor that recomputes to the same string keeps the subscription. A plain string is fixed for the owner's lifetime. `enabled` takes a boolean or an accessor. The handler is a plain function; it reads props and signals when it runs, so it needs no wrapping. It must return nothing or a promise, and a Solid setter returns its value, so call setters in a block body. The subscription is released when the owning component or root is disposed. Several components on one channel share one native subscription.

### Track status in an effect instead of an `onChange` callback

```tsx
// src/RoomHeader.tsx
/** @jsxImportSource solid-js */
import { createEffect, on } from "solid-js";
import type { ChannelStatus } from "@priemskiyyy/simulcast";
import {
  useChannelDemand,
  useChannelStatus,
  useConnectionState,
} from "@priemskiyyy/simulcast-solid";

export const RoomHeader = (props: {
  roomId: string;
  refetch: () => Promise<unknown>;
}) => {
  const channel = () => `rooms:${props.roomId}`;
  const connection = useConnectionState();
  const status = useChannelStatus(channel);

  useChannelDemand(channel);

  createEffect(
    on(
      status,
      (next: ChannelStatus) => {
        if (next.state === "subscribed" && !next.recovered) {
          props.refetch().catch(reportError);
        }
      },
      { defer: true },
    ),
  );

  return (
    <p>{connection() === "connected" ? status().state : "Reconnecting..."}</p>
  );
};
```

`useChannelStatus`, `useConnectionState`, `useNativeConnection` and `useNativeChannel` return accessors: call them in JSX, `createMemo` or `createEffect`. None of them subscribes a channel; `useChannelDemand` above keeps it open while the header is mounted. A component that already calls `useChannel` for the name needs no demand.

### Typed events and native objects

| Need                                         | Primitive                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, `null` while no session is active                              |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, an accessor                                                      |

Code generation targets Solid with `"runtime": "@priemskiyyy/simulcast-solid"` (generate-event-hooks).

## Common Mistakes

### HIGH: Passing a props value instead of an accessor

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { useChannel } from "@priemskiyyy/simulcast-solid";

export const RoomFeed = (props: {
  roomId: string;
  onText: (text: string) => void;
}) => {
  useChannel(`rooms:${props.roomId}`, (message: { text: string }) =>
    props.onText(message.text),
  );

  return null;
};
```

The component body runs once, so the first room's subscription stays when `roomId` changes. Pass `` () => `rooms:${props.roomId}` ``. Destructuring props has the same effect. Source: src/primitives/useChannel.ts.

### HIGH: Calling primitives outside a component under the provider

The provider is found through Solid context, so a primitive called in a module, a store created outside the tree, an event handler or after an `await` throws `Simulcast primitives must be used within a RealtimeProvider.` For code outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/primitives/useRealtimeClient.ts.

### HIGH: Reading an accessor once

`const { state } = useChannelStatus(channel)()` in the component body captures one value. Call the accessor where you need it: JSX, `createMemo` or `createEffect`. Source: src/primitives/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

A component that only shows `useChannelStatus("rooms:1")()` sees `detached`. Add `useChannel` or `useChannelDemand` for that name. Source: docs/solid.md#primitives.

### MEDIUM: Using primitives in the component that renders the provider

Context only reaches the provider's children, so a primitive in the same component that renders `<RealtimeProvider>` throws. Move realtime code into a child component. Source: src/components/RealtimeProvider.ts.

### MEDIUM: Looking for `onChange`

The Solid primitives take no `onChange` argument, unlike React's. Track the accessor with `createEffect(on(status, ...))`. An effect also runs once with the current value; pass `{ defer: true }` to `on` to react only to changes. Source: docs/solid.md#primitives.

## Completion

- One `RealtimeProvider` near the root with `session.id` and `session.enabled` wired to authentication.
- Every channel argument that depends on props or signals is an accessor; switching rooms moves the subscription (devtools shows the old channel released).
- Status and native accessors are called in tracked scopes, never read once into a variable.
- `REGISTRATION_APPLIED` compiles.
