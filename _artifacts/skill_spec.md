# Simulcast — Skill Spec

Simulcast gives an application one realtime client whose channel subscriptions are shared by every consumer, framework bindings for React, Vue, Solid and Svelte, and adapters that put Centrifugo, Pusher, Ably, Supabase, Socket.IO, Phoenix, MQTT, SSE, PartyKit, BroadcastChannel or a custom WebSocket protocol behind the same contract. The skills teach agents to let Simulcast own sessions and channel demand, parse payloads at the channel boundary, reach provider features through the native objects without taking over their lifecycle, and test through the mock adapter.

## Domains

| Domain                      | Description                                                                                            | Skills                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Running realtime            | The client, its session, channel demand, status observables, diagnostics and failures.                 | realtime-client                                                                                                           |
| Typing payloads and events  | Parsers at the channel boundary, wire formats, event maps, decoders and generated event hooks.         | typed-events, generate-event-hooks                                                                                        |
| Realtime in components      | The React, Vue, Solid and Svelte bindings over one client.                                             | react-realtime, vue-realtime, solid-realtime, svelte-realtime                                                             |
| Connecting providers        | Adapters for provider SDKs and protocols, native provider APIs and presence, and writing new adapters. | presence-and-native-apis, write-adapter, centrifugo-adapter, pusher-adapter, websocket-adapter, broadcast-channel-adapter |
| Testing realtime code       | Deterministic tests that drive the real runtime and bindings through the mock adapter.                 | test-realtime                                                                                                             |
| Inspecting realtime traffic | The devtools inspector and the diagnostics it reads.                                                   | realtime-devtools                                                                                                         |
| Adopting Simulcast          | Moving an application from direct provider SDK calls to Simulcast, and between providers.              | migrate-to-simulcast                                                                                                      |

## Skill Inventory

| Skill                     | Type      | Domain             | Package                             | Failure modes |
| ------------------------- | --------- | ------------------ | ----------------------------------- | ------------- |
| realtime-client           | core      | runtime            | packages/core                       | 9             |
| typed-events              | core      | typed-events       | packages/core                       | 7             |
| presence-and-native-apis  | core      | providers          | packages/core                       | 7             |
| write-adapter             | core      | providers          | packages/core                       | 7             |
| test-realtime             | core      | testing            | packages/core                       | 6             |
| migrate-to-simulcast      | lifecycle | adoption           | packages/core                       | 6             |
| react-realtime            | framework | framework-bindings | packages/react                      | 8             |
| vue-realtime              | framework | framework-bindings | packages/vue                        | 6             |
| solid-realtime            | framework | framework-bindings | packages/solid                      | 6             |
| svelte-realtime           | framework | framework-bindings | packages/svelte                     | 5             |
| centrifugo-adapter        | core      | providers          | packages/adapters/centrifugo        | 5             |
| pusher-adapter            | core      | providers          | packages/adapters/pusher            | 5             |
| websocket-adapter         | core      | providers          | packages/adapters/websocket         | 6             |
| broadcast-channel-adapter | core      | providers          | packages/adapters/broadcast-channel | 4             |
| realtime-devtools         | core      | tooling            | packages/devtools                   | 5             |
| generate-event-hooks      | core      | typed-events       | packages/codegen                    | 6             |

## Failure Mode Inventory

### realtime-client (9 failure modes)

| #   | Mistake                                               | Priority | Source                                                             |
| --- | ----------------------------------------------------- | -------- | ------------------------------------------------------------------ |
| 1   | One connected client shared by server requests        | CRITICAL | docs/server-rendering.md#isolate-requests                          |
| 2   | Creating a client per component or per call           | HIGH     | docs/troubleshooting.md#i-see-duplicate-connections-in-development |
| 3   | Losing the unsubscribe function                       | HIGH     | docs/client.md#channels                                            |
| 4   | Expecting a status observer to subscribe              | HIGH     | docs/troubleshooting.md#a-channel-stays-detached                   |
| 5   | Reading the value from the listener argument          | HIGH     | src/types/ObservableValue.ts                                       |
| 6   | Inventing session methods or several owners           | HIGH     | src/utils/RealtimeClient.ts                                        |
| 7   | Treating `connected` as "every channel is delivering" | MEDIUM   | docs/troubleshooting.md#connected-but-no-messages-arrive           |
| 8   | Expecting missed publications to be replayed          | MEDIUM   | docs/error-handling.md#recovering-missed-publications              |
| 9   | Closing over a token in adapter options               | MEDIUM   | docs/sessions.md#credentials                                       |

