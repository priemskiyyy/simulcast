---
name: vue-realtime
description: "Use when adding realtime updates to a Vue 3.5+ or Nuxt
  application with @priemskiyyy/simulcast-vue: the RealtimeProvider component
  and its session prop, useChannel with a ref or getter channel, parse and a
  reactive enabled option, readonly shallow refs from useChannelStatus,
  useConnectionState, useNativeConnection and useNativeChannel, subscribing to
  status changes instead of an onChange callback, useChannelDemand, createChannelEventHooks,
  registering the client type, why a plain props string never resubscribes,
  and why composables must run in a component's setup."
metadata:
  purpose: "Teach the Vue binding's model: the provider owns the session, composables called in setup own their channel demand until unmount, channels follow refs or getters, and state arrives as readonly refs to watch."
  type: framework
  library: "@priemskiyyy/simulcast-vue"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client` (the client, sessions and channel status) and `@priemskiyyy/simulcast#typed-events` (parsers and event maps). `@priemskiyyy/simulcast-vue` needs Vue 3.5 or later.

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

The provider connects after it mounts, so server rendering (Nuxt included) opens nothing, and releases the session on unmount. Changing `session.id` replaces the connection; `session.enabled: false` releases it; a new object with the same values does nothing. The registration types every composable; a registration that names anything but a `RealtimeClient` falls back to `unknown`, which `REGISTRATION_APPLIED`, naming the adapter's native client, turns into a compile error.

## Core Patterns

### Put channel logic in a composable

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

`useChannel` subscribes once the component mounts and releases on unmount. A ref or getter channel resubscribes when its value changes; a plain string is fixed for the component's lifetime. `enabled` takes a boolean, ref or getter. The handler is a plain function captured in setup; it reads refs and props when it runs, so it needs no wrapping. Several components on one channel share one native subscription.

### Subscribe to status changes instead of watching the ref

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

`useChannelStatus`, `useConnectionState`, `useNativeConnection` and `useNativeChannel` return readonly shallow refs for rendering: read `status.value.state` in script and `status.state` in templates. They start from the current value during setup and follow changes after mount. To act on a change, subscribe to the observable itself, as above: `watchPostEffect` tracks only the client and the channel name, resubscribes when the name changes, unsubscribes on unmount and never runs during server rendering. The listener runs on every change and never with the current value. None of these subscribes a channel, so pair `useRefetchAfterGap` with a `useChannel` or `useChannelDemand` for the same name.

### Typed events and native objects

| Need                                         | Composable                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, `null` while no session is active                              |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`, a readonly ref                                                   |

Code generation targets Vue with `"runtime": "@priemskiyyy/simulcast-vue"` (generate-event-hooks).

## Common Mistakes

### HIGH: Passing a props value instead of a getter

Wrong:

```ts
import { useChannel } from "@priemskiyyy/simulcast-vue";

export const useRoomFeed = (
  props: { roomId: string },
  onText: (text: string) => void,
) => {
  useChannel(`rooms:${props.roomId}`, (message: { text: string }) =>
    onText(message.text),
  );
};
```

The template string is evaluated once in setup, so navigating to another room keeps the first room's subscription. Pass `` () => `rooms:${props.roomId}` `` or a ref. The same applies to destructured props in Vue 3.5: wrap them in a getter. Source: src/composables/useChannel.ts.

### HIGH: Calling composables outside a component's setup

The provider is found through `inject`, so a composable called in a Pinia store, a router guard, an event handler or plain module code throws `Simulcast composables must be used within a RealtimeProvider.` For code outside components, use `realtime.channel(name).subscribe` and keep its cleanup (realtime-client). Source: src/composables/useRealtimeClient.ts.

### HIGH: Unwrapping a ref once

`const { state } = useChannelStatus(channel).value` captures one snapshot and never updates. Keep the ref and read `.value` where you render it, or use `computed`. Source: src/composables/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

A component that only shows `useChannelStatus("rooms:1")` sees `detached`: observing creates no demand. Some mounted component needs `useChannel` or `useChannelDemand` for that name. Source: docs/vue.md#composables.

### MEDIUM: Using composables in the component that renders the provider

`provide` only reaches descendants, so a composable in the same `<script setup>` that renders `<RealtimeProvider>` finds no provider and throws. Move realtime code into a child component. Source: src/components/RealtimeProvider.ts.

### MEDIUM: Looking for `onChange`

The Vue composables take no `onChange` argument, unlike React's, and `watch` on the returned ref is not a substitute: it reacts a tick after the change and sees only the last value of a tick. Subscribe to `client.value.channel(name).status` in `watchPostEffect`, as in "Subscribe to status changes instead of watching the ref". Source: docs/vue.md#composables.

## Completion

- One `RealtimeProvider` near the root with `session.id` and `session.enabled` wired to authentication.
- Every channel argument that depends on props or state is a getter or ref; switching rooms moves the subscription (devtools shows the old channel released).
- Status and native refs are read through `.value` or the template, never unwrapped once; reactions subscribe to the status observable instead of watching the ref.
- `REGISTRATION_APPLIED` compiles.
