---
name: vue-realtime
description: "Use when adding realtime updates to a Vue 3.5+ or Nuxt
  application with @priemskiyyy/simulcast-vue: mounting RealtimeProvider,
  reconnecting on sign-in or account switch, subscribing to a channel that
  follows props, writing realtime composables, showing connection and channel
  status, refetching when a status changes, reaching the native client, and
  typing every composable through Register. Not for code outside components,
  such as Pinia stores (realtime-client)."
metadata:
  purpose: "Teach the Vue binding's model: the provider owns the session, composables called in setup own their channel demand until unmount, channels follow refs or getters, and state arrives as readonly refs to watch."
  type: framework
  library: "@priemskiyyy/simulcast-vue"
  library_version: "0.4.1"
  framework: vue
sources:
  - src/components/RealtimeProvider.ts
  - src/composables/useChannel.ts
  - src/composables/useChannelStatus.ts
  - src/composables/internal/useObservableValue.ts
  - src/composables/useRealtimeClient.ts
  - src/types/ChannelInput.ts
  - priemskiyyy/simulcast:docs/vue.md
  - priemskiyyy/simulcast:docs/sessions.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
  - "@priemskiyyy/simulcast#typed-events"
---

# Realtime in Vue

This skill builds on `@priemskiyyy/simulcast#realtime-client`, which covers the client, sessions and channel status, and on `@priemskiyyy/simulcast#typed-events`, which covers parsers and event maps. `@priemskiyyy/simulcast-vue` needs Vue 3.5 or later.

## Rules

- Mount one `RealtimeProvider` near the root and wire its `session` to authentication (Setup).
- Call composables only in the `setup` of a component below the provider (Common Mistakes).
- Pass a channel that depends on props or state as a getter or a ref ("Put channel logic in a composable").
- Keep returned refs whole and read `.value` where you render ("Subscribe to status changes instead of watching the ref").
- React to a status change by subscribing to the status observable, not by watching the ref ("Subscribe to status changes instead of watching the ref").
- Pair status and native composables with `useChannel` or `useChannelDemand` (Common Mistakes).

## Setup

```ts
// src/realtime.ts
import type { Centrifuge } from "centrifuge";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import type { RegisteredNativeConnection } from "@priemskiyyy/simulcast-vue";

export const realtime = new RealtimeClient({
  adapter: centrifugo({ transport: "wss://example.com/connection/websocket" }),
});

declare module "@priemskiyyy/simulcast-vue" {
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

```vue
<!-- src/Application.vue -->
<script setup lang="ts">
import { RealtimeProvider } from "@priemskiyyy/simulcast-vue";
import { realtime } from "src/realtime";
import RoomView from "src/RoomView.vue";

type ApplicationProps = { accountId: string | null; roomId: string };

const props = defineProps<ApplicationProps>();
</script>

<template>
  <RealtimeProvider
    :client="realtime"
    :session="{
      id: props.accountId ?? 'anonymous',
      enabled: props.accountId !== null,
    }"
  >
    <RoomView :room-id="props.roomId" :is-open="true" />
  </RealtimeProvider>
</template>
```

- The provider connects after it mounts, so server rendering, Nuxt included, opens nothing. It releases the session on unmount.
- Changing `session.id` replaces the connection, and `session.enabled: false` releases it. A new object with the same values does nothing.
- The registration types every composable. A registration that names anything but a `RealtimeClient` falls back to `unknown`. `REGISTRATION_APPLIED` names the adapter's native client and turns that into a compile error.

## Core Patterns

### Put channel logic in a composable

Use this for every component that renders publications.

```ts
// src/composables/useRoomMessages.ts
import { shallowRef, toValue } from "vue";
import type { MaybeRefOrGetter } from "vue";
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-vue";

const MessageSchema = z.object({ id: z.string(), text: z.string() });

export const useRoomMessages = (
  roomId: MaybeRefOrGetter<string>,
  isOpen: MaybeRefOrGetter<boolean>,
) => {
  const messages = shallowRef<string[]>([]);

  useChannel(
    () => `rooms:${toValue(roomId)}`,
    (message) => {
      messages.value = [...messages.value, message.text];
    },
    { parse: MessageSchema.parse, enabled: isOpen },
  );

  return messages;
};
```

```vue
<!-- src/RoomView.vue -->
<script setup lang="ts">
import { useRoomMessages } from "src/composables/useRoomMessages";

type RoomViewProps = { roomId: string; isOpen: boolean };

const props = defineProps<RoomViewProps>();
const messages = useRoomMessages(
  () => props.roomId,
  () => props.isOpen,
);
</script>

<template>
  <p>{{ messages.length }} messages</p>
</template>
```

- `useChannel` subscribes once the component mounts and releases on unmount.
- A ref or getter channel resubscribes when its value changes; a plain string is fixed for the component's lifetime. `enabled` takes a boolean, a ref or a getter.
- The handler is a plain function captured in setup. It reads refs and props when it runs, so it needs no wrapping.
- Several components on one channel share one native subscription.

### Subscribe to status changes instead of watching the ref

Use this to refetch, log or notify when a channel's status changes.

```ts
// src/composables/useRefetchAfterGap.ts
import { toValue, watchPostEffect } from "vue";
import type { MaybeRefOrGetter } from "vue";
import { useRealtimeClient } from "@priemskiyyy/simulcast-vue";

