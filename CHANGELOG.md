# Changelog

## @priemskiyyy/simulcast 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-react 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-vue 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-solid 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-svelte 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-mqtt 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-phoenix 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-pusher 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-centrifugo 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-supabase 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-ably 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-socketio 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-websocket 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-partykit 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-devtools 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-codegen 0.4.6 - 2026-12-31

- An npm install of it with TypeScript brings 6 packages instead of 39. The command line reads its arguments with Node now, so `@effect/cli` and `@effect/platform-node` are gone, and with them `toml`, which `npm audit` reported as high. The generator never read a TOML file.
- `generate`, `check`, `watch`, `--config`, `--help` and `--version` work as before. `--config` counts before the command too: until now, `simulcast-codegen --config other.json check` read `realtime.config.json`.
- The flags that `@effect/cli` added by itself, `--wizard`, `--completions` and `--log-level`, are gone. No page here ever named them.

## @priemskiyyy/simulcast-broadcast-channel 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-sse 0.4.6 - 2026-12-31

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-react 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-vue 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-solid 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-svelte 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-mqtt 0.4.5 - 2026-12-30

- With MQTT 5, channels that overlap hear a message once. A broker may send a copy for each filter that matches, and Mosquitto and EMQX do, so `rooms/+` and `rooms/#` both heard it twice. Each filter has an identifier now, unless the broker knows none. MQTT 3.1.1 cannot tell the copies apart, and the README says so.
- A shared subscription, `$share/<group>/<filter>`, hears its messages. It said `subscribed` and stayed silent.
- Every refusal of MQTT 5 is one, also with mqtt.js 5.7.0 and older. Such a channel said `subscribed`.
- The adapter ran on Mosquitto, over TCP and WebSocket, with MQTT 3.1.1 and 5.

## @priemskiyyy/simulcast-phoenix 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-pusher 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-centrifugo 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-supabase 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-ably 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-socketio 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-websocket 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-partykit 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-devtools 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-codegen 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-broadcast-channel 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-sse 0.4.5 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-react 0.4.4 - 2026-12-30

- The type files no longer begin with `"use client"`. TypeScript refused them with TS1036 in an application that sets `skipLibCheck: false`. The JavaScript keeps the directive.

## @priemskiyyy/simulcast-vue 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-solid 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-svelte 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-mqtt 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-phoenix 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-pusher 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-centrifugo 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-supabase 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-ably 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-socketio 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-websocket 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-partykit 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-devtools 0.4.4 - 2026-12-30

- The type files of `@priemskiyyy/simulcast-devtools/react` no longer begin with `"use client"`. TypeScript refused them with TS1036 in an application that sets `skipLibCheck: false`. The JavaScript keeps the directive.

## @priemskiyyy/simulcast-codegen 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-broadcast-channel 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-sse 0.4.4 - 2026-12-30

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast 0.4.3 - 2026-12-29

- A session that starts while the old one closes keeps its connection state. A subscription that was closed while it opened is never exposed, and a consumer that arrives while a channel closes gets the next subscription. The snapshot of the diagnostics drops a removed channel.
- A listener of `diagnostics.events` that ends or replaces the session stays right about it. The state that it had heard of was written afterwards, so `connection` said `connected` for ever without a session, and a channel of the next session carried an error of the last one. When the listener runs, the state is in place already.
- A channel that a `native` observer uses again while it closes keeps the status of its new subscription. It said `detached`.

## @priemskiyyy/simulcast-react 0.4.3 - 2026-12-29

- A message of the previous channel does not reach the handler of the next one.
- A message for the previous account does not either. React shows a new `session.id` or a new client first and runs the effects a moment later. A message that arrived in between was handed to the handler of the next account, and to one that had been given `enabled: false`.

## @priemskiyyy/simulcast-vue 0.4.3 - 2026-12-29

- A component that hydrates after its provider has connected starts from the values that the server rendered. It started from the live ones, which Vue reports as a hydration mismatch.
- A handler that changes the channel or stops listening does not hear the next message of the same batch. It was called with a message of the last channel when its ref said the next one already.

