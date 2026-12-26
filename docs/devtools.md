---
description: "Install the Simulcast browser inspector to view connection state, channel listeners, subscription errors, and publication history, on its own or as a TanStack Devtools plugin."
---

# Devtools

`@priemskiyyy/simulcast-devtools` shows connection state, channel registrations, and an event
timeline for whichever adapter the provider uses. The inspector is
framework-independent and renders inside a shadow root, so it looks and behaves
the same in React, Vue, Solid, Svelte, or plain TypeScript.

```sh
pnpm add -D @priemskiyyy/simulcast-devtools
```

![Simulcast devtools showing an active connection, shared channel listener counts, and the publication timeline.](/images/devtools.png)

The Svelte wrapper uses attachments and requires Svelte `>=5.29 <6`. The core
`@priemskiyyy/simulcast-svelte` binding supports Svelte `>=5 <6`.

## Mount it

Each binding has a wrapper that reads the client from the nearest
`RealtimeProvider` and mounts the inspector after hydration. Use your bundler's
development flag; the examples use Vite.

::: code-group

```tsx [React]
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";

<RealtimeProvider client={realtime}>
  <App />
  {import.meta.env.DEV ? <SimulcastDevtools /> : null}
</RealtimeProvider>;
```

```vue [Vue]
<script setup lang="ts">
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/vue";

const isDevelopment = import.meta.env.DEV;
</script>

<template>
  <RealtimeProvider :client="realtime">
    <App />
    <SimulcastDevtools v-if="isDevelopment" />
  </RealtimeProvider>
</template>
```

```tsx [Solid]
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/solid";
import { RealtimeProvider } from "@priemskiyyy/simulcast-solid";

<RealtimeProvider client={realtime}>
  <App />
  {import.meta.env.DEV ? <SimulcastDevtools /> : null}
</RealtimeProvider>;
```

```svelte [Svelte: Inspector.svelte]
<script lang="ts">
  import { createDevtools } from "@priemskiyyy/simulcast-devtools/svelte";

  const devtools = createDevtools();
</script>

<div {@attach devtools}></div>
```

```ts [Anywhere]
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools";

const devtools = new SimulcastDevtools({ client: realtime });
devtools.mount(document.body.appendChild(document.createElement("div")));
```

:::

For Svelte, render the `Inspector` child beneath `RealtimeProvider`. Context must
exist when `createDevtools()` runs during component initialization:

```svelte
<script lang="ts">
  import { RealtimeProvider } from "@priemskiyyy/simulcast-svelte";
  import Inspector from "./Inspector.svelte";
  import App from "./App.svelte";
  import { realtime } from "./realtime";
</script>

<RealtimeProvider client={realtime}>
  <App />
  {#if import.meta.env.DEV}
    <Inspector />
  {/if}
</RealtimeProvider>
```

Every wrapper accepts `initialIsOpen` and `maxEvents`. The core class adds
`setClient(client)` for applications that replace their client, and `unmount()`.
Mounting a second time throws; recorded events survive an unmount and reappear
on the next mount.

## TanStack Devtools

If the application already uses [TanStack Devtools](https://tanstack.com/devtools),
add Simulcast as a plugin instead of mounting a second panel. The plugin renders
the inspector in a TanStack pane and follows the shell's light or dark theme.
The shell usually renders outside `RealtimeProvider`, so the plugin takes the
client and `maxEvents` directly.

::: code-group

```tsx [React]
import { TanStackDevtools } from "@tanstack/react-devtools";
import { simulcastDevtoolsPlugin } from "@priemskiyyy/simulcast-devtools/react";

<TanStackDevtools plugins={[simulcastDevtoolsPlugin({ client: realtime })]} />;
```

```ts [Anywhere]
import { TanStackDevtoolsCore } from "@tanstack/devtools";
import { simulcastDevtoolsPlugin } from "@priemskiyyy/simulcast-devtools";

new TanStackDevtoolsCore({
  plugins: [simulcastDevtoolsPlugin({ client: realtime })],
}).mount(document.body);
```

:::

In Vue, Solid, Svelte, or plain TypeScript, pass the plugin from the package
root to `TanStackDevtoolsCore`. Spread the plugin and add `defaultOpen: true` to
open the Simulcast tab first. Closing the tab unmounts the inspector and stops
recording; the events recorded before reappear when the tab opens again.

To place the inspector in a page of your own, use `SimulcastDevtoolsPanel`. It
fills its container, has no launcher, close button, docking, or resizing, and
records like the floating panel. `mount(container, { theme })` takes an
optional `theme` of `"light"` or `"dark"` and follows the system colour scheme
without one. Calling it again on the same container restyles the panel in
place; another container moves it there. The class also has `setClient`,
`setMaxEvents`, and `unmount()`. React gets a `SimulcastDevtoolsPanel` component
that reads the client from `RealtimeProvider` and takes `theme` and `maxEvents`.

## Inspect channels

The sidebar lists channels with registered listeners, including detached
channels that only have status observers, with each channel's state, listener
counts, and last error. Publication listeners create subscription demand; status
observers watch it.

Selecting a channel filters the timeline to that channel plus connection events,
since a disconnect usually explains a stuck subscription. Opening devtools never
subscribes to a channel or keeps one alive.

## Read the timeline

Rows are newest first and show the local time, the event type, the channel, and
a summary: the reported state, the error message, the provider event name, or a
payload preview once capture is on. Hovering a timestamp shows the UTC value.

Rows are coloured by kind: errors red, publications green, adapter state changes
cyan, and the runtime's own session and channel lifecycle muted. The chips above
the rows filter by one kind and show live counts. Expanding a row shows the full
context with a copy button. When the panel is collapsed, the launcher turns red
if an error arrives.

## Record events

The timeline records while devtools is mounted, even when collapsed. Pausing or
clearing affects only the inspector. Payload capture is off initially, and the
payload is hidden wherever the provider hands it over; enabling it records `data`
for subsequent events with property names such as `token`,
`authorization`, and `password` redacted. Contexts are copied into bounded text
at capture time, so history retains no SDK objects. `maxEvents` is clamped to
1–1000.

Under `StrictMode`, React mounts the provider twice in development, so the first
milliseconds show a session start, end, and start again.

## Arrange the panel

The panel docks to the bottom edge by default. The dock button in the header
moves it to the right edge, where it becomes a column. Drag the free edge to
resize it, or focus the edge and use the arrow keys. Escape closes the panel and
returns focus to the launcher. The open state, dock position, and size are
stored in `localStorage` under `@priemskiyyy/simulcast-devtools`, so a reload restores them;
`initialIsOpen` only applies on the first visit.

## Custom integrations

The panel is built on `client.diagnostics`: cached `get()` snapshots,
`subscribe()` change notifications, and `events.subscribe()` for adapter and
runtime events. See [Client](client.md#diagnostics).

## Diagnose a missing message

1. Check the channel has publication listeners. Status observers alone do not subscribe.
2. Check its state. A connected session can still contain a rejected or retrying channel.
3. Select the channel and inspect its latest error or state change.
4. Enable payload capture, publish again, and expand the new publication.
5. If the publication arrived but the UI did not change, inspect the parser and handler.

Capture is not retroactive. Redaction matches known property names and does not
guarantee removal of every sensitive value; inspect copied context before sharing it.