### typed-events (7 failure modes)

| #   | Mistake                                                                     | Priority | Source                                            |
| --- | --------------------------------------------------------------------------- | -------- | ------------------------------------------------- |
| 1   | Treating the generic as validation                                          | HIGH     | docs/parsing.md                                   |
| 2   | Returning `null` from `parse` to skip a message                             | HIGH     | docs/parsing.md#choose-a-malformed-message-policy |
| 3   | Validating encoded data directly                                            | HIGH     | docs/parsing.md#decode-the-wire-format-first      |
| 4   | An event map without a decoder on Centrifugo or MQTT                        | HIGH     | src/utils/internal/decodeProviderEvent.ts         |
| 5   | Expecting a parser failure to reach the channel status or an error boundary | HIGH     | docs/error-handling.md#where-failures-surface     |
| 6   | Creating the event hook inside a component                                  | MEDIUM   | docs/recipes.md#one-decoder-for-several-channels  |
| 7   | Casting `publication.data`                                                  | MEDIUM   | src/types/RealtimePublication.ts                  |

### presence-and-native-apis (7 failure modes)

| #   | Mistake                                                     | Priority | Source                                     |
| --- | ----------------------------------------------------------- | -------- | ------------------------------------------ |
| 1   | A second SDK connection for presence or publishing          | HIGH     | docs/adapters.md#what-simulcast-normalizes |
| 2   | Creating a native subscription for a channel Simulcast owns | HIGH     | packages/adapters/pusher/src/pusher.ts     |
| 3   | Observing a native subscription without demand              | HIGH     | docs/hooks.md#usenativechannel             |
| 4   | Caching the native client or subscription                   | HIGH     | docs/hooks.md#usenativechannel             |
| 5   | Expecting presence events as publications                   | HIGH     | packages/adapters/supabase/src/supabase.ts |
| 6   | Supabase presence that never syncs                          | MEDIUM   | packages/adapters/supabase/src/supabase.ts |
| 7   | Calling native methods without a `null` guard               | MEDIUM   | docs/server-rendering.md                   |

### write-adapter (7 failure modes)

| #   | Mistake                                            | Priority | Source                             |
| --- | -------------------------------------------------- | -------- | ---------------------------------- |
| 1   | Deduplicating or reference counting in the adapter | HIGH     | docs/writing-an-adapter.md#rules   |
| 2   | Opening anything before `connect`                  | HIGH     | src/types/RealtimeAdapter.ts       |
| 3   | Reporting from `dispose`                           | MEDIUM   | docs/writing-an-adapter.md#rules   |
| 4   | No rollback when the SDK throws in `subscribe`     | HIGH     | docs/writing-an-adapter.md#rules   |
| 5   | Never reporting a subscription state               | HIGH     | src/testing/testRealtimeAdapter.ts |
| 6   | Dropping the native context                        | MEDIUM   | docs/writing-an-adapter.md#rules   |
| 7   | Mapping states by name                             | MEDIUM   | docs/adapters.md#how-states-map    |

### test-realtime (6 failure modes)

| #   | Mistake                                          | Priority | Source                                      |
| --- | ------------------------------------------------ | -------- | ------------------------------------------- |
| 1   | Mocking the hooks or the client                  | HIGH     | docs/testing.md                             |
| 2   | Optional chaining the recorded observer          | HIGH     | docs/testing.md#a-component-test            |
| 3   | Counting `subscriptions` as active subscriptions | HIGH     | src/mock/createMockAdapter.ts               |
| 4   | A mock without the registered types              | MEDIUM   | docs/testing.md#registered-applications     |
| 5   | Observer calls outside `act()`                   | MEDIUM   | docs/testing.md#driving-state               |
| 6   | BroadcastChannel or a real SDK in unit tests     | MEDIUM   | docs/testing.md#choose-the-right-test-layer |

### migrate-to-simulcast (6 failure modes)

