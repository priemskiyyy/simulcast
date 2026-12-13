import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";

export const createClient = () => {
  const { adapter, connections } = createMockAdapter();
  const client = new RealtimeClient({ adapter });
  const publish = async (channel: string, text: string) => {
    const subscription = connections
      .filter((connection) => connection.disposeCount === 0)
      .flatMap((connection) => connection.subscriptions)
      .find(
        (current) => current.channel === channel && current.disposeCount === 0,
      );

    if (subscription === undefined) {
      throw new Error(`Expected an active subscription to ${channel}`);
    }

    subscription.observer.publication({
      event: text,
      data: { text },
      native: { data: { text } },
    });
    await Promise.resolve();
  };

  return { client, publish };
};

export const getDevtoolsHost = (container: ParentNode) => {
  const host = container.querySelector("[data-simulcast-devtools]");

  if (!(host instanceof HTMLElement) || host.shadowRoot === null) {
    throw new Error("Expected the devtools host and its shadow root");
  }

  return { host, shadow: host.shadowRoot };
};