export const useRefetchAfterGap = (
  channel: MaybeRefOrGetter<string>,
  refetch: () => Promise<unknown>,
) => {
  const client = useRealtimeClient();

  watchPostEffect((onCleanup) => {
    const status = client.value.channel(toValue(channel)).status;

    onCleanup(
      status.subscribe(() => {
        const { state, recovered } = status.get();

        if (state !== "subscribed" || recovered) {
          return;
        }

        refetch().catch(reportError);
      }),
    );
  });
};
```

These composables return readonly shallow refs for rendering:

| Composable            | Follows                              |
| --------------------- | ------------------------------------ |
| `useChannelStatus`    | the channel's status                 |
| `useConnectionState`  | the connection state                 |
| `useNativeConnection` | the native client of the session     |
| `useNativeChannel`    | the native subscription of a channel |

Read `status.value.state` in script and `status.state` in templates. The refs start from the current value during setup and follow changes after mount.

- To act on a change, subscribe to the observable itself, as above. `watchPostEffect` tracks only the client and the channel name, resubscribes when the name changes, unsubscribes on unmount and never runs during server rendering.
- The listener runs on every change, and never with the current value.
- None of these composables subscribes a channel, so pair `useRefetchAfterGap` with a `useChannel` or `useChannelDemand` for the same name.

### Pick the composable for typed events and native objects

Use this table when a component needs more than one channel's publications.

| Need                                         | Composable                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, which is `null` while no session is active                     |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, a readonly ref                                                   |

Code generation targets Vue with `"runtime": "@priemskiyyy/simulcast-vue"` (generate-event-hooks).

## Common Mistakes

### HIGH: Passing a props value instead of a getter

Wrong:

```ts
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-vue";

const MessageSchema = z.object({ text: z.string() });

export const useRoomFeed = (
  props: { roomId: string },
  onText: (text: string) => void,
) => {
  useChannel(`rooms:${props.roomId}`, (message) => onText(message.text), {
    parse: MessageSchema.parse,
  });
};
```

Correct:

```ts
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-vue";

const MessageSchema = z.object({ text: z.string() });

export const useRoomFeed = (
  props: { roomId: string },
  onText: (text: string) => void,
) => {
  useChannel(
    () => `rooms:${props.roomId}`,
    (message) => onText(message.text),
    { parse: MessageSchema.parse },
  );
};
```

The template string is evaluated once in setup, so navigating to another room keeps the first room's subscription. Pass a getter or a ref. The same applies to destructured props in Vue 3.5: wrap them in a getter. Source: src/composables/useChannel.ts.

### HIGH: Calling composables outside a component's setup

Wrong:

```ts
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-vue";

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

The provider is found through `inject`. A composable called in a Pinia store, a router guard, an event handler or plain module code throws `Simulcast composables must be used within a RealtimeProvider.` Outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/composables/useRealtimeClient.ts.

### HIGH: Unwrapping a ref once

Wrong:

```ts
import { useChannelDemand, useChannelStatus } from "@priemskiyyy/simulcast-vue";

export const useRoomState = () => {
  const { state } = useChannelStatus("rooms:1").value;

  useChannelDemand("rooms:1");

  return state;
};
```

Correct:

```ts
import { computed } from "vue";
import { useChannelDemand, useChannelStatus } from "@priemskiyyy/simulcast-vue";

export const useRoomState = () => {
  const status = useChannelStatus("rooms:1");

  useChannelDemand("rooms:1");

  return computed(() => status.value.state);
};
```

Destructuring `.value` captures one snapshot that never updates. Keep the ref and read `.value` where you render it, or use `computed`. Source: src/composables/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

Wrong:

```ts
import { useChannelStatus } from "@priemskiyyy/simulcast-vue";

export const useRoomStatus = () => useChannelStatus("rooms:1");
```

Correct:

```ts
import { useChannelDemand, useChannelStatus } from "@priemskiyyy/simulcast-vue";

export const useRoomStatus = () => {
  useChannelDemand("rooms:1");

  return useChannelStatus("rooms:1");
};
```

A component that only shows `useChannelStatus("rooms:1")` sees `detached`, because observing creates no demand. Some mounted component needs `useChannel` or `useChannelDemand` for that name. Source: docs/vue.md#composables.

### MEDIUM: Using composables in the component that renders the provider

`provide` only reaches descendants. A composable in the same `<script setup>` that renders `<RealtimeProvider>` finds no provider and throws. Move realtime code into a child component. Source: src/components/RealtimeProvider.ts.

### MEDIUM: Looking for `onChange`

The Vue composables take no `onChange` argument, unlike React's. `watch` on the returned ref is not a substitute: it reacts a tick after the change and sees only the last value of a tick. Subscribe to `client.value.channel(name).status` in `watchPostEffect`, as in "Subscribe to status changes instead of watching the ref". Source: docs/vue.md#composables.

## Completion

- Check the root component. One `RealtimeProvider` should get `session.id` and `session.enabled` from authentication. If the account switch keeps the old connection, pass the account id as `session.id`.
- Switch rooms with devtools open. The old channel should be released and the new one subscribed. If the old one stays, pass the channel as a getter or a ref.
- Search for `.value` destructuring and `watch(` on status or native refs. Refs should be read through `.value` or the template, and reactions should subscribe to the status observable. If you find either, keep the ref, or move the reaction into `watchPostEffect`.
- Run `vue-tsc`. `REGISTRATION_APPLIED` should compile. If it fails, register `typeof realtime`.