| #   | Mistake                                                              | Priority | Source                                  |
| --- | -------------------------------------------------------------------- | -------- | --------------------------------------- |
| 1   | Keeping the old SDK client next to Simulcast                         | HIGH     | docs/recipes.md#provider-specific-calls |
| 2   | Subscribing to one channel through both                              | HIGH     | packages/adapters/pusher/src/pusher.ts  |
| 3   | Wrapping `useChannel` in an effect, or keeping a manual subscription | HIGH     | docs/hooks.md#usechannel                |
| 4   | Copying channel names or event handling to a new provider unchanged  | HIGH     | docs/adapters.md#compare-the-adapters   |
| 5   | Keeping hand-written reconnect loops                                 | MEDIUM   | docs/error-handling.md#reconnects       |
| 6   | Keeping SDK mocks in tests                                           | MEDIUM   | docs/testing.md                         |

### react-realtime (8 failure modes)

| #   | Mistake                                           | Priority | Source                             |
| --- | ------------------------------------------------- | -------- | ---------------------------------- |
| 1   | Creating the client inside a component            | CRITICAL | src/context/RealtimeProvider.tsx   |
| 2   | Calling `connect()` beside the provider           | HIGH     | docs/sessions.md#in-react          |
| 3   | Switching accounts without changing `session.id`  | HIGH     | docs/sessions.md#in-react          |
| 4   | Calling `useChannel` conditionally                | HIGH     | src/hooks/useChannel.ts            |
| 5   | Expecting `useChannelStatus` to subscribe         | HIGH     | docs/hooks.md#usechannelstatus     |
| 6   | Memoizing handlers or adding them to dependencies | MEDIUM   | src/hooks/useChannel.ts            |
| 7   | Registering something that is not the client      | MEDIUM   | docs/hooks.md#type-the-client-once |
| 8   | Hooks outside the provider                        | MEDIUM   | src/hooks/useRealtimeClient.ts     |

### vue-realtime (6 failure modes)

| #   | Mistake                                                      | Priority | Source                                         |
| --- | ------------------------------------------------------------ | -------- | ---------------------------------------------- |
| 1   | Passing a props value instead of a getter                    | HIGH     | src/composables/useChannel.ts                  |
| 2   | Calling composables outside a component's setup              | HIGH     | src/composables/useRealtimeClient.ts           |
| 3   | Unwrapping a ref once                                        | HIGH     | src/composables/internal/useObservableValue.ts |
| 4   | Expecting `useChannelStatus` to subscribe                    | HIGH     | docs/vue.md#composables                        |
| 5   | Using composables in the component that renders the provider | MEDIUM   | src/components/RealtimeProvider.ts             |
| 6   | Looking for `onChange`                                       | MEDIUM   | docs/vue.md#composables                        |

### solid-realtime (6 failure modes)

| #   | Mistake                                                     | Priority | Source                                        |
| --- | ----------------------------------------------------------- | -------- | --------------------------------------------- |
| 1   | Passing a props value instead of an accessor                | HIGH     | src/primitives/useChannel.ts                  |
| 2   | Calling primitives outside a component under the provider   | HIGH     | src/primitives/useRealtimeClient.ts           |
| 3   | Reading an accessor once                                    | HIGH     | src/primitives/internal/useObservableValue.ts |
| 4   | Expecting `useChannelStatus` to subscribe                   | HIGH     | docs/solid.md#primitives                      |
| 5   | Using primitives in the component that renders the provider | MEDIUM   | src/components/RealtimeProvider.ts            |
| 6   | Looking for `onChange`                                      | MEDIUM   | docs/solid.md#primitives                      |

### svelte-realtime (5 failure modes)

| #   | Mistake                                                    | Priority | Source                                              |
| --- | ---------------------------------------------------------- | -------- | --------------------------------------------------- |
| 1   | Passing a props value instead of a getter                  | HIGH     | src/utilities/useChannel.svelte.ts                  |
| 2   | Calling utilities after initialisation                     | HIGH     | src/utilities/useRealtimeClient.ts                  |
| 3   | Destructuring `.current` once                              | HIGH     | src/utilities/internal/useObservableValue.svelte.ts |
| 4   | Expecting `useChannelStatus` to subscribe                  | HIGH     | docs/svelte.md#utilities                            |
| 5   | Using utilities in the component that renders the provider | MEDIUM   | src/components/RealtimeProvider.svelte              |

