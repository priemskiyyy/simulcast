---
name: svelte-realtime
description: "Use when adding realtime updates to a Svelte 5 or SvelteKit
  application with @priemskiyyy/simulcast-svelte: mounting RealtimeProvider,
  reconnecting on sign-in or account switch, subscribing to a channel that
  follows props, showing connection and channel status, refetching when a
  status changes, reaching the native client, typing every utility through
  Register, and calling utilities during component initialisation. Not for
  code outside components, such as stores (realtime-client)."
metadata:
  purpose: "Teach the Svelte binding's model: the provider owns the session, utilities called during component initialisation hold their channel demand until the component is destroyed, channels follow getters, and state arrives as boxes read through current."
  type: framework
  library: "@priemskiyyy/simulcast-svelte"
  library_version: "0.4.1"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client`, which covers the client, sessions and channel status, and on `@priemskiyyy/simulcast#typed-events`, which covers parsers and event maps. `@priemskiyyy/simulcast-svelte` is built on runes and needs Svelte 5.

## Rules

- Mount one `RealtimeProvider` near the root and wire its `session` to authentication (Setup).
- Call utilities while a component below the provider initialises, never in `onMount`, a handler or after an `await` ("Subscribe with a getter channel").
- Pass a channel that depends on props or state as a getter ("Subscribe with a getter channel").
- Read boxes through `.current` in templates and `$derived` ("Subscribe to status changes instead of reading the box").
- React to a status change by subscribing to the status observable in `$effect`, not by reading `.current` there ("Subscribe to status changes instead of reading the box").
- Pair status and native utilities with `useChannel` or `useChannelDemand` (Common Mistakes).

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

- The provider connects in an effect, so server rendering opens nothing. It releases the session when it is destroyed.
- Changing `session.id` replaces the connection, and `session.enabled: false` releases it. Both are derived by value, so a new object with the same values does nothing.
- The registration types every utility. A registration that names anything but a `RealtimeClient` falls back to `unknown`. `REGISTRATION_APPLIED` names the adapter's native client and turns that into a compile error.

## Core Patterns

### Subscribe with a getter channel

Use this for every component that renders publications.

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

- Call utilities while the component initialises, in its `<script>` or in a helper it calls there. A helper that uses runes lives in a `.svelte.ts` file.
- A getter channel resubscribes when its value changes, and only then; a plain string is fixed for the component's lifetime. `enabled` takes a boolean or a getter.
- The handler is a plain function that reads props and state when it runs, so it needs no wrapping.
- The subscription is released when the component is destroyed. Several components on one channel share one native subscription.

### Subscribe to status changes instead of reading the box

Use this to refetch, log or notify when a channel's status changes.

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

These utilities return boxes for rendering:

| Utility               | Follows                              |
| --------------------- | ------------------------------------ |
| `useChannelStatus`    | the channel's status                 |
| `useConnectionState`  | the connection state                 |
| `useNativeConnection` | the native client of the session     |
| `useNativeChannel`    | the native subscription of a channel |

Read `.current` in templates and `$derived`. The boxes have the same shape as `MediaQuery` from `svelte/reactivity`.

- To act on a change, subscribe to the observable itself, as above. The `$effect` tracks only the client and the channel name, returns the unsubscribe as its teardown and never runs during server rendering.
- The listener runs on every change and never with the current value, so it does not fire on mount.
- None of these utilities subscribes a channel, so pair `useRefetchAfterGap` with `useChannel` or `useChannelDemand` for the same name.

### Pick the utility for typed events, native objects and devtools

Use this table when a component needs more than one channel's publications.

| Need                                         | Utility                                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, which is `null` while no session is active                     |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, a box                                                            |

- Code generation targets Svelte with `"runtime": "@priemskiyyy/simulcast-svelte"` (generate-event-hooks).
- The devtools attachment, `createDevtools` from `@priemskiyyy/simulcast-devtools/svelte`, uses `{@attach}` and needs Svelte 5.29 or later (realtime-devtools).

## Common Mistakes

### HIGH: Passing a props value instead of a getter

Wrong:

