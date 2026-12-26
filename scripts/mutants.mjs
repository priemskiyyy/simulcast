// Mistakes that a test has to notice. Each one is a single place in the code, and says what goes wrong for a user.

const CHANNELS = "packages/core/src/utils/RealtimeChannels.ts";
const CLIENT = "packages/core/src/utils/RealtimeClient.ts";
const SCOPE = "packages/core/src/utils/internal/ResourceScope.ts";
const STORE = "packages/core/src/utils/internal/ValueStore.ts";
const DIAGNOSTICS = "packages/core/src/utils/internal/Diagnostics.ts";
const ADAPTER = "packages/core/src/utils/createRealtimeAdapter.ts";

const core = [
  {
    file: CHANNELS,
    describes: "a consumer that left still hears the publication",
    find: "if (!channel.consumers.publications.has(consumer)) {",
    replace: "if (false) {",
  },
  {
    file: CHANNELS,
    describes: "delivery goes on after the channel was closed",
    find: `    for (const consumer of [...channel.consumers.publications]) {
      if (!scope.isActive()) {`,
    replace: `    for (const consumer of [...channel.consumers.publications]) {
      if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a handler that throws stops the others",
    find: "invokeIsolated(() => consumer.handle(publication));",
    replace: "consumer.handle(publication);",
  },
  {
    file: CHANNELS,
    describes: "a consumer that joins during a delivery hears it too",
    find: "for (const consumer of [...channel.consumers.publications]) {",
    replace: "for (const consumer of channel.consumers.publications) {",
  },
  {
    file: CHANNELS,
    describes: "a closed channel keeps its old error",
    find: "channel.status.set(DETACHED_CHANNEL_STATUS);",
    replace:
      "channel.status.set({ ...DETACHED_CHANNEL_STATUS, error: channel.status.get().error });",
  },
  {
    file: CHANNELS,
    describes: "a closed channel keeps its native subscription",
    find: `channel.attachment = null;
      channel.native.set(null);`,
    replace: "channel.attachment = null;",
  },
  {
    file: CHANNELS,
    describes: "the native subscription is never closed",
    find: "scope.addCleanup(subscription.dispose);",
    replace: "",
  },
  {
    file: CHANNELS,
    describes: "a late state of a closed subscription counts",
    find: `state: (state, detail = { recovered: false }) => {
            if (!scope.isActive()) {`,
    replace: `state: (state, detail = { recovered: false }) => {
            if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a late error of a closed subscription counts",
    find: `error: (error) => {
            if (!scope.isActive()) {`,
    replace: `error: (error) => {
            if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a repeated state notifies again",
    find: "current.state === next.state &&",
    replace: "false &&",
  },
  {
    file: CHANNELS,
    describes: "subscribing forgets the error",
    find: "error: channel.status.get().error,",
    replace: "error: null,",
  },
  {
    file: CHANNELS,
    describes: "nobody hears that the provider replayed the gap",
    find: "recovered: detail.recovered,",
    replace: "recovered: false,",
  },
  {
    file: CHANNELS,
    describes: "a channel may open a second time while it still opens",
    find: 'progress === "opening" && isSameSession',
    replace: "false",
  },
  {
    file: CHANNELS,
    describes: "a consumer that came while the channel closed waits for ever",
    find: "invokeIsolated(() => this.#subscribe(channel));",
    replace: "",
  },
  {
    file: CHANNELS,
    describes: "a provider that refused is asked again at once",
    find: 'if (progress === "refused") {',
    replace: "if (false) {",
  },
  {
    file: CHANNELS,
    describes: "a subscription that was closed while it opened is exposed",
    find: `      if (!scope.isActive()) {
        detach();
        return;
      }`,
    replace: "",
  },
  {
    file: CHANNELS,
    describes: "a channel that nobody uses stays in the inspector",
    find: "this.#channels.delete(channel.name);",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "the connection is never closed",
    find: "scope.addCleanup(connection.dispose);",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "a new session leaves the old one open",
    find: "previous.scope.dispose();",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "the old session writes its end over the state of the new one",
    find: "if (this.#sessions !== id) {",
    replace: "if (false) {",
  },
  {
    file: CLIENT,
    describes: "a late state of an old session counts",
    find: `state: (state) => {
          if (!scope.isActive()) {`,
    replace: `state: (state) => {
          if (false) {`,
  },
  {
    file: CLIENT,
    describes: "channels that were there before the session are not opened",
    find: "this.#channels.subscribeAll();",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "native hands out the client of a session that is over",
    find: "if (!session.scope.isActive()) {",
    replace: "if (false) {",
  },
  {
    file: SCOPE,
    describes: "one failed cleanup prevents the rest",
    find: "const errors = [...this.#cleanups].reverse().flatMap(captureError);",
    replace:
      "const errors: unknown[] = []; [...this.#cleanups].reverse().forEach((cleanup) => cleanup());",
  },
  {
    file: SCOPE,
    describes: "cleanups run in the order in which they were added",
    find: ".reverse()",
    replace: "",
  },
  {
    file: SCOPE,
    describes: "a failed setup keeps what it had opened",
    find: "[error, ...captureError(this.dispose)],",
    replace: "[error],",
  },
  {
    file: STORE,
    describes: "an old value is announced after a newer one",
    find: "if (snapshot !== this.#snapshot) {",
    replace: "if (false) {",
  },
  {
    file: STORE,
    describes: "a listener that stopped is told once more",
    find: "if (!this.#listeners.has(listener)) {",
    replace: "if (false) {",
  },
  {
    file: DIAGNOSTICS,
    describes: "the inspector shows an old snapshot",
    find: `  changed = () => {
    this.#snapshot = undefined;`,
    replace: "  changed = () => {",
  },
  {
    file: DIAGNOSTICS,
    describes: "every change is told on its own, and not once for each turn",
    find: "if (this.#scheduled) {",
    replace: "if (false) {",
  },
  {
    file: ADAPTER,
    describes: "an adapter speaks after it was disposed",
    find: `publication: (publication) => {
              if (released || disposed) {`,
    replace: `publication: (publication) => {
              if (false) {`,
  },
  {
    file: ADAPTER,
    describes: "a connection closes without its subscriptions",
    find: "...[...owned].flatMap((subscription) =>",
    replace: "...[].flatMap((subscription: { dispose: () => void }) =>",
  },
  {
    file: ADAPTER,
    describes: "a subscription can be opened on a closed connection",
    find: `        if (disposed) {
          throw new Error(`,
    replace: `        if (false) {
          throw new Error(`,
  },
  {
    file: ADAPTER,
    describes:
      "a subscription that arrives after its connection has ended stays open",
    find: `          released = true;
          subscription.dispose();
          return owner;`,
    replace: "          return owner;",
  },
  {
    file: "packages/core/src/utils/createChannelEventMatcher.ts",
    describes: "an event of another type reaches the handler",
    find: "event.eventType !== eventType",
    replace: "false",
  },
];

const bindings = [
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React listens although it is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React stays on the old channel",
    find: "[client, channel, enabled]",
    replace: "[client, enabled]",
  },
  {
    file: "packages/react/src/hooks/internal/useObservableValue.ts",
    describes: "React never calls onChange",
    find: "return value.subscribe(() => handleChange());",
    replace: "return undefined;",
  },
  {
    file: "packages/vue/src/composables/useChannel.ts",
    describes: "Vue never leaves a channel",
    find: "onWatcherCleanup(current.channel(name).subscribe(handlePublication));",
    replace: "current.channel(name).subscribe(handlePublication);",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    describes: "Vue shows the value of the old client",
    find: "        value.value = current.get();\n        onWatcherCleanup(",
    replace: "        onWatcherCleanup(",
  },
  {
    file: "packages/vue/src/components/RealtimeProvider.ts",
    describes: "Vue connects a session that is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/solid/src/primitives/useChannel.ts",
    describes: "Solid never leaves a channel",
    find: "onCleanup(client().channel(name()).subscribe(handlePublication));",
    replace: "client().channel(name()).subscribe(handlePublication);",
  },
  {
    file: "packages/solid/src/primitives/internal/useObservableValue.ts",
    describes: "Solid shows the value of the old client",
    find: "    setValue(() => current.get());\n    onCleanup(",
    replace: "    onCleanup(",
  },
  {
    file: "packages/solid/src/components/RealtimeProvider.ts",
    describes: "Solid keeps the session when its ID changes",
    find: "on([client, id, enabled]",
    replace: "on([client, () => undefined, enabled]",
  },
  {
    file: "packages/svelte/src/utilities/useChannel.svelte.ts",
    describes: "Svelte listens although it is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/svelte/src/utilities/internal/useObservableValue.svelte.ts",
    describes: "Svelte shows the value of the old client",
    find: "    value = current.get();\n\n    return",
    replace: "    return",
  },
  {
    file: "packages/svelte/src/components/RealtimeProvider.svelte",
    describes: "Svelte keeps the session when its ID changes",
    find: "enabled ? { client, id } : null",
    replace: "enabled ? { client } : null",
  },
];

export const mutants = [...core, ...bindings];