### centrifugo-adapter (5 failure modes)

| #   | Mistake                                                    | Priority | Source                                                |
| --- | ---------------------------------------------------------- | -------- | ----------------------------------------------------- |
| 1   | A static connection token                                  | HIGH     | docs/sessions.md#credentials                          |
| 2   | Event hooks without a decoder                              | HIGH     | src/centrifugo.ts                                     |
| 3   | Creating subscriptions on the native client                | HIGH     | src/centrifugo.ts                                     |
| 4   | Calling `connect()` or `disconnect()` on the native client | HIGH     | docs/sessions.md                                      |
| 5   | Expecting `recovered: true` without server history         | MEDIUM   | docs/error-handling.md#recovering-missed-publications |

### pusher-adapter (5 failure modes)

| #   | Mistake                                                | Priority | Source                                                |
| --- | ------------------------------------------------------ | -------- | ----------------------------------------------------- |
| 1   | Subscribing or unsubscribing through the native client | HIGH     | src/pusher.ts                                         |
| 2   | Expecting presence events as publications              | HIGH     | src/pusher.ts                                         |
| 3   | Private data on an unprefixed channel name             | HIGH     | docs/adapters.md#pusher-channels                      |
| 4   | Waiting for `recovered: true`                          | MEDIUM   | docs/error-handling.md#recovering-missed-publications |
| 5   | Triggering before the channel is subscribed            | MEDIUM   | src/pusher.ts                                         |

### websocket-adapter (6 failure modes)

| #   | Mistake                                          | Priority | Source                               |
| --- | ------------------------------------------------ | -------- | ------------------------------------ |
| 1   | A `decode` that throws                           | HIGH     | src/websocket.ts                     |
| 2   | A token baked into a static URL                  | HIGH     | src/types/WebSocketAdapterOptions.ts |
| 3   | Treating `subscribed` as server confirmation     | HIGH     | src/websocket.ts                     |
| 4   | Expecting `send` to queue                        | MEDIUM   | src/types/WebSocketConnection.ts     |
| 5   | Retrying forever on authentication failures      | MEDIUM   | src/websocket.ts                     |
| 6   | A server that keeps subscriptions across sockets | MEDIUM   | docs/adapters.md#generic-websocket   |

### broadcast-channel-adapter (4 failure modes)

| #   | Mistake                                                                      | Priority | Source                            |
| --- | ---------------------------------------------------------------------------- | -------- | --------------------------------- |
| 1   | Expecting the posting tab to see a message posted through Simulcast's object | HIGH     | src/broadcastChannel.ts           |
| 2   | Posting without the prefix                                                   | HIGH     | src/broadcastChannel.ts           |
| 3   | Using it as a transport between devices or origins                           | MEDIUM   | docs/adapters.md#broadcastchannel |
| 4   | An event map without a decoder                                               | MEDIUM   | src/broadcastChannel.ts           |

### realtime-devtools (5 failure modes)

| #   | Mistake                                                 | Priority | Source                            |
| --- | ------------------------------------------------------- | -------- | --------------------------------- |
| 1   | Rendering the wrapper outside the provider              | HIGH     | src/react.ts                      |
| 2   | Mounting the core class twice                           | HIGH     | src/SimulcastDevtools.ts          |
| 3   | Expecting devtools to explain a channel nothing demands | MEDIUM   | docs/devtools.md#inspect-channels |
| 4   | Reading StrictMode's double mount as a reconnect bug    | MEDIUM   | docs/devtools.md#record-events    |
| 5   | Trusting redaction with payload capture on              | MEDIUM   | src/utils/inspectContext.ts       |

### generate-event-hooks (6 failure modes)

| #   | Mistake                                        | Priority | Source                           |
| --- | ---------------------------------------------- | -------- | -------------------------------- |
| 1   | Editing generated files                        | HIGH     | src/utils/writeGeneratedFiles.ts |
| 2   | Skipping `check` in CI                         | HIGH     | src/commands/codegenCommand.ts   |
| 3   | An open or optional event map                  | HIGH     | src/utils/readEventMap.ts        |
| 4   | Leaving `runtime` at its default outside React | MEDIUM   | src/utils/renderHooks.ts         |
| 5   | `.js` imports in a Metro project               | MEDIUM   | docs/codegen.md#configure        |
| 6   | A dispatcher codegen cannot import             | MEDIUM   | src/utils/renderHooks.ts         |

