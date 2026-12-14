---
name: react-realtime
description: "Use when adding realtime updates to a React or React Native
  application with @priemskiyyy/simulcast-react: RealtimeProvider and its
  session prop (id for account switches, enabled for sign-in and app
  background), useChannel with parse and enabled, why handlers need no
  useCallback, useChannelStatus and useConnectionState with onChange,
  useChannelDemand, useNativeChannel, useNativeConnection,
  createChannelEventHooks, registering the client type with Register,
  server rendering and React Server Components, and the provider-missing
  error."
metadata:
  purpose: "Teach the React binding's ownership model: one provider owns the session, hooks own their channel demand, and callbacks always see current props, so components subscribe declaratively and never manage connections, cleanup or memoization themselves."
  type: framework
  library: "@priemskiyyy/simulcast-react"
  library_version: "0.4.0"
  framework: react
sources:
  - src/context/RealtimeProvider.tsx
  - src/hooks/useChannel.ts
  - src/hooks/useChannelStatus.ts
  - src/hooks/useConnectionState.ts
  - src/hooks/internal/useObservableValue.ts
  - src/hooks/useChannelDemand.ts
  - src/hooks/createChannelEventHooks.ts
  - src/types/Register.ts
  - priemskiyyy/simulcast:docs/hooks.md
  - priemskiyyy/simulcast:docs/sessions.md
  - priemskiyyy/simulcast:docs/server-rendering.md
  - priemskiyyy/simulcast:docs/react-native.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
  - "@priemskiyyy/simulcast#typed-events"
---

# Realtime in React

This skill builds on `@priemskiyyy/simulcast#realtime-client` (the client, sessions and channel status) and `@priemskiyyy/simulcast#typed-events` (parsers and event maps). `@priemskiyyy/simulcast-react` needs React 19.2 or later and also serves React Native.

## Setup

```ts
// src/realtime.ts
import type { Centrifuge } from "centrifuge";
import { z } from "zod";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import type { RegisteredNativeConnection } from "@priemskiyyy/simulcast-react";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

const TokenResponseSchema = z.object({ token: z.string() });

const fetchConnectionToken = async () => {
  const response = await fetch("/realtime/token", { method: "POST" });
  const { token } = TokenResponseSchema.parse(await response.json());

  return token;
};

export const realtime = new RealtimeClient({
  adapter: centrifugo({
    transport: "wss://example.com/connection/websocket",
    options: { getToken: fetchConnectionToken },
  }),
});

declare module "@priemskiyyy/simulcast-react" {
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
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => (
  <RealtimeProvider
    client={realtime}
    session={{ id: accountId ?? "anonymous", enabled: accountId !== null }}
  >
    {children}
  </RealtimeProvider>
);
```

Create the client once in a module and mount one provider near the root. The provider connects in an effect and releases the session on unmount. `session.id` replaces the connection when it changes, keeping children mounted; `session.enabled` (default `true`) releases the session while `false`. A new `session` object each render changes nothing; only its `id` and `enabled` values count.

Registering the client types every hook: `useNativeConnection()` becomes `Centrifuge | null` and handlers see Centrifugo's publication context in `native`. A registration that names anything but a `RealtimeClient` (the factory function instead of its return type, say) silently falls back to `unknown`; `REGISTRATION_APPLIED`, which names the adapter's native client, turns that into a compile error.

## Core Patterns

### Subscribe in the component that needs the data

```tsx
// src/RoomMessages.tsx
import { useState } from "react";
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-react";

const MessageSchema = z.object({ id: z.string(), text: z.string() });

type RoomMessagesProps = {
  roomId: string;
  isOpen: boolean;
  onMessage: (text: string) => void;
};

export const RoomMessages = ({
  roomId,
  isOpen,
  onMessage,
}: RoomMessagesProps) => {
  const [messages, setMessages] = useState<string[]>([]);

  useChannel(
    `rooms:${roomId}`,
    (message) => {
      setMessages((current) => [...current, message.text]);
      onMessage(message.text);
    },
    { parse: MessageSchema.parse, enabled: isOpen },
  );

  return <p>{messages.length} messages</p>;
};
```

