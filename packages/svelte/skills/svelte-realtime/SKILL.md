---
name: svelte-realtime
description: "Use when adding realtime updates to a Svelte 5 or SvelteKit
  application with @priemskiyyy/simulcast-svelte: the RealtimeProvider
  component and its session prop, useChannel with a value or getter channel,
  parse and a getter enabled option, boxes read through current from
  useChannelStatus, useConnectionState, useNativeConnection and
  useNativeChannel, subscribing to status changes instead of an onChange
  callback,
  useChannelDemand, createChannelEventHooks, registering the client type,
  why a plain props string never resubscribes, and calling utilities during
  component initialisation."
metadata:
  purpose: "Teach the Svelte binding's model: the provider owns the session, utilities called during component initialisation hold their channel demand until the component is destroyed, channels follow getters, and state arrives as boxes read through current."
  type: framework
  library: "@priemskiyyy/simulcast-svelte"
  library_version: "0.4.0"
  framework: svelte
sources:
  - src/components/RealtimeProvider.svelte
  - src/utilities/useChannel.svelte.ts
  - src/utilities/useChannelStatus.svelte.ts
  - src/utilities/internal/useObservableValue.svelte.ts
  - src/utilities/useRealtimeClient.ts
  - src/types/ChannelInput.ts
  - priemskiyyy/simulcast:docs/svelte.md
  - priemskiyyy/simulcast:docs/sessions.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
  - "@priemskiyyy/simulcast#typed-events"
---

# Realtime in Svelte

This skill builds on `@priemskiyyy/simulcast#realtime-client` (the client, sessions and channel status) and `@priemskiyyy/simulcast#typed-events` (parsers and event maps). `@priemskiyyy/simulcast-svelte` is built on runes and needs Svelte 5.

## Setup

```ts
// src/lib/realtime.ts
import type { Centrifuge } from "centrifuge";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import type { RegisteredNativeConnection } from "@priemskiyyy/simulcast-svelte";

export const realtime = new RealtimeClient({
  adapter: centrifugo({ transport: "wss://example.com/connection/websocket" }),
});

declare module "@priemskiyyy/simulcast-svelte" {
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

```svelte
<!-- src/lib/Application.svelte -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { RealtimeProvider } from "@priemskiyyy/simulcast-svelte";
  import { realtime } from "$lib/realtime";

  type ApplicationProps = { accountId: string | null; children: Snippet };

  let { accountId, children }: ApplicationProps = $props();
</script>

<RealtimeProvider
  client={realtime}
  session={{ id: accountId ?? "anonymous", enabled: accountId !== null }}
>
  {@render children()}
</RealtimeProvider>
```

The provider connects in an effect, so server rendering opens nothing, and releases the session when it is destroyed. Changing `session.id` replaces the connection; `session.enabled: false` releases it; both are derived by value, so a new object with the same values does nothing. The registration types every utility; a registration that names anything but a `RealtimeClient` falls back to `unknown`, which `REGISTRATION_APPLIED`, naming the adapter's native client, turns into a compile error.

## Core Patterns

### Subscribe with a getter channel

```ts
// src/lib/roomMessages.svelte.ts
import { useChannel } from "@priemskiyyy/simulcast-svelte";

const parseMessage = (data: unknown) => {
  if (
    typeof data !== "object" ||
    data === null ||
    !("text" in data) ||
    typeof data.text !== "string"
  ) {
    throw new Error("Expected a message with text");
  }

  return { text: data.text };
};

export const useRoomMessages = (
  roomId: () => string,
  isOpen: () => boolean,
) => {
  const messages = $state<string[]>([]);

  useChannel(
    () => `rooms:${roomId()}`,
    (message) => {
      messages.push(message.text);
    },
    { parse: parseMessage, enabled: isOpen },
  );

  return {
    get current() {
      return messages;
    },
  };
};
```

```svelte
<!-- src/lib/RoomView.svelte -->
<script lang="ts">
  import { useRoomMessages } from "$lib/roomMessages.svelte";

  type RoomViewProps = { roomId: string; isOpen: boolean };

  let { roomId, isOpen }: RoomViewProps = $props();

  const messages = useRoomMessages(
    () => roomId,
    () => isOpen,
  );
</script>