## Tensions

| Tension                                      | Skills                                                                                                                    | Agent implication                                                                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recovery differs per provider                | realtime-client ↔ centrifugo-adapter ↔ pusher-adapter ↔ websocket-adapter ↔ broadcast-channel-adapter                     | Code that refetches only after a gap it noticed misses updates on most providers, so the refetch has to key off recovered being false.                                                          |
| Event names per provider                     | typed-events ↔ centrifugo-adapter ↔ pusher-adapter ↔ broadcast-channel-adapter ↔ websocket-adapter ↔ migrate-to-simulcast | An event map that works on one provider silently matches nothing after a switch to a provider without event names, until a decode is added.                                                     |
| Native access versus ownership               | presence-and-native-apis ↔ centrifugo-adapter ↔ pusher-adapter                                                            | An agent that subscribes, unsubscribes or disconnects through the native objects breaks other consumers; it has to read them, rebind on session changes and leave their lifecycle to Simulcast. |
| Channel inputs and callbacks across bindings | react-realtime ↔ vue-realtime ↔ solid-realtime ↔ svelte-realtime                                                          | Carrying the React habit to the other bindings freezes a subscription on the first channel and leaves agents looking for an onChange that does not exist.                                       |

## Cross-References

| From                 | To                       | Reason                                                                                                                  |
| -------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| realtime-client      | presence-and-native-apis | The native observables on the client and channel handles are the way to provider features Simulcast does not normalize. |
| typed-events         | generate-event-hooks     | Named hooks are generated from the same event map and dispatcher.                                                       |
| write-adapter        | test-realtime            | A new adapter is proven with the conformance suite; the application code that uses it is tested with the mock adapter.  |
| migrate-to-simulcast | presence-and-native-apis | Provider features left after replacing subscriptions move to the native client and subscription.                        |
| centrifugo-adapter   | typed-events             | Centrifugo publications carry no event name, so event maps need a decode.                                               |
| realtime-client      | realtime-devtools        | The inspector shows the client's diagnostics, the same data available without a DOM.                                    |
| test-realtime        | react-realtime           | Component tests render the real provider and hooks over the mock adapter.                                               |

## Subsystems & Reference Candidates

| Skill                    | Subsystems                                              | Reference candidates |
| ------------------------ | ------------------------------------------------------- | -------------------- |
| realtime-client          | sessions, channel records, diagnostics                  | —                    |
| presence-and-native-apis | Centrifugo, Pusher, Ably, Supabase and Phoenix presence | —                    |
| test-realtime            | mock adapter, conformance suite (write-adapter)         | —                    |
| realtime-devtools        | inspector, TanStack plugin, embedded panel              | —                    |

## Remaining Gaps

| Skill            | Question                                                        | Status |
| ---------------- | --------------------------------------------------------------- | ------ |
| ably-adapter     | Write the Ably adapter skill.                                   | open   |
| supabase-adapter | Write the Supabase Realtime adapter skill.                      | open   |
| socketio-adapter | Write the Socket.IO adapter skill.                              | open   |
| phoenix-adapter  | Write the Phoenix Channels adapter skill.                       | open   |
| mqtt-adapter     | Write the MQTT adapter skill.                                   | open   |
| sse-adapter      | Write the Server-Sent Events adapter skill.                     | open   |
| partykit-adapter | Write the PartyKit adapter skill.                               | open   |
| vue-realtime     | Check Vue and Svelte single-file component examples by machine. | open   |

## Recommended Skill File Structure

- **Core skills:** realtime-client, typed-events, presence-and-native-apis, write-adapter, test-realtime, centrifugo-adapter, pusher-adapter, websocket-adapter, broadcast-channel-adapter, realtime-devtools, generate-event-hooks
- **Framework skills:** react-realtime, vue-realtime, solid-realtime, svelte-realtime
- **Lifecycle skills:** migrate-to-simulcast
- **Reference files:** none; every skill fits in one file of at most 340 lines

## Composition Opportunities