| Change                      | Effect                                                                 |
| --------------------------- | ---------------------------------------------------------------------- |
| `channel` string            | releases the old channel, demands the new one                          |
| `enabled` becomes `false`   | releases this consumer's demand; the channel closes if it was the last |
| handler or `parse` identity | nothing: the next publication calls the latest one                     |
| component unmounts          | releases this consumer's demand                                        |

The handler runs through `useEffectEvent`, so it reads the current props and state (`onMessage` above) without resubscribing; do not wrap it in `useCallback`. Several components on one channel share one native subscription. Handlers may be async, but publications are not queued behind them. Inside a component, prefer `useChannel` to `useRealtimeClient().channel(name).subscribe(...)` in your own effect.

### Read status and connection state

```tsx
// src/RoomHeader.tsx
import {
  useChannelStatus,
  useConnectionState,
} from "@priemskiyyy/simulcast-react";

type RoomHeaderProps = { roomId: string; refetch: () => Promise<unknown> };

export const RoomHeader = ({ roomId, refetch }: RoomHeaderProps) => {
  const connection = useConnectionState();
  const status = useChannelStatus(`rooms:${roomId}`, (next) => {
    if (next.state !== "subscribed" || next.recovered) {
      return;
    }

    return refetch();
  });

  if (connection !== "connected") {
    return <p>Reconnecting...</p>;
  }

  return <p>{status.state === "subscribed" ? "Live" : "Joining..."}</p>;
};
```

Each status hook has two forms, and one call can use both:

| Call                                        | Does                                           |
| ------------------------------------------- | ---------------------------------------------- |
| `const state = useConnectionState()`        | renders the current value                      |
| `useConnectionState((state) => ...)`        | reacts to each later change                    |
| `const status = useChannelStatus(name, cb)` | renders the current value and reacts, as above |

The callback is the place for a reaction to a status change; never watch the returned value with `useEffect`. Its semantics, from `src/hooks/internal/useObservableValue.ts`:

- It runs for changes after the hook registers it, never for the current value, so it does not fire on mount.
- It receives the new value and reads the latest props and state through `useEffectEvent`, so it needs no `useCallback`.
- It may be async. A throw or a rejected returned promise is rethrown in a microtask, without affecting other listeners.
- A separate effect owns its listener, so it never runs during server rendering. The component rerenders on every change in either form, through `useSyncExternalStore`.

Neither hook subscribes a channel: `RoomHeader` alone shows `detached`.

### Typed events, native objects and demand

| Need                                         | Hook                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, `null` while no session is active                              |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`                                                                   |

### Server rendering and React Native

The published bundle starts with `"use client"`, so server component trees can import the provider, but it and the hooks run in client components. On the server and in the first hydration render, `useConnectionState()` is `"disconnected"`, `useChannelStatus()` is `detached` and the native hooks are `null`; the connection starts after hydration. In React Native, pause the session in the background with `session={{ enabled: appState === "active" }}`, reading `AppState` through `useSyncExternalStore` (subscribe with `AppState.addEventListener("change", ...)`, snapshot `AppState.currentState`) rather than copying it into `useState` from an effect, and refetch on return: messages sent while inactive are not delivered.

## Common Mistakes

### CRITICAL: Creating the client inside a component

Wrong:

```tsx
import type { ReactNode } from "react";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => {
  const realtime = new RealtimeClient({
    adapter: centrifugo({
      transport: "wss://example.com/connection/websocket",
    }),
  });

  return <RealtimeProvider client={realtime}>{children}</RealtimeProvider>;
};
```

Every render builds a new client, and the provider's effect, which depends on `client`, closes the connection and opens another. Create it once in a module, as in Setup. Source: src/context/RealtimeProvider.tsx.

### HIGH: Calling `connect()` beside the provider

`useEffect(() => realtime.connect(), [])` next to `RealtimeProvider` gives the client two session owners: each call replaces the other's session, and when the newer owner cleans up, the older one is left without a connection. The provider is the owner; control it through `session`. Source: docs/sessions.md#in-react.

### HIGH: Switching accounts without changing `session.id`

With `session={{ enabled: isSignedIn }}`, signing in as another account keeps the first account's connection and channel authorizations, because nothing told the provider to reconnect. Pass the account id as `session.id`. Remounting the provider with a `key` also reconnects, but discards every child's state. Source: docs/sessions.md#in-react.

### HIGH: Calling `useChannel` conditionally

`if (isOpen) useChannel(...)` breaks the rules of hooks. Pass `{ enabled: isOpen }`; the hook releases its demand while disabled. Source: src/hooks/useChannel.ts.

### HIGH: Watching the hook's value with `useEffect`

Wrong:

```tsx
import { useEffect } from "react";
import { useConnectionState } from "@priemskiyyy/simulcast-react";