<p>{messages.current.length} messages</p>
```

Call utilities while the component initialises, in its `<script>` or in a helper it calls there; a helper that uses runes lives in a `.svelte.ts` file. A getter channel resubscribes when its value changes, and only then; a plain string is fixed for the component's lifetime. `enabled` takes a boolean or a getter. The handler is a plain function; it reads props and state when it runs, so it needs no wrapping. The subscription is released when the component is destroyed. Several components on one channel share one native subscription.

### Subscribe to status changes instead of reading `.current` in `$effect`

```ts
// src/lib/refetchAfterGap.svelte.ts
import { useRealtimeClient } from "@priemskiyyy/simulcast-svelte";

export const useRefetchAfterGap = (
  channel: () => string,
  refetch: () => Promise<unknown>,
) => {
  const client = useRealtimeClient();

  $effect(() => {
    const status = client.current.channel(channel()).status;

    return status.subscribe(() => {
      const { state, recovered } = status.get();

      if (state !== "subscribed" || recovered) {
        return;
      }

      refetch().catch(reportError);
    });
  });
};
```

`useChannelStatus`, `useConnectionState`, `useNativeConnection` and `useNativeChannel` return boxes for rendering: read `.current` in templates and `$derived`, the same shape as `MediaQuery` from `svelte/reactivity`. To act on a change, subscribe to the observable itself, as above: the `$effect` tracks only the client and the channel name, returns the unsubscribe as its teardown and never runs during server rendering. The listener runs on every change and never with the current value, so it does not fire on mount. None of these subscribes a channel, so pair `useRefetchAfterGap` with `useChannel` or `useChannelDemand` for the same name.

### Typed events, native objects and devtools

| Need                                         | Utility                                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, `null` while no session is active                              |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, a box                                                            |

Code generation targets Svelte with `"runtime": "@priemskiyyy/simulcast-svelte"` (generate-event-hooks). The devtools attachment, `createDevtools` from `@priemskiyyy/simulcast-devtools/svelte`, uses `{@attach}` and needs Svelte 5.29 or later (realtime-devtools).

## Common Mistakes

### HIGH: Passing a props value instead of a getter

Wrong:

```ts
import { useChannel } from "@priemskiyyy/simulcast-svelte";

export const useRoomFeed = (roomId: string, onText: (text: string) => void) => {
  useChannel(`rooms:${roomId}`, (message: { text: string }) =>
    onText(message.text),
  );
};
```

The string is built once, so the first room's subscription stays when `roomId` changes. The same happens with a props value written straight into a component's script. Pass `` () => `rooms:${roomId}` ``. Source: src/utilities/useChannel.svelte.ts.

### HIGH: Calling utilities after initialisation

The provider is found through `getContext`, which Svelte only allows while a component initialises. Calling a utility in `onMount`, an event handler, after an `await` or in a module fails; for code outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/utilities/useRealtimeClient.ts.

### HIGH: Destructuring `.current` once

`const { state } = status.current` at the top of a script captures one value. Read `status.current` in the template or `$derived`. Source: src/utilities/internal/useObservableValue.svelte.ts.

### MEDIUM: Acting on `status.current` in `$effect`

An effect that reads `status.current` and refetches runs once on mount with the current value and reacts a tick after the change. Subscribe to `client.current.channel(name).status` inside `$effect`, as in "Subscribe to status changes instead of reading `.current` in `$effect`". Source: docs/svelte.md#utilities.

### HIGH: Expecting `useChannelStatus` to subscribe

A component that only shows `useChannelStatus("rooms:1").current` sees `detached`. Add `useChannel` or `useChannelDemand` for that name. Source: docs/svelte.md#utilities.

### MEDIUM: Using utilities in the component that renders the provider

`setContext` only reaches the provider's children, so a utility in the same component that renders `<RealtimeProvider>` throws `Simulcast utilities must be used within a RealtimeProvider.` Move realtime code into a child component. Source: src/components/RealtimeProvider.svelte.

## Completion

- One `RealtimeProvider` near the root with `session.id` and `session.enabled` wired to authentication.
- Every channel argument that depends on props or state is a getter; switching rooms moves the subscription (devtools shows the old channel released).
- Status and native boxes are read through `.current` in templates and `$derived`; reactions subscribe to the status observable.
- `REGISTRATION_APPLIED` compiles.