## @priemskiyyy/simulcast-solid 0.4.3 - 2026-12-29

- What a listener reads while a channel or a session opens is not tracked.

## @priemskiyyy/simulcast-svelte 0.4.3 - 2026-12-29

- What a listener reads while a channel or a session opens is not tracked.
- A handler that changes the channel or stops listening does not hear the next message of the same batch. It was called with a message of the last channel when its state said the next one already.

## @priemskiyyy/simulcast-mqtt 0.4.3 - 2026-12-29

- A filter that is asked for while the broker cannot be reached, or whose connection breaks before the answer, is asked for with the next connection. mqtt.js answers such a request with an error, and the channel stayed `unsubscribed` for ever.
- With `resubscribe: false` in the options of mqtt.js, the adapter asks for its filters again after a reconnect. It said `subscribed`, and nothing arrived.

## @priemskiyyy/simulcast-phoenix 0.4.3 - 2026-12-29

- A connection that the server closes with code 1000 reports `disconnected`, and its channels `unsubscribed`, because Phoenix does not come back from it. Both waited for ever.
- A connection that breaks while a join waits for its answer no longer throws a `TypeError` out of a timer ten seconds later.

## @priemskiyyy/simulcast-pusher 0.4.3 - 2026-12-29

- A refused channel is asked for again by the next consumer.
- A channel reports `unsubscribed` when Pusher has given the connection up. It stayed `subscribing`.

## @priemskiyyy/simulcast-centrifugo 0.4.3 - 2026-12-29

- A channel reports `unsubscribed` when the server has ended the connection for good. It stayed `subscribing`.

## @priemskiyyy/simulcast-supabase 0.4.3 - 2026-12-29

- A session that ends when a channel says `subscribing` stays closed. Supabase opened its socket again to subscribe, and nobody closed it.

## @priemskiyyy/simulcast-ably 0.4.3 - 2026-12-29

- A channel demanded while the connection is suspended attaches once it is back, and a refused one is asked for again. With `attachOnSubscribe: false` both wait for the application.

## @priemskiyyy/simulcast-socketio 0.4.3 - 2026-12-29

- A connection that Socket.IO has given up reports `disconnected` and `unsubscribed`.

## @priemskiyyy/simulcast-websocket 0.4.3 - 2026-12-29

- A connection that is not opened again reports `disconnected` and `unsubscribed`.
- A channel that is subscribed as soon as the connection says `connected` is asked for once. The server got the subscribe frame twice.
- A session that ends inside of `reconnectDelay` or `url` opens no other socket. One was opened after the end and never closed.
- `WebSocketLike` takes any number for `OPEN` and `readyState`, so the socket class of another runtime or a test needs no literal types.

## @priemskiyyy/simulcast-partykit 0.4.3 - 2026-12-29

- A room that PartySocket has given up reports `unsubscribed`.

## @priemskiyyy/simulcast-devtools 0.4.3 - 2026-12-29

- Payloads stay hidden while capture is off, whichever way a provider hands them over. A render of a React application does not reset the inspector, a dragged size survives a reload, and the attribute alone opens it in Vue. Errors with a text as their code show their message.

## @priemskiyyy/simulcast-codegen 0.4.3 - 2026-12-29

- Takes TypeScript 6 as well as 5.8 and later.
- Reads enum keys, files with CRLF and event maps in hidden folders. A hook may be named like its dispatcher, and a deleted configuration is noticed.

## @priemskiyyy/simulcast-broadcast-channel 0.4.3 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-sse 0.4.3 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/simulcast-codegen 0.4.2 - 2026-12-25

- Uses `@effect/cli` 0.77.2, which brings `toml` 4 instead of 3, and with it fewer known holes. The generator never reads a TOML file, and its output does not change.

## @priemskiyyy/simulcast 0.4.1 - 2026-12-14

