import { CHANNELS } from "src/laws/foldStory.fixture";
import type { ChannelName, Moment, Step } from "src/laws/foldStory.fixture";
import { createMockAdapter } from "src/mock/createMockAdapter";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { RealtimeClient } from "src/utils/RealtimeClient";

const REFUSED = "The provider refused.";

/** Lives a story with a real client on the mock adapter, and writes down what can be seen after each step. */
export const liveStory = (steps: readonly Step[]): Moment[] => {
  let refusing: string | null = null;

  const { adapter, connections } = createMockAdapter({
    onSubscribe: ({ channel }) => {
      if (refusing === channel) {
        refusing = null;
        throw new Error(REFUSED);
      }
    },
  });
  const client = new RealtimeClient({ adapter });
  const listeners: { channel: ChannelName; leave: () => void }[] = [];
  let disconnect = () => {};
  let count = 0;
  let heard: number[] = [];

  const getHeld = () =>
    connections
      .filter(({ disposeCount }) => disposeCount === 0)
      .flatMap(({ subscriptions }) =>
        subscriptions.filter(({ disposeCount }) => disposeCount === 0),
      );

  const act = (step: Step) => {
    if (step.do === "connect") {
      disconnect = client.connect();
      return;
    }

    if (step.do === "disconnect") {
      disconnect();
      return;
    }

    if (step.do === "report") {
      connections
        .find(({ disposeCount }) => disposeCount === 0)
        ?.observer.state(step.state);
      return;
    }

    const channel = client.channel(step.channel);

    if (step.do === "listen") {
      const number = count;
      count += 1;
      const leave = channel.subscribe(() => {
        heard.push(number);
      });
      listeners.push({ channel: step.channel, leave });
      return;
    }

    if (step.do === "leave") {
      const index = listeners.findIndex((one) => one.channel === step.channel);

      if (index !== -1) {
        listeners.splice(index, 1).at(0)?.leave();
      }

      return;
    }

    if (step.do === "watch") {
      channel.status.subscribe(() => {});
      return;
    }

    if (step.do === "refuse") {
      refusing = step.channel;
      return;
    }

    const observer = getHeld().find(
      (one) => one.channel === step.channel,
    )?.observer;

    if (step.do === "publish") {
      observer?.publication({ data: null, native: null });
      return;
    }

    if (step.do === "error") {
      observer?.error({ error: "refused" });
      return;
    }

    if (step.do === "subscribed") {
      observer?.state("subscribed", { recovered: true });
      return;
    }

    if (step.do === "unsubscribed") {
      observer?.state("unsubscribed");
      return;
    }

    assertUnreachable(step.do);
  };

  return steps.map((step) => {
    let isRefused = false;
    heard = [];

    try {
      act(step);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== REFUSED) {
        throw error;
      }

      isRefused = true;
    }

    const held = getHeld().map(({ channel }) => channel);

    return {
      connection: client.connection.get(),
      statuses: CHANNELS.map((channel) => client.channel(channel).status.get()),
      // Twice the same name shows up twice, and is wrong.
      held: CHANNELS.flatMap((name) => held.filter((one) => one === name)),
      heard,
      isRefused,
    };
  });
};