| Library                 | Integration points                           | Composition skill needed?                       |
| ----------------------- | -------------------------------------------- | ----------------------------------------------- |
| Zod, Valibot, ArkType   | `parse` option and event `decode`            | no — covered by typed-events                    |
| TanStack Devtools       | `simulcastDevtoolsPlugin` in a TanStack pane | no — covered by realtime-devtools               |
| Vitest, Testing Library | mock adapter and conformance suite           | no — covered by test-realtime and write-adapter |

## Coverage and batch history

### Batch 1 — 2026-12-13, all packages 0.4.0, source revision c6f3506

- **Scope:** 16 skills: six in core (client, typed events, presence and native APIs, writing an adapter, testing, migration), the four bindings, the Centrifugo, Pusher, WebSocket and BroadcastChannel adapters, devtools and codegen. The Ably, Supabase, Socket.IO, Phoenix, MQTT, SSE and PartyKit adapters are planned entries; presence-and-native-apis and typed-events cover the parts of them agents get wrong most (presence settings, event names, byte payloads). React Native is covered inside react-realtime.
- **Sources:** every claim was read against the package sources and docs, and provider claims against the SDKs in node_modules (centrifuge 5.7.2, pusher-js 8.6.0, @supabase/realtime-js 2.116.0).
- **Decisions:**
  - Prerequisites in another package use the form `@priemskiyyy/simulcast#<skill>`, because `requires` resolves bare names within the owning package only.
  - Solid examples carry `/** @jsxImportSource solid-js */` so they check against Solid's JSX types; the skill says a Solid project sets this in tsconfig instead. Vue and Svelte keep their logic in checked ts fences, with single-file components only for templates.
  - The registration guard in the binding skills names the adapter's native client (`[RegisteredNativeConnection] extends [Centrifuge]`) instead of the examples' `unknown extends ...` form. Intent maps workspace packages to their sources, whose `src/` imports it cannot resolve, so the `unknown` form reported a false error; the adapter form passes there and still fails on a wrong registration.
  - The devtools setup example references `vite/client` so `import.meta.env.DEV` is typed, matching docs/devtools.md.
  - No fence is marked `no-check`; wrong-pattern examples were written so they compile.
- **Checks:**
  - `intent maintainer validate`: 16 skill files pass.
  - Every ts and tsx fence (84) compiled under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax` against the built workspace packages with the bindings registered; 0 diagnostics. Eight mutations (misspelled options and props, a wrong state string, a wrong channel type, a misspelled Solid accessor field, a wrong registration) and four earlier ones (a misspelled key and import, an untyped listener argument, a broken path between examples) were reported.
  - Executed under vitest: the four test-realtime examples (4 tests; changing an expected `disposeCount` made one fail), the write-adapter adapter against the conformance suite with an in-memory SDK (10 tests; reporting from `dispose` or never reporting state made the suite fail), the BroadcastChannel posting rules in Node (a separate object reaches the sender's consumers, Simulcast's own object does not), and the WebSocket `decode` on invalid frames.
  - Codegen ran on the skill's event map: `generate` and `check` passed, an edited hook made `check` exit 1, a removed header made `generate` refuse, and an optional key, an optional payload, a union of maps and an index signature failed with the messages the skill quotes. The generated hooks were type-checked as fixtures for the usage example.
  - Every `Source:` reference and heading anchor (98 lines) resolves.
  - An independent review of every claim against the sources reported 13 findings, all confirmed and corrected: native objects survive ordinary reconnects, the old SDK client and Simulcast's are separate (no collision, double delivery instead), Supabase rejects presence listeners after subscribe, the core can call `subscribe` again after a release, native connections exist before `connected`, an older owner's cleanup cannot end a newer session, a removed `Register` entry fails only providers, codegen ignores type errors elsewhere in the event-map module, stale hooks fail type checking, and the WebSocket adapter reports `subscribed` on open without checking the send. docs/writing-an-adapter.md had the same `subscribe` claim and was corrected; the Pusher examples in docs/adapters.md and the Pusher README gained the `transport` that pusher-js 8 types require.
- **Remaining work:** the planned adapter skills; machine checks for Vue and Svelte single-file component examples; a maintainer decision on Supabase presence and Postgres change listeners, which the adapter's immediate subscribe makes impossible to add.