- Ships the `realtime-client`, `typed-events`, `presence-and-native-apis`, `write-adapter`, `test-realtime` and `migrate-to-simulcast` agent skills. `npx @tanstack/intent@latest install` adds guidance to load them to an agent config file.

## @priemskiyyy/simulcast-react 0.4.1 - 2026-12-14

- Ships the `react-realtime` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-vue 0.4.1 - 2026-12-14

- Ships the `vue-realtime` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-solid 0.4.1 - 2026-12-14

- Ships the `solid-realtime` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-svelte 0.4.1 - 2026-12-14

- Ships the `svelte-realtime` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-centrifugo 0.4.1 - 2026-12-14

- Ships the `centrifugo-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-pusher 0.4.1 - 2026-12-14

- Ships the `pusher-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-websocket 0.4.1 - 2026-12-14

- Ships the `websocket-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-broadcast-channel 0.4.1 - 2026-12-14

- Ships the `broadcast-channel-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-devtools 0.4.1 - 2026-12-14

- `simulcastDevtoolsPlugin({ client, maxEvents })` from `@priemskiyyy/simulcast-devtools/react` adds the inspector to `TanStackDevtools` from `@tanstack/react-devtools`. The shell usually renders outside `RealtimeProvider`, so the plugin takes the client. The inspector renders in the plugin's pane, follows the shell's light or dark theme, and unmounts when the tab closes.
- `simulcastDevtoolsPlugin` from the package root does the same for `TanStackDevtoolsCore` in any framework.
- A plugin created again for the same client, as TanStack Devtools does on every render or configuration change, reuses that client's panel and its recorded timeline instead of mounting a second panel. A plugin for another client rendered into the same pane replaces the previous inspector.
- `SimulcastDevtoolsPanel` from `@priemskiyyy/simulcast-devtools/react` embeds the inspector for the nearest `RealtimeProvider` without the launcher, close, dock, or resize controls, filling its parent. It takes `maxEvents` and an optional `theme` of `"light"` or `"dark"`, follows the system colour scheme without one, and follows the provider's client after mount.
- `SimulcastDevtoolsPanel` from the package root mounts the same embedded inspector into an element of your own with `mount(container, { theme })`. Mounting into the same container again only applies the theme, and another container moves the panel. `unmount()` stops recording and keeps the recorded events for the next mount; `setClient` and `setMaxEvents` work as on `SimulcastDevtools`.
- New types: `SimulcastDevtoolsPanelOptions` and `DevtoolsTheme` from the package root, and `SimulcastDevtoolsPanelProps` from `@priemskiyyy/simulcast-devtools/react`.
- Ships the `realtime-devtools` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast-codegen 0.4.1 - 2026-12-14

- Declares `effect` as `^3.22.6` instead of exactly `3.22.2`. npm now installs one copy of Effect shared with `@effect/cli` and `@effect/platform-node`. With the exact pin, consumers got two copies, and the `simulcast-codegen` CLI printed "Executing an Effect versioned ... with a Runtime of version ..." warnings.
- Ships the `generate-event-hooks` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/simulcast 0.4.0 - 2026-09-17

- A channel handle exposes `native`, the adapter's subscription for that channel, or `null` while none exists. Observing it registers as a passive consumer, so it never creates demand.
- **Breaking:** `RealtimeClient` carries the adapter's subscription type as a third type argument. A mock standing in for a registered adapter now takes three type arguments.
- `createRealtimeAdapter` releases a subscription that arrives after its connection was disposed and stops forwarding its events. A provider reporting state synchronously from `subscribe` could otherwise leave a native subscription alive and still delivering publications.
- `@priemskiyyy/simulcast/testing` covers that sequence, so every adapter is held to it.

## @priemskiyyy/simulcast-react 0.4.0 - 2026-09-17

