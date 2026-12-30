import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { clearTimeout, setTimeout } from "node:timers";
import { promisify } from "node:util";
import { packages, workspace } from "./packages.mjs";

const artifacts = path.join(workspace, ".artifacts");
const release = path.join(artifacts, "release");
const consumer = mkdtempSync(path.join(tmpdir(), "simulcast-consumer-"));
const rootPackage = JSON.parse(
  readFileSync(path.join(workspace, "package.json"), "utf8"),
);

const secondCompiler = JSON.parse(
  readFileSync(path.join(workspace, "tools/typescript-7/package.json"), "utf8"),
);
// Whoever uses Simulcast may still have the last TypeScript 5, or already 7.
// simulcast-codegen takes 5 and 6. The oldest is the consumer's own.
const COMPILERS = {
  typescript: "5.8.3",
  "typescript-6": `npm:typescript@${rootPackage.devDependencies.typescript}`,
  "typescript-7": `npm:typescript@${secondCompiler.devDependencies.typescript}`,
};
const PACKED_AT_ONCE = 4;

const runBeside = async (command, args, cwd = consumer) => {
  try {
    const { stdout } = await promisify(execFile)(command, args, {
      cwd,
      timeout: 180_000,
    });

    return stdout;
  } catch (error) {
    throw new Error(
      `${command} ${args.join(" ")} failed:\n${error.stdout}\n${error.stderr}`,
      { cause: error },
    );
  }
};

const run = (command, args, cwd = consumer) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout: 180_000,
  });

  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`,
      { cause: result.error },
    );
  }

  return result.stdout;
};

const write = (name, content) =>
  writeFileSync(path.join(consumer, name), content);
const json = (name, value) =>
  write(name, `${JSON.stringify(value, null, 2)}\n`);

// Copies a packed tarball with its checksum into the directory the publish
// workflow uploads as the release artifact.
const stageRelease = (name, tarball) => {
  const directory = path.join(release, name);
  const filename = path.basename(tarball);
  const checksum = createHash("sha256")
    .update(readFileSync(tarball))
    .digest("hex");
  mkdirSync(directory, { recursive: true });
  copyFileSync(tarball, path.join(directory, filename));
  writeFileSync(
    path.join(directory, "SHA256SUMS"),
    `${checksum}  ${filename}\n`,
  );
};

const verifyWatchShutdown = (cli) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, "watch"], {
      cwd: consumer,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let ready = false;
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Watcher failed to start or stop:\n${output}`));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();

      if (ready || !output.includes("Watching event types")) {
        return;
      }

      ready = true;
      child.kill("SIGINT");
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timeout);

      if (!ready || signal !== null || (code !== 0 && code !== 130)) {
        reject(
          new Error(
            `Watcher exited unexpectedly (${code}, ${signal}):\n${output}`,
          ),
        );
        return;
      }

      resolve();
    });
  });