```ts
import { useChannel } from "@priemskiyyy/simulcast-svelte";

export const useRoomFeed = (roomId: string, onPublication: () => void) => {
  useChannel(`rooms:${roomId}`, () => onPublication());
};
```

Correct:

```ts
import { useChannel } from "@priemskiyyy/simulcast-svelte";

export const useRoomFeed = (
  roomId: () => string,
  onPublication: () => void,
) => {
  useChannel(
    () => `rooms:${roomId()}`,
    () => onPublication(),
  );
};
```

The string is built once, so the first room's subscription stays when `roomId` changes. The same happens with a props value written straight into a component's script. Pass a getter such as `` () => `rooms:${roomId}` ``. Source: src/utilities/useChannel.svelte.ts.

### HIGH: Calling utilities after initialisation

Wrong:

```ts
import { onMount } from "svelte";
import { useChannel } from "@priemskiyyy/simulcast-svelte";

export const useRoomFeed = (onPublication: () => void) => {
  onMount(() => {
    useChannel("rooms:1", () => onPublication());
  });
};
```

Correct:

```ts
import { useChannel } from "@priemskiyyy/simulcast-svelte";

export const useRoomFeed = (onPublication: () => void) => {
  useChannel("rooms:1", () => onPublication());
};
```

The provider is found through `getContext`, which Svelte only allows while a component initialises. Calling a utility in `onMount`, an event handler, after an `await` or in a module fails. For code outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/utilities/useRealtimeClient.ts.

### HIGH: Destructuring `.current` once

Wrong:

```svelte
<!-- src/lib/RoomState.svelte -->
<script lang="ts">
  import {
    useChannelDemand,
    useChannelStatus,
  } from "@priemskiyyy/simulcast-svelte";

  const { state } = useChannelStatus("rooms:1").current;

  useChannelDemand("rooms:1");
</script>

<p>{state}</p>
```

Correct:

```svelte
<!-- src/lib/RoomState.svelte -->
<script lang="ts">
  import {
    useChannelDemand,
    useChannelStatus,
  } from "@priemskiyyy/simulcast-svelte";

  const status = useChannelStatus("rooms:1");

  useChannelDemand("rooms:1");
</script>

<p>{status.current.state}</p>
```

Destructuring `status.current` at the top of a script captures one value. Read `status.current` in the template or `$derived`. Source: src/utilities/internal/useObservableValue.svelte.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

Wrong:

```ts
import { useChannelStatus } from "@priemskiyyy/simulcast-svelte";

export const useRoomStatus = () => useChannelStatus("rooms:1");
```

Correct:

```ts
import {
  useChannelDemand,
  useChannelStatus,
} from "@priemskiyyy/simulcast-svelte";

export const useRoomStatus = () => {
  useChannelDemand("rooms:1");

  return useChannelStatus("rooms:1");
};
```

A component that only shows `useChannelStatus("rooms:1").current` sees `detached`. Add `useChannel` or `useChannelDemand` for that name. Source: docs/svelte.md#utilities.

### MEDIUM: Acting on `status.current` in `$effect`

An effect that reads `status.current` and refetches runs once on mount with the current value, and reacts a tick after the change. Subscribe to the channel's status observable inside `$effect` instead, as in "Subscribe to status changes instead of reading the box". Source: docs/svelte.md#utilities.

### MEDIUM: Using utilities in the component that renders the provider

`setContext` only reaches the provider's children. A utility in the same component that renders `<RealtimeProvider>` throws `Simulcast utilities must be used within a RealtimeProvider.` Move realtime code into a child component. Source: src/components/RealtimeProvider.svelte.

## Completion

- Check the root component. One `RealtimeProvider` should get `session.id` and `session.enabled` from authentication. If the account switch keeps the old connection, pass the account id as `session.id`.
- Switch rooms with devtools open. The old channel should be released and the new one subscribed. If the old one stays, pass the channel as a getter.
- Search for `.current` destructuring and for `$effect` blocks that read a status box. Boxes should be read in templates and `$derived`, and reactions should subscribe to the status observable. If you find either, read the box where it renders, or move the reaction to a status subscription.
- Run `svelte-check`. `REGISTRATION_APPLIED` should compile. If it fails, register `typeof realtime`.