- `useNativeChannel(channel)` mirrors a channel's native subscription, typed by the registered client through the new `RegisteredNativeSubscription`.
- `useChannelDemand(channel, options?)` holds a channel's subscription open without consuming publications, for a component that watches the native subscription instead.
- The `Register` aliases infer every position of the registered client, so the runtime's new subscription type does not make them fall back to `unknown`.
- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-vue 0.4.0 - 2026-09-17

- `useNativeChannel(channel)` mirrors a channel's native subscription, typed by the registered client through the new `RegisteredNativeSubscription`.
- `useChannelDemand(channel, options?)` holds a channel's subscription open without consuming publications, for a component that watches the native subscription instead.
- The `Register` aliases infer every position of the registered client, so the runtime's new subscription type does not make them fall back to `unknown`.
- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-solid 0.4.0 - 2026-09-17

- `useNativeChannel(channel)` mirrors a channel's native subscription, typed by the registered client through the new `RegisteredNativeSubscription`.
- `useChannelDemand(channel, options?)` holds a channel's subscription open without consuming publications, for a component that watches the native subscription instead.
- The `Register` aliases infer every position of the registered client, so the runtime's new subscription type does not make them fall back to `unknown`.
- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-svelte 0.4.0 - 2026-09-17

- `useNativeChannel(channel)` mirrors a channel's native subscription, typed by the registered client through the new `RegisteredNativeSubscription`.
- `useChannelDemand(channel, options?)` holds a channel's subscription open without consuming publications, for a component that watches the native subscription instead.
- The `Register` aliases infer every position of the registered client, so the runtime's new subscription type does not make them fall back to `unknown`.
- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-centrifugo 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-pusher 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-ably 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-supabase 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-socketio 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-phoenix 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-mqtt 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-websocket 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-sse 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-partykit 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-broadcast-channel 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4.

## @priemskiyyy/simulcast-devtools 0.4.0 - 2026-09-17

- Requires `@priemskiyyy/simulcast` 0.4 and the matching 0.4 framework bindings.

## @priemskiyyy/simulcast-codegen 0.4.0 - 2026-09-17

- Published with the 0.4.0 version line. No changes to the generator or its output.

## @priemskiyyy/simulcast 0.3.0 - 2026-09-16

- **Breaking:** `ChannelStatus` carries `recovered`, telling consumers whether the provider replayed the publications missed since the last subscription. `false` is the safe default: it covers failed recovery and providers with none to offer. Diagnostics snapshots carry it per channel.
- Adapters report it with `observer.state("subscribed", { recovered })`, typed as the new `AdapterSubscriptionDetail`. Omitting the detail keeps `recovered: false`, so adapters without the concept need no change.

## @priemskiyyy/simulcast-react 0.3.0 - 2026-09-16

- `useChannelStatus` reports `recovered`, including the server-rendered snapshot.
- Requires `@priemskiyyy/simulcast` 0.3.

## @priemskiyyy/simulcast-vue 0.3.0 - 2026-09-16

- `useChannelStatus` reports `recovered`, including the server-rendered snapshot.
- Requires `@priemskiyyy/simulcast` 0.3.

## @priemskiyyy/simulcast-solid 0.3.0 - 2026-09-16

- `useChannelStatus` reports `recovered`, including the server-rendered snapshot.
- Requires `@priemskiyyy/simulcast` 0.3.

## @priemskiyyy/simulcast-svelte 0.3.0 - 2026-09-16

- `useChannelStatus` reports `recovered`, including the server-rendered snapshot.
- Requires `@priemskiyyy/simulcast` 0.3.

## @priemskiyyy/simulcast-centrifugo 0.3.0 - 2026-09-16

- Reports recovery on `ChannelStatus.recovered`, read from the `subscribed` event's `wasRecovering` and `recovered`. Centrifugo emits it after `state` and before the replayed publications, so the status is correct by the time the gap arrives.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-pusher 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-ably 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-supabase 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-socketio 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-phoenix 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-mqtt 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-websocket 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-sse 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-partykit 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-broadcast-channel 0.3.0 - 2026-09-16

