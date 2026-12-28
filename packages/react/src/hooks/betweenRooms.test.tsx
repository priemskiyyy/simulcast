// @vitest-environment jsdom
import { RealtimeClient } from "@priemskiyyy/simulcast";
import type { ChannelStatus } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { RealtimeProvider } from "src/context/RealtimeProvider";
import { useChannel } from "src/hooks/useChannel";
import { useChannelStatus } from "src/hooks/useChannelStatus";
import { afterEach, expect, test, vi } from "vitest";

let root: Root | undefined;
afterEach(async () => {
  root?.unmount();
  await new Promise((resolve) => setTimeout(resolve, 20));
  document.body.replaceChildren();
});

/** Resolves as soon as React has committed the text, before its passive effects ran. */
const committed = (container: HTMLElement, text: string) =>
  new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (container.textContent !== text) {
        return;
      }

      observer.disconnect();
      resolve();
    });
    observer.observe(container, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });

test("a publication of the previous room does not reach the next room's handler", async () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const received: string[] = [];
  const Room = ({ id }: { id: string }) => {
    useChannel<string>(`rooms:${id}`, (text) => {
      received.push(`room ${id}: ${text}`);
    });

    return <p>{id}</p>;
  };
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  root.render(
    <RealtimeProvider client={client}>
      <Room id="one" />
    </RealtimeProvider>,
  );
  await vi.waitFor(() => expect(connections[0]?.subscriptions).toHaveLength(1));

  const isCommitted = committed(container, "two");
  root.render(
    <RealtimeProvider client={client}>
      <Room id="two" />
    </RealtimeProvider>,
  );
  await isCommitted;
  // A message for room one arrives before React has run the effects.
  expect(connections[0]?.subscriptions).toHaveLength(1);
  connections[0]?.subscriptions[0]?.observer.publication({
    data: "sent to room one",
    native: null,
  });

  expect(received).toEqual([]);
  await vi.waitFor(() => expect(connections[0]?.subscriptions).toHaveLength(2));
  connections[0]?.subscriptions[1]?.observer.publication({
    data: "sent to room two",
    native: null,
  });
  expect(received).toEqual(["room two: sent to room two"]);
});

test.each([
  {
    title: "another session",
    getProps: (client: RealtimeClient, id: string) => ({
      client,
      session: { id },
    }),
  },
  {
    title: "a session that is over",
    getProps: (client: RealtimeClient, id: string) => ({
      client,
      session: { enabled: id === "ada" },
    }),
  },
  {
    title: "another client",
    getProps: (client: RealtimeClient, id: string, next: RealtimeClient) => ({
      client: id === "ada" ? client : next,
    }),
  },
])(
  "a publication for the previous account does not reach the next one's handler: $title",
  async ({ getProps }) => {
    const { adapter, connections } = createMockAdapter();
    const client = new RealtimeClient({ adapter });

    const next = new RealtimeClient({
      adapter: createMockAdapter().adapter,
    });

    const received: string[] = [];
    const Inbox = ({ id }: { id: string }) => {
      useChannel<string>("inbox", (text) => {
        received.push(`${id} reads: ${text}`);
      });

      return <p>{id}</p>;
    };
    const container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    const show = (id: string) =>
      root?.render(
        <RealtimeProvider {...getProps(client, id, next)}>
          <Inbox id={id} />
        </RealtimeProvider>,
      );
    show("ada");
    await vi.waitFor(() =>
      expect(connections[0]?.subscriptions).toHaveLength(1),
    );
    const subscription = connections[0]?.subscriptions[0];
    subscription?.observer.publication({ data: "first", native: null });

    const isCommitted = committed(container, "bob");
    show("bob");
    await isCommitted;
    // A message for Ada arrives before React has run the effects.
    expect(subscription?.disposeCount).toBe(0);
    subscription?.observer.publication({ data: "for ada", native: null });

    expect(received).toEqual(["ada reads: first"]);
    await vi.waitFor(() => expect(subscription?.disposeCount).toBe(1));
  },
);

test("the next account hears its own publications", async () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const received: string[] = [];
  const Inbox = ({ id }: { id: string }) => {
    useChannel<string>("inbox", (text) => {
      received.push(`${id} reads: ${text}`);
    });

    return <p>{id}</p>;
  };
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  const show = (id: string) =>
    root?.render(
      <RealtimeProvider client={client} session={{ id }}>
        <Inbox id={id} />
      </RealtimeProvider>,
    );
  show("ada");
  await vi.waitFor(() => expect(connections[0]?.subscriptions).toHaveLength(1));
  show("bob");
  await vi.waitFor(() => expect(connections[1]?.subscriptions).toHaveLength(1));
  connections[1]?.subscriptions[0]?.observer.publication({
    data: "for bob",
    native: null,
  });

  expect(received).toEqual(["bob reads: for bob"]);
});

test("a listener that is shown as not enabled hears nothing more", async () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const received: string[] = [];
  const Inbox = ({ id }: { id: string }) => {
    useChannel<string>(
      "inbox",
      (text) => {
        received.push(text);
      },
      { enabled: id === "ada" },
    );

    return <p>{id}</p>;
  };
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  const show = (id: string) =>
    root?.render(
      <RealtimeProvider client={client}>
        <Inbox id={id} />
      </RealtimeProvider>,
    );
  show("ada");
  await vi.waitFor(() => expect(connections[0]?.subscriptions).toHaveLength(1));
  const isCommitted = committed(container, "nobody");
  show("nobody");
  await isCommitted;
  connections[0]?.subscriptions[0]?.observer.publication({
    data: "for ada",
    native: null,
  });

  expect(received).toEqual([]);
});

test("onChange does not report the next channel because the previous one changed", async () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const changes: string[] = [];
  const Room = ({ id }: { id: string }) => {
    useChannelStatus(`rooms:${id}`, (status: ChannelStatus) => {
      changes.push(`${id}: ${status.state}`);
    });

    return <p>{id}</p>;
  };
  const Demand = () => {
    useChannel("rooms:one", () => {});
    useChannel("rooms:two", () => {});
    return null;
  };
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  const show = (id: string) =>
    root?.render(
      <RealtimeProvider client={client}>
        <Demand />
        <Room id={id} />
      </RealtimeProvider>,
    );
  show("one");
  await vi.waitFor(() => expect(connections[0]?.subscriptions).toHaveLength(2));
  const isCommitted = committed(container, "two");
  show("two");
  await isCommitted;
  connections[0]?.subscriptions[0]?.observer.state("subscribed");

  expect(changes).not.toContain("two: detached");
});