type ReconnectNoticeProps = { refetch: () => Promise<unknown> };

export const ReconnectNotice = ({ refetch }: ReconnectNoticeProps) => {
  const connection = useConnectionState();

  useEffect(() => {
    if (connection !== "connected") {
      return;
    }

    refetch().catch(reportError);
  }, [connection, refetch]);

  return <p>{connection}</p>;
};
```

Correct:

```tsx
import { useConnectionState } from "@priemskiyyy/simulcast-react";

type ReconnectNoticeProps = { refetch: () => Promise<unknown> };

export const ReconnectNotice = ({ refetch }: ReconnectNoticeProps) => {
  const connection = useConnectionState((state) => {
    if (state !== "connected") {
      return;
    }

    return refetch();
  });

  return <p>{connection}</p>;
};
```

The effect acts a render and a commit after the change, also runs on mount, misses a state that changes and changes back before React renders, and reruns whenever `refetch` changes identity. The callback runs once per change with the latest props. A reaction for the whole application, such as logging or invalidating queries after a reconnect, subscribes once at the application entry with `realtime.connection.subscribe` (realtime-client). Source: src/hooks/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

A component that only renders `useChannelStatus("rooms:1")` shows `detached` forever. Some mounted component needs `useChannel` or `useChannelDemand` for that name. Source: docs/hooks.md#usechannelstatus.

### MEDIUM: Memoizing handlers or adding them to dependencies

`useCallback` around the handler, or a `useMemo` that rebuilds the subscription when it changes, is unnecessary: `useChannel` reads the latest handler and `parse` on each publication. Source: src/hooks/useChannel.ts.

### MEDIUM: Clearing state in an effect when the channel changes

`useEffect(() => setMessages([]), [roomId])` renders the old room's messages once more and must list every piece of state to reset. Render the component with a key instead, `<RoomMessages key={roomId} roomId={roomId} ... />`: a new room mounts a fresh instance with empty state, and the old instance releases its channel on unmount. Source: src/hooks/useChannel.ts.

### MEDIUM: Registering something that is not the client

`client: typeof createRealtimeClient` (the factory) or a misspelled interface name compiles, and every hook returns `unknown`. Register `typeof realtime` or `ReturnType<typeof createRealtimeClient>`, and keep the `REGISTRATION_APPLIED` check. Source: docs/hooks.md#type-the-client-once.

### MEDIUM: Hooks outside the provider

Every hook throws `Simulcast hooks must be used within a RealtimeProvider.` without one. Wrap components in tests too (test-realtime). Source: src/hooks/useRealtimeClient.ts.

## Completion

- One `RealtimeProvider` with `session.id` and `session.enabled` wired to authentication; no direct `connect()` calls in components.
- Every component that renders realtime data calls `useChannel` (or `useChannelEvent`) with a parser; none subscribes in its own effect.
- Devtools shows one native subscription per channel, with a consumer count matching the mounted components.
- `REGISTRATION_APPLIED` compiles, and `useNativeConnection()` has the adapter's type.