- Reports no recovery, so `ChannelStatus.recovered` stays `false` and consumers refetch after a gap.
- Requires `@priemskiyyy/simulcast` 0.3 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-devtools 0.3.0 - 2026-09-16

- Channel snapshots carry `recovered`.
- Requires `@priemskiyyy/simulcast` 0.3 and the matching 0.3 framework bindings.

## @priemskiyyy/simulcast-codegen 0.3.0 - 2026-09-16

- Published with the 0.3.0 version line. No changes to the generator or its output.

## @priemskiyyy/simulcast 0.2.0 - 2026-09-16

- `@priemskiyyy/simulcast/testing` exports `testRealtimeAdapter`, a Vitest conformance suite for the adapter contract. `vitest` is an optional peer dependency used only by that entry.
- `createMockAdapter` takes optional native type arguments, so a mock client satisfies an application that registered a real adapter.

## @priemskiyyy/simulcast-react 0.2.0 - 2026-09-16

- `Register` types every hook with the application's client through one module augmentation. `useRealtimeClient`, the publication argument of `useChannel`, and the new `useNativeConnection()` follow the registered adapter; applications that skip it keep `unknown`.
- Requires `@priemskiyyy/simulcast` 0.2.

## @priemskiyyy/simulcast-vue 0.2.0 - 2026-09-16

- `Register` types every composable with the application's client, including the new `useNativeConnection()`.
- Requires `@priemskiyyy/simulcast` 0.2.

## @priemskiyyy/simulcast-solid 0.2.0 - 2026-09-16

- `Register` types every primitive with the application's client, including the new `useNativeConnection()`.
- Requires `@priemskiyyy/simulcast` 0.2.

## @priemskiyyy/simulcast-svelte 0.2.0 - 2026-09-16

- `Register` types every utility with the application's client, including the new `useNativeConnection()`.
- Requires `@priemskiyyy/simulcast` 0.2.

## @priemskiyyy/simulcast-centrifugo 0.2.0 - 2026-09-16

- **Breaking:** removed `useCentrifuge()` and the `/react` entry, along with the optional `react` and `@priemskiyyy/simulcast-react` peers. Register the client and call `useNativeConnection()` from any binding instead.
- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-pusher 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-ably 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-supabase 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-socketio 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-phoenix 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-mqtt 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-websocket 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-sse 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-partykit 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-broadcast-channel 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and runs the shared adapter conformance suite.

## @priemskiyyy/simulcast-devtools 0.2.0 - 2026-09-16

- Requires `@priemskiyyy/simulcast` 0.2 and the matching 0.2 framework bindings.

## @priemskiyyy/simulcast-codegen 0.2.0 - 2026-09-16

- Published with the 0.2.0 version line. No changes to the generator or its output.

## @priemskiyyy/simulcast 0.1.0 - 2026-09-16

- Provider-independent realtime runtime: one connection session at a time, one shared native subscription per demanded channel, consumer fan-out, and deterministic cleanup.
- Adapter contract with `createRealtimeAdapter` for idempotent disposal, owned-subscription teardown, and silence after dispose.
- `createChannelEventMatcher` so every framework binding shares one typed-event implementation.
- Passive diagnostics for connection, channel, and runtime events.
- `@priemskiyyy/simulcast/mock` adapter for testing consumers without a provider SDK.

## @priemskiyyy/simulcast-react 0.1.0 - 2026-09-16

- `RealtimeProvider` owning the session, with `session.id` replacement and `session.enabled`.
- `useChannel`, `useChannelStatus`, `useConnectionState`, `useRealtimeClient`, and `createChannelEventHooks` with a publication-aware decoder.
- SSR and hydration support with StrictMode lifecycle coverage.

## @priemskiyyy/simulcast-vue 0.1.0 - 2026-09-16

- `RealtimeProvider` component owning the session, with `session.id` replacement and `session.enabled`.
- `useChannel`, `useChannelStatus`, `useConnectionState`, `useRealtimeClient`, and `createChannelEventHooks`, all accepting refs or getters for channels.
- Subscriptions start after mount so server rendering opens nothing.