try {
  rmSync(release, { recursive: true, force: true });
  mkdirSync(artifacts, { recursive: true });
  const pack = async ({ directory }) => {
    const packageDirectory = path.join(workspace, directory);
    process.stdout.write(
      await runBeside("pnpm", ["exec", "publint", packageDirectory], workspace),
    );
    const [packed] = JSON.parse(
      await runBeside(
        "npm",
        ["pack", "--ignore-scripts", "--json", "--pack-destination", artifacts],
        packageDirectory,
      ),
    );
    assert(packed.files.some((file) => file.path === "README.md"));
    assert(packed.files.some((file) => file.path === "LICENSE"));
    assert(!packed.files.some((file) => file.path.startsWith("src/")));
    assert(
      !packed.files.some((file) =>
        /\.(?:test|fixture|contracts)\./.test(file.path),
      ),
    );
    const tarball = path.join(artifacts, packed.filename);
    stageRelease(packed.name, tarball);
    return tarball;
  };
  const tarballs = [];

  // A few at a time: one after the other takes most of the run.
  for (let start = 0; start < packages.length; start += PACKED_AT_ONCE) {
    const batch = packages.slice(start, start + PACKED_AT_ONCE);
    tarballs.push(...(await Promise.all(batch.map(pack))));
  }

  json("package.json", {
    name: "simulcast-package-consumer",
    private: true,
    type: "module",
    dependencies: {
      ...COMPILERS,
      ...Object.fromEntries(
        [
          "react",
          "react-dom",
          "centrifuge",
          "pusher-js",
          "ably",
          "@supabase/realtime-js",
          "socket.io-client",
          "phoenix",
          "@types/phoenix",
          "mqtt",
          "partysocket",
          "vue",
          "solid-js",
          "svelte",
          "vite",
          "@types/react",
          "@types/react-dom",
        ].map((name) => [name, rootPackage.devDependencies[name]]),
      ),
    },
  });
  process.stdout.write(
    "Installing packed packages in an isolated consumer...\n",
  );
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    ...tarballs,
  ]);

  const bundles = [
    { file: "@priemskiyyy/simulcast/dist/index.js", client: false },
    { file: "@priemskiyyy/simulcast-react/dist/index.js", client: true },
    { file: "@priemskiyyy/simulcast-devtools/dist/index.js", client: false },
    { file: "@priemskiyyy/simulcast-devtools/dist/react.js", client: true },
  ];
  for (const { file, client } of bundles) {
    const bundle = readFileSync(
      path.join(consumer, "node_modules", file),
      "utf8",
    );
    assert.doesNotMatch(bundle, /from ["']src\//);
    assert.doesNotMatch(bundle, /from ["']effect/);
    assert.equal(/^"use client";/.test(bundle), client, file);
    // TypeScript refuses a directive in a type file, unless skipLibCheck is on.
    const types = file.replace(/\.js$/, ".d.ts");
    assert.doesNotMatch(
      readFileSync(path.join(consumer, "node_modules", types), "utf8"),
      /^"use client";/,
      types,
    );
  }
  // The core bundles its own Solid runtime, so a host without Solid still works.
  assert.doesNotMatch(
    readFileSync(
      path.join(
        consumer,
        "node_modules/@priemskiyyy/simulcast-devtools/dist/index.js",
      ),
      "utf8",
    ),
    /from ["']solid-js/,
  );
  const declarations = readFileSync(
    path.join(consumer, "node_modules/@priemskiyyy/simulcast/dist/index.d.ts"),
    "utf8",
  );
  assert.match(declarations, /@example/);
  assert.doesNotMatch(
    declarations,
    /RealtimeChannels|ResourceScope|ValueStore/,
  );

  json("tsconfig.json", {
    compilerOptions: {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      jsx: "react-jsx",
      lib: ["ES2022", "DOM"],
      types: ["vite/client"],
    },
    include: ["*.ts", "*.tsx", "generated/*.ts"],
  });
  json("realtime.config.json", {
    events: { file: "events.ts", type: "Events" },
    dispatcher: { file: "runtime.ts", export: "useChannelEvent" },
    output: "generated",
  });
  write(
    "events.ts",
    'export type Events = { "message.created": { channel: `rooms:${string}`; payload: { text: string } } };\n',
  );
  write(
    "runtime.ts",
    'import { createChannelEventHooks } from "@priemskiyyy/simulcast-react"; import type { Events } from "./events.js"; export const { useChannelEvent } = createChannelEventHooks<Events>({ decode: () => null });\n',
  );
  write(
    "contracts.ts",
    `import type { Centrifuge, PublicationContext, Subscription } from "centrifuge";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { ably } from "@priemskiyyy/simulcast-ably";
import { broadcastChannel } from "@priemskiyyy/simulcast-broadcast-channel";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import { mqtt } from "@priemskiyyy/simulcast-mqtt";
import { phoenix } from "@priemskiyyy/simulcast-phoenix";
import { pusher } from "@priemskiyyy/simulcast-pusher";
import { useChannel, useNativeConnection, useRealtimeClient } from "@priemskiyyy/simulcast-react";
import type { PublicationHandler } from "@priemskiyyy/simulcast-react";
import { partykit } from "@priemskiyyy/simulcast-partykit";
import { socketio } from "@priemskiyyy/simulcast-socketio";
import { sse } from "@priemskiyyy/simulcast-sse";
import { supabase } from "@priemskiyyy/simulcast-supabase";
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { useMessageCreated } from "./generated/index.js";
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
export const centrifugoClient = new RealtimeClient({ adapter: centrifugo({ transport: "ws://localhost" }) });
declare module "@priemskiyyy/simulcast-react" {
  interface Register {
    client: typeof centrifugoClient;
  }
}
export const clients = [
  centrifugoClient,
  new RealtimeClient({ adapter: pusher({ key: "key", options: { cluster: "eu" } }) }),
  new RealtimeClient({ adapter: ably({ options: { key: "app.key:secret" } }) }),
  new RealtimeClient({ adapter: supabase({ url: "ws://localhost/realtime/v1", options: { params: { apikey: "anon" } } }) }),
  new RealtimeClient({ adapter: socketio({ url: "http://localhost" }) }),
  new RealtimeClient({ adapter: phoenix({ url: "ws://localhost/socket" }) }),
  new RealtimeClient({ adapter: mqtt({ url: "mqtt://localhost" }) }),
  new RealtimeClient({ adapter: websocket({ url: "ws://localhost", protocol: { subscribe: () => null, unsubscribe: () => null, decode: () => null } }) }),
  new RealtimeClient({ adapter: sse({ url: (channel) => \`/events/\${channel}\` }) }),
  new RealtimeClient({ adapter: partykit({ host: "localhost" }) }),
  new RealtimeClient({ adapter: broadcastChannel() }),
];
export const useContracts = () => {
  const client = useNativeConnection();
  const nullableClient: Equal<typeof client, Centrifuge | null> = true;
  const native = useRealtimeClient().native.get();
  const registeredNative: Equal<typeof native, Centrifuge | null> = true;
  const publicationNative: Equal<Parameters<PublicationHandler<unknown>>[1]["native"], PublicationContext> = true;
  // A mock standing in for this adapter's native types is accepted by the provider.
  const mock = new RealtimeClient({ adapter: createMockAdapter<Centrifuge, PublicationContext, Subscription>().adapter });
  const mockAccepted: Equal<typeof mock, typeof centrifugoClient> = true;
  useChannel<{ text: string }>("raw", (data) => { data.text.toUpperCase(); });
  useChannel("raw", (data) => { data.toFixed(); }, { parse: Number });
  useMessageCreated("rooms:one", (data) => { data.text.toUpperCase(); });
  // @ts-expect-error Generated channel contract is enforced.
  useMessageCreated("wrong", () => {});
  // @ts-expect-error Generated payload cannot be overridden with a generic.
  useMessageCreated<number>("rooms:one", () => {});
  // @ts-expect-error A parser must produce the event payload.
  useMessageCreated("rooms:one", () => {}, { parse: Number });
  // @ts-expect-error The client can be absent.
  client.publish("room", {});
  return [nullableClient, registeredNative, publicationNative, mockAccepted];
};\n`,
  );
  write(
    "vue-contracts.ts",
    `import { defineComponent, h, ref } from "vue";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/vue";
import { RealtimeProvider, useChannel, useChannelStatus, useNativeConnection } from "@priemskiyyy/simulcast-vue";
import type { MockConnection } from "@priemskiyyy/simulcast/mock";
const realtime = new RealtimeClient({ adapter: createMockAdapter().adapter });
declare module "@priemskiyyy/simulcast-vue" {
  interface Register {
    client: typeof realtime;
  }
}
export const useNative = (): Readonly<{ value: MockConnection | null }> => useNativeConnection();
const Room = defineComponent(() => {
  const room = ref("demo");
  useChannel<{ text: string }>(() => \`rooms:\${room.value}\`, (message) => { message.text.toUpperCase(); });
  const status = useChannelStatus(room);
  return () => h("p", status.value.state);
});
export const Application = defineComponent(() => () => h(RealtimeProvider, { client: realtime, session: { id: "consumer" } }, { default: () => [h(Room), h(SimulcastDevtools, { initialIsOpen: true })] }));\n`,
  );
  write(
    "solid-contracts.ts",
    `import { createSignal } from "solid-js";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/solid";
import { useChannel, useChannelStatus, useNativeConnection, useRealtimeClient } from "@priemskiyyy/simulcast-solid";
import type { MockConnection } from "@priemskiyyy/simulcast/mock";
export const devtools = () => SimulcastDevtools({ initialIsOpen: true });
export const realtime = new RealtimeClient({ adapter: createMockAdapter().adapter });
declare module "@priemskiyyy/simulcast-solid" {
  interface Register {
    client: typeof realtime;
  }
}
export const useNative = (): (() => MockConnection | null) => useNativeConnection();
export const useRoom = () => {
  const [room] = createSignal("demo");
  useChannel<{ text: string }>(() => \`rooms:\${room()}\`, (message) => { message.text.toUpperCase(); });
  const status = useChannelStatus(room);
  return { status, client: useRealtimeClient() };
};\n`,
  );
  write(
    "svelte-contracts.ts",
    `import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { createDevtools } from "@priemskiyyy/simulcast-devtools/svelte";
import { useChannel, useChannelStatus, useNativeConnection, useRealtimeClient } from "@priemskiyyy/simulcast-svelte";
import type { MockConnection } from "@priemskiyyy/simulcast/mock";
export const devtools = () => createDevtools({ maxEvents: 50 });
export const realtime = new RealtimeClient({ adapter: createMockAdapter().adapter });
declare module "@priemskiyyy/simulcast-svelte" {
  interface Register {
    client: typeof realtime;
  }
}
export const useNative = (): { readonly current: MockConnection | null } => useNativeConnection();
export const useRoom = (room: () => string) => {
  useChannel<{ text: string }>(() => \`rooms:\${room()}\`, (message) => { message.text.toUpperCase(); });
  const status = useChannelStatus(room);
  return { status, client: useRealtimeClient() };
};\n`,
  );
  write(
    "main.tsx",
    `import { createRoot } from "react-dom/client";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { useMessageCreated } from "./generated/index.js";
const realtime = new RealtimeClient({ adapter: centrifugo({ transport: "ws://localhost" }) });
const Messages = () => { useMessageCreated("rooms:one", () => {}); return <p>Connected</p>; };
createRoot(document.body).render(<RealtimeProvider client={realtime} session={{ enabled: false }}><Messages />{import.meta.env.DEV ? <SimulcastDevtools /> : null}</RealtimeProvider>);\n`,
  );
  write(
    "index.html",
    '<html><body><script type="module" src="/main.tsx"></script></body></html>\n',
  );
  write(
    "ssr.mjs",
    `import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { RealtimeProvider, useChannel, useConnectionState, useRealtimeClient } from "@priemskiyyy/simulcast-react";
const { adapter, connections } = createMockAdapter();
const realtime = new RealtimeClient({ adapter });
const Child = () => { useChannel("rooms:one", () => {}); return createElement("span", null, useConnectionState()); };
assert.equal(renderToString(createElement(RealtimeProvider, { client: realtime }, createElement(Child))), "<span>disconnected</span>");
const Inspector = () => { assert.equal(useRealtimeClient().diagnostics.get().session, null); return createElement(SimulcastDevtools, { initialIsOpen: true }); };
assert.match(renderToString(createElement(RealtimeProvider, { client: realtime }, createElement(Inspector))), /data-simulcast-devtools/);
assert.deepEqual(connections, []);\n`,
  );

  const codegen = path.join(
    consumer,
    "node_modules/@priemskiyyy/simulcast-codegen",
  );
  const metadata = JSON.parse(
    readFileSync(path.join(codegen, "package.json"), "utf8"),
  );
  const cli = path.join(codegen, metadata.bin["simulcast-codegen"]);
  const stale = spawnSync(process.execPath, [cli, "check"], {
    cwd: consumer,
    encoding: "utf8",
  });
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /Generated hooks are stale/);
  assert.equal(stale.stdout, "");
  const invalidArguments = spawnSync(
    process.execPath,
    [cli, "generate", "--config"],
    { cwd: consumer, encoding: "utf8" },
  );
  assert.equal(invalidArguments.status, 1);
  assert.match(invalidArguments.stderr, /--config/);
  assert.equal(invalidArguments.stdout, "");
  run(process.execPath, [cli, "generate"]);
  run(process.execPath, [cli, "check"]);
  writeFileSync(
    path.join(consumer, "typescript-6.mjs"),
    `import { registerHooks } from "node:module";
registerHooks({
  resolve: (name, context, next) =>
    name === "typescript"
      ? next("typescript-6", { ...context, parentURL: import.meta.url })
      : next(name, context),
});\n`,
  );
  // Both compilers have to write the same hooks, or a team with both would see them change.
  run(process.execPath, ["--import", "./typescript-6.mjs", cli, "check"]);
  // Most applications leave exactOptionalPropertyTypes off, and it changes what a type accepts.
  await Promise.all(
    Object.keys(COMPILERS).flatMap((compiler) =>
      ["true", "false"].map((isExact) =>
        runBeside(process.execPath, [
          `node_modules/${compiler}/bin/tsc`,
          "--noEmit",
          "--exactOptionalPropertyTypes",
          isExact,
        ]),
      ),
    ),
  );
  run(process.execPath, ["ssr.mjs"]);
  run(process.execPath, ["node_modules/vite/bin/vite.js", "build"]);
  const assets = path.join(consumer, "dist/assets");
  const production = readdirSync(assets)
    .filter((name) => name.endsWith(".js") || name.endsWith(".css"))
    .map((name) => readFileSync(path.join(assets, name), "utf8"))
    .join("\n");
  assert.doesNotMatch(
    production,
    /Capture payloads|Circular or repeated reference|Simulcast devtools/,
  );
  await verifyWatchShutdown(cli);
  process.stdout.write(
    `Packed consumer passed for ${tarballs.length} packages: imports, adapters, generated types, SSR, browser build, CLI drift detection, and watcher shutdown.\n`,
  );
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