## @priemskiyyy/simulcast-solid 0.1.0 - 2026-09-16

- `RealtimeProvider` component owning the session, with `session.id` replacement and `session.enabled`.
- `useChannel`, `useChannelStatus`, `useConnectionState`, `useRealtimeClient`, and `createChannelEventHooks`, all accepting accessors for channels.
- Plain modules without JSX, so no Solid compiler step is required.
- Channel and `enabled` inputs are memoized by value, so equal values never resubscribe.

## @priemskiyyy/simulcast-svelte 0.1.0 - 2026-09-16

- `RealtimeProvider` component owning the session, with `session.id` replacement and `session.enabled`.
- `useChannel`, `useChannelStatus`, `useConnectionState`, `useRealtimeClient`, and `createChannelEventHooks` built on runes, accepting getters for channels and exposing state through `current`.
- Effects do not run on the server, so server rendering opens nothing.

## @priemskiyyy/simulcast-centrifugo 0.1.0 - 2026-09-16

- Centrifugo adapter with per-channel subscription options and `useCentrifuge()` for the native client.

## @priemskiyyy/simulcast-pusher 0.1.0 - 2026-09-16

- Pusher Channels adapter mapping named events to publications and protocol events to channel state.
- Reentrant disposal cancels connection work started during SDK notifications. Synchronous custom authorization callbacks report errors after channel listeners attach.

## @priemskiyyy/simulcast-ably 0.1.0 - 2026-09-16

- Ably adapter mapping message names to publications and channel states by their retry semantics.

## @priemskiyyy/simulcast-supabase 0.1.0 - 2026-09-16

- Supabase Realtime adapter mapping broadcasts to publications and join statuses to channel state.

## @priemskiyyy/simulcast-socketio 0.1.0 - 2026-09-16

- Socket.IO adapter treating event names as channels and mirroring the socket's reconnection state.

## @priemskiyyy/simulcast-phoenix 0.1.0 - 2026-09-16

- Phoenix Channels adapter mapping topics to channels, join replies to channel state, and every pushed event to a publication.

## @priemskiyyy/simulcast-mqtt 0.1.0 - 2026-09-16

- MQTT adapter on mqtt.js with topic-filter routing, grant handling, and reconnect-aware channel state.

## @priemskiyyy/simulcast-websocket 0.1.0 - 2026-09-16

- Generic WebSocket adapter with a subscribe, unsubscribe, and decode protocol, reconnection with resubscribe, and a native send handle.

## @priemskiyyy/simulcast-sse 0.1.0 - 2026-09-16

- Server-Sent Events adapter with one EventSource per channel and named event delivery.

## @priemskiyyy/simulcast-partykit 0.1.0 - 2026-09-16

- PartyKit and PartyServer adapter with one PartySocket per room.

## @priemskiyyy/simulcast-broadcast-channel 0.1.0 - 2026-09-16

- BroadcastChannel adapter for same-origin tabs, workers, and tests.

## @priemskiyyy/simulcast-devtools 0.1.0 - 2026-09-16

- Framework-independent core: `new SimulcastDevtools({ client })` with `mount`, `unmount`, `setClient`, and `setMaxEvents`, rendered into a shadow root so host styles never leak.
- Wrappers for every binding: `@priemskiyyy/simulcast-devtools/react`, `/vue`, `/solid`, and a `createDevtools` attachment under `/svelte`.
- Inspector for connection state, channel status, listener counts, and a bounded event timeline for any adapter, with kind chips, search, pause, clear, and payload capture.
- Docks to the bottom or the right edge, resizes by drag or arrow keys, and remembers its open state and size across reloads.

## @priemskiyyy/simulcast-codegen 0.1.0 - 2026-09-16

- Generate named React hooks from a TypeScript event map for `@priemskiyyy/simulcast-react`, with drift checks and a watcher.
